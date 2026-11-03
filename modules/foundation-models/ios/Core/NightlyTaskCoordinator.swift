import Foundation

/// A run iOS has started and JS is to perform.
public struct NightlyTaskRun: Equatable, Sendable {
  public let runId: String
  public let startedAt: Date

  public init(runId: String, startedAt: Date) {
    self.runId = runId
    self.startedAt = startedAt
  }
}

/// How the coordinator reaches JS once a listener exists.
public struct NightlyTaskListener: Sendable {
  public let deliver: @Sendable (NightlyTaskRun) -> Void
  public let expired: @Sendable (String) -> Void

  public init(deliver: @escaping @Sendable (NightlyTaskRun) -> Void, expired: @escaping @Sendable (String) -> Void) {
    self.deliver = deliver
    self.expired = expired
  }
}

/// Hands a BGProcessingTask run to JS and closes it exactly once (goodparts-7si).
///
/// When iOS launches the app cold in the background, the task handler fires before the JS runtime
/// has subscribed. A run that arrives then is kept here, undelivered, and goes out when the first
/// listener attaches (or when JS pulls `pendingRuns()` on subscribe). The timeout clock starts at
/// delivery, not at the task start, so a slow JS boot is not counted against the run.
///
/// Every run ends once, by the first of: JS `complete`, the expiration handler, the native timeout,
/// or the next launch finding it still open (`recoverInterruptedRuns`). The end is logged with its
/// duration and the task's completion closure is called with success only for `.completed`.
public final class NightlyTaskCoordinator: @unchecked Sendable {
  public typealias Completion = @Sendable (Bool) -> Void
  public typealias CancelTimeout = @Sendable () -> Void
  public typealias ScheduleTimeout = @Sendable (TimeInterval, @escaping @Sendable () -> Void) -> CancelTimeout

  /// A run JS has five minutes for once delivered; BGProcessingTask budgets are longer than that.
  public static let defaultTimeout: TimeInterval = 300

  private struct ActiveRun {
    let run: NightlyTaskRun
    let completion: Completion
    var delivered = false
    var cancelTimeout: CancelTimeout?
  }

  let log: NightlyTaskLog
  private let timeout: TimeInterval
  private let now: @Sendable () -> Date
  private let scheduleTimeout: ScheduleTimeout
  private let lock = NSLock()
  private var runs: [String: ActiveRun] = [:]
  private var listener: NightlyTaskListener?

  public init(
    log: NightlyTaskLog,
    timeout: TimeInterval = NightlyTaskCoordinator.defaultTimeout,
    now: @escaping @Sendable () -> Date = { Date() },
    scheduleTimeout: @escaping ScheduleTimeout = NightlyTaskCoordinator.dispatchTimeout
  ) {
    self.log = log
    self.timeout = timeout
    self.now = now
    self.scheduleTimeout = scheduleTimeout
  }

  /// The default timer: a cancellable work item on a background queue.
  public static let dispatchTimeout: ScheduleTimeout = { seconds, fire in
    // DispatchWorkItem is not Sendable; it is only ever cancelled from the returned closure.
    nonisolated(unsafe) let item = DispatchWorkItem(block: fire)
    DispatchQueue.global(qos: .utility).asyncAfter(deadline: .now() + seconds, execute: item)
    return { item.cancel() }
  }

  // MARK: - Launch

  /// Closes runs the last process left open, as `.interrupted`. Returns how many. Call at launch,
  /// before the task handler can start a new run.
  @discardableResult
  public func recoverInterruptedRuns() -> Int {
    guard let open = try? log.openRuns(), !open.isEmpty else { return 0 }
    let at = now()
    for start in open {
      try? log.append(.end(runId: start.runId, at: at, duration: at.timeIntervalSince(start.at), outcome: .interrupted, detail: nil))
    }
    return open.count
  }

  // MARK: - Task side

  /// iOS started the task. Logged at once; delivered now if JS listens, else kept pending.
  public func taskStarted(runId: String, completion: @escaping Completion) {
    let run = NightlyTaskRun(runId: runId, startedAt: now())
    try? log.append(.start(runId: runId, at: run.startedAt))
    lock.lock()
    runs[runId] = ActiveRun(run: run, completion: completion)
    let listener = self.listener
    lock.unlock()
    if let listener { deliver(run, to: listener) }
  }

  /// The expiration handler fired. Ends the run as `.expired` and tells JS to stop.
  public func expire(runId: String) {
    guard let active = end(runId: runId, outcome: .expired, detail: nil) else { return }
    active.completion(false)
    lock.lock()
    let listener = self.listener
    lock.unlock()
    listener?.expired(runId)
  }

  // MARK: - JS side

  /// The first JS listener attached: deliver every undelivered run, then start their clocks.
  public func listenerAttached(_ listener: NightlyTaskListener) {
    lock.lock()
    self.listener = listener
    let pending = runs.values.filter { !$0.delivered }.map(\.run).sorted { $0.startedAt < $1.startedAt }
    lock.unlock()
    for run in pending { deliver(run, to: listener) }
  }

  public func listenerDetached() {
    lock.lock()
    listener = nil
    lock.unlock()
  }

  /// Runs not yet ended, for JS to pull on subscribe. Pulling counts as delivery: the clock starts.
  public func pendingRuns() -> [NightlyTaskRun] {
    lock.lock()
    let ids = runs.values.sorted { $0.run.startedAt < $1.run.startedAt }.map(\.run.runId)
    lock.unlock()
    return ids.compactMap { markDelivered($0) }
  }

  /// JS finished. `outcome` is `.completed` or `.failed`; anything else is treated as `.failed`.
  /// Returns false when the run was already ended (expired, timed out, unknown).
  @discardableResult
  public func complete(runId: String, outcome: NightlyTaskOutcome, detail: String?) -> Bool {
    let reported: NightlyTaskOutcome = outcome == .completed ? .completed : .failed
    guard let active = end(runId: runId, outcome: reported, detail: detail) else { return false }
    active.completion(reported == .completed)
    return true
  }

  // MARK: - Internals

  private func deliver(_ run: NightlyTaskRun, to listener: NightlyTaskListener) {
    guard markDelivered(run.runId) != nil else { return }
    listener.deliver(run)
  }

  /// Marks the run delivered and starts its timeout clock, once. Returns nil for an ended run.
  private func markDelivered(_ runId: String) -> NightlyTaskRun? {
    lock.lock()
    guard var active = runs[runId] else {
      lock.unlock()
      return nil
    }
    if active.delivered {
      lock.unlock()
      return active.run
    }
    active.delivered = true
    active.cancelTimeout = scheduleTimeout(timeout) { [weak self] in self?.timedOut(runId: runId) }
    runs[runId] = active
    lock.unlock()
    return active.run
  }

  private func timedOut(runId: String) {
    guard let active = end(runId: runId, outcome: .timedOut, detail: nil) else { return }
    active.completion(false)
  }

  /// Removes the run, cancels its clock and logs the end. Nil when it was already ended.
  private func end(runId: String, outcome: NightlyTaskOutcome, detail: String?) -> ActiveRun? {
    lock.lock()
    guard let active = runs.removeValue(forKey: runId) else {
      lock.unlock()
      return nil
    }
    lock.unlock()
    active.cancelTimeout?()
    let at = now()
    try? log.append(.end(runId: runId, at: at, duration: at.timeIntervalSince(active.run.startedAt), outcome: outcome, detail: detail))
    return active
  }
}

extension NightlyTaskCoordinator {
  /// The newest `limit` log records, oldest first, for the module's `readLog`.
  public func logRecords(limit: Int) throws -> [NightlyTaskRecord] {
    try log.records(limit: limit)
  }
}

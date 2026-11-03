import BackgroundTasks
import Foundation

/// The process-wide owner of the nightly BGProcessingTask (goodparts-7si): registers the handler
/// before `didFinishLaunching` returns, resubmits the request so the task keeps its nightly cadence
/// without JS, and hands each run to the coordinator, which hands it to JS when JS is ready.
final class NightlyTaskRuntime: @unchecked Sendable {
  static let shared = NightlyTaskRuntime()

  /// The soonest the next run may begin after one starts: a floor, not a schedule. The system
  /// picks the moment, and `requiresExternalPower` holds it to a charging phone.
  static let minimumIntervalSeconds: TimeInterval = 20 * 60 * 60

  let coordinator: NightlyTaskCoordinator
  private let lock = NSLock()
  private var isRegistered = false

  private init() {
    let url = (try? NightlyTaskLog.defaultURL()) ?? FileManager.default.temporaryDirectory.appendingPathComponent("roster-nightly-task.jsonl")
    coordinator = NightlyTaskCoordinator(log: NightlyTaskLog(fileURL: url))
  }

  /// Registers the task handler. Idempotent; iOS refuses a second registration of the same id.
  func register() {
    lock.lock()
    defer { lock.unlock() }
    guard !isRegistered else { return }
    isRegistered = true
    coordinator.recoverInterruptedRuns()
    BGTaskScheduler.shared.register(forTaskWithIdentifier: nightlyTaskIdentifier, using: nil) { [weak self] task in
      guard let self, let task = task as? BGProcessingTask else {
        task.setTaskCompleted(success: false)
        return
      }
      self.handle(task)
    }
  }

  /// Submits the request. Any earlier request with the same id is replaced.
  func schedule(earliestIn seconds: TimeInterval?) async throws {
    let request = BGProcessingTaskRequest(identifier: nightlyTaskIdentifier)
    request.requiresExternalPower = true
    request.requiresNetworkConnectivity = false
    if let seconds, seconds > 0 { request.earliestBeginDate = Date(timeIntervalSinceNow: seconds) }
    try await BGTaskScheduler.shared.submitTaskRequest(request)
  }

  func cancel() {
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: nightlyTaskIdentifier)
  }

  private func handle(_ task: BGProcessingTask) {
    // Reschedule first, so a run that is killed still leaves the next one queued.
    Task { try? await self.schedule(earliestIn: Self.minimumIntervalSeconds) }
    let runId = UUID().uuidString
    task.expirationHandler = { [coordinator] in coordinator.expire(runId: runId) }
    coordinator.taskStarted(runId: runId) { success in task.setTaskCompleted(success: success) }
  }
}

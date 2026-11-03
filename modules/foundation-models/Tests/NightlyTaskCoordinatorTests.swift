import Foundation
import Testing

@testable import RosterFoundationModelsCore

/// A clock the tests advance by hand, and a timer that fires only when told.
private final class Harness: @unchecked Sendable {
  var current = Date(timeIntervalSince1970: 1_000_000)
  var scheduled: [(seconds: TimeInterval, fire: @Sendable () -> Void)] = []
  var cancelled = 0
  var delivered: [NightlyTaskRun] = []
  var expired: [String] = []
  var completions: [Bool] = []
  let log: NightlyTaskLog
  var coordinator: NightlyTaskCoordinator!

  init(timeout: TimeInterval = 300) {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("nightly-\(UUID().uuidString)")
    log = NightlyTaskLog(fileURL: dir.appendingPathComponent("log.jsonl"))
    coordinator = NightlyTaskCoordinator(log: log, timeout: timeout, now: { [unowned self] in self.current }, scheduleTimeout: { [unowned self] seconds, fire in
      self.scheduled.append((seconds, fire))
      return { [unowned self] in self.cancelled += 1 }
    })
  }

  var listener: NightlyTaskListener {
    NightlyTaskListener(
      deliver: { [unowned self] run in self.delivered.append(run) },
      expired: { [unowned self] id in self.expired.append(id) }
    )
  }

  func start(_ id: String) {
    coordinator.taskStarted(runId: id) { [unowned self] ok in self.completions.append(ok) }
  }

  func ends() throws -> [NightlyTaskRecord] { try log.records().filter { $0.kind == .end } }
}

@Test func aRunStartedBeforeAnyListenerIsDeliveredWhenOneAttaches() throws {
  let h = Harness()
  h.start("r1")
  #expect(h.delivered.isEmpty)
  #expect(h.scheduled.isEmpty, "the timeout clock must not start before delivery")
  h.current += 30
  h.coordinator.listenerAttached(h.listener)
  #expect(h.delivered.map(\.runId) == ["r1"])
  #expect(h.scheduled.count == 1)
  #expect(h.scheduled[0].seconds == 300)
  // Attaching again, or pulling, does not deliver or time it twice.
  h.coordinator.listenerAttached(h.listener)
  #expect(h.coordinator.pendingRuns().map(\.runId) == ["r1"])
  #expect(h.delivered.count == 1)
  #expect(h.scheduled.count == 1)
}

@Test func pullingPendingRunsCountsAsDeliveryAndStartsTheClock() {
  let h = Harness()
  h.start("r1")
  #expect(h.coordinator.pendingRuns().map(\.runId) == ["r1"])
  #expect(h.scheduled.count == 1)
  h.coordinator.listenerAttached(h.listener)
  #expect(h.delivered.isEmpty, "a pulled run is not pushed again")
}

@Test func aRunStartedWhileListeningIsDeliveredAtOnce() {
  let h = Harness()
  h.coordinator.listenerAttached(h.listener)
  h.start("r1")
  #expect(h.delivered.map(\.runId) == ["r1"])
  #expect(h.scheduled.count == 1)
}

@Test func completingEndsTheRunOnceWithItsDuration() throws {
  let h = Harness()
  h.coordinator.listenerAttached(h.listener)
  h.start("r1")
  h.current += 42
  #expect(h.coordinator.complete(runId: "r1", outcome: .completed, detail: "3 mentions"))
  #expect(h.completions == [true])
  #expect(h.cancelled == 1)
  #expect(!h.coordinator.complete(runId: "r1", outcome: .completed, detail: nil))
  #expect(h.completions == [true])
  let ends = try h.ends()
  #expect(ends.count == 1)
  #expect(ends[0].outcome == .completed)
  #expect(ends[0].durationSeconds == 42)
  #expect(ends[0].detail == "3 mentions")
  #expect(h.coordinator.pendingRuns().isEmpty)
}

@Test func anUnknownOutcomeFromJSIsRecordedAsFailed() throws {
  let h = Harness()
  h.start("r1")
  #expect(h.coordinator.complete(runId: "r1", outcome: .expired, detail: nil))
  #expect(h.completions == [false])
  #expect(try h.ends()[0].outcome == .failed)
}

@Test func expirationEndsTheRunAndTellsJS() throws {
  let h = Harness()
  h.coordinator.listenerAttached(h.listener)
  h.start("r1")
  h.coordinator.expire(runId: "r1")
  #expect(h.completions == [false])
  #expect(h.expired == ["r1"])
  #expect(try h.ends()[0].outcome == .expired)
  #expect(!h.coordinator.complete(runId: "r1", outcome: .completed, detail: nil), "a late completion is ignored")
  #expect(h.completions == [false])
}

@Test func theTimeoutEndsADeliveredRunThatJSNeverCompleted() throws {
  let h = Harness(timeout: 10)
  h.coordinator.listenerAttached(h.listener)
  h.start("r1")
  h.current += 10
  h.scheduled[0].fire()
  #expect(h.completions == [false])
  #expect(try h.ends()[0].outcome == .timedOut)
  #expect(!h.coordinator.complete(runId: "r1", outcome: .completed, detail: nil))
}

@Test func anOpenRunFromTheLastProcessIsClosedAsInterruptedAtLaunch() throws {
  let h = Harness()
  try h.log.append(.start(runId: "old", at: h.current - 600))
  try h.log.append(.start(runId: "done", at: h.current - 900))
  try h.log.append(.end(runId: "done", at: h.current - 800, duration: 100, outcome: .completed, detail: nil))
  #expect(h.coordinator.recoverInterruptedRuns() == 1)
  let ends = try h.ends().filter { $0.runId == "old" }
  #expect(ends.count == 1)
  #expect(ends[0].outcome == .interrupted)
  #expect(ends[0].durationSeconds == 600)
  #expect(h.coordinator.recoverInterruptedRuns() == 0)
}

@Test func theLogRoundTripsAndPrunes() throws {
  let h = Harness()
  for i in 0..<5 { try h.log.append(.start(runId: "r\(i)", at: h.current)) }
  #expect(try h.log.records().count == 5)
  #expect(try h.log.records(limit: 2).map(\.runId) == ["r3", "r4"])
  try h.log.prune(keepingLast: 2)
  #expect(try h.log.records().map(\.runId) == ["r3", "r4"])
  #expect(try h.log.openRuns().count == 2)
}

@Test func theIdentifierIsTheProductionName() {
  #expect(nightlyTaskIdentifier == "com.feelingmindful.roster.nightly")
}

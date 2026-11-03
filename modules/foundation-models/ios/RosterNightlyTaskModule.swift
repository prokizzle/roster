import BackgroundTasks
import ExpoModulesCore
import Foundation

private let runEvent = "onNightlyTask"
private let expiredEvent = "onNightlyTaskExpired"

/// The JS face of the nightly BGProcessingTask (goodparts-7si). JS subscribes, pulls any run that
/// started before it did, performs the run, and completes it; the coordinator in Core/ owns the
/// rules and has the tests. Scheduling failures come back as `{ ok: false, code }` records, like
/// the model failures in RosterFoundationModelsModule.
public class RosterNightlyTaskModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RosterNightlyTask")

    Constants(["identifier": nightlyTaskIdentifier])

    Events(runEvent, expiredEvent)

    OnStartObserving {
      NightlyTaskRuntime.shared.coordinator.listenerAttached(NightlyTaskListener(
        deliver: { [weak self] run in self?.sendEvent(runEvent, Self.payload(run)) },
        expired: { [weak self] runId in self?.sendEvent(expiredEvent, ["runId": runId]) }
      ))
    }

    OnStopObserving {
      NightlyTaskRuntime.shared.coordinator.listenerDetached()
    }

    AsyncFunction("schedule") { (earliestInSeconds: Double?) async -> [String: Any] in
      do {
        try await NightlyTaskRuntime.shared.schedule(earliestIn: earliestInSeconds)
        return ["ok": true]
      } catch {
        return ["ok": false, "code": Self.scheduleErrorCode(error), "message": "\((error as NSError).domain) \((error as NSError).code)"]
      }
    }

    AsyncFunction("cancel") {
      NightlyTaskRuntime.shared.cancel()
    }

    AsyncFunction("pendingRuns") { () -> [[String: Any]] in
      NightlyTaskRuntime.shared.coordinator.pendingRuns().map(Self.payload)
    }

    AsyncFunction("complete") { (runId: String, outcome: String, detail: String?) -> Bool in
      let parsed = NightlyTaskOutcome(rawValue: outcome) ?? .failed
      return NightlyTaskRuntime.shared.coordinator.complete(runId: runId, outcome: parsed, detail: detail)
    }

    AsyncFunction("readLog") { (limit: Int) throws -> [[String: Any]] in
      try NightlyTaskRuntime.shared.coordinator.logRecords(limit: limit).map(Self.payload)
    }
  }

  private static let iso = ISO8601DateFormatter()

  private static func payload(_ run: NightlyTaskRun) -> [String: Any] {
    ["runId": run.runId, "startedAt": iso.string(from: run.startedAt)]
  }

  private static func payload(_ record: NightlyTaskRecord) -> [String: Any] {
    [
      "runId": record.runId,
      "kind": record.kind.rawValue,
      "at": iso.string(from: record.at),
      "durationSeconds": record.durationSeconds as Any? ?? NSNull(),
      "outcome": record.outcome?.rawValue as Any? ?? NSNull(),
      "detail": record.detail as Any? ?? NSNull(),
    ]
  }

  private static func scheduleErrorCode(_ error: Error) -> String {
    guard let code = (error as? BGTaskScheduler.Error)?.code else { return "unknown" }
    switch code {
    case .unavailable: return "unavailable"
    case .tooManyPendingTaskRequests: return "tooManyPendingTaskRequests"
    case .notPermitted: return "notPermitted"
    default: return "unknown"
    }
  }
}

import Foundation

/// The one background task The Roster registers (goodparts-7si). It is also what the config
/// plugin writes into BGTaskSchedulerPermittedIdentifiers; app.plugin.js carries the same string.
public let nightlyTaskIdentifier = "com.feelingmindful.roster.nightly"

public enum NightlyTaskOutcome: String, Codable, Sendable, CaseIterable {
  /// JS finished the run and reported success.
  case completed
  /// JS finished the run and reported failure, or threw.
  case failed
  /// iOS called the expiration handler before JS completed.
  case expired
  /// JS took the run but never completed it within the native budget.
  case timedOut
  /// A start with no end was found at the next launch: the process died mid-run.
  case interrupted
}

/// One line of the local JSONL log: a run starts, then ends with a duration and an outcome.
public struct NightlyTaskRecord: Codable, Equatable, Sendable {
  public enum Kind: String, Codable, Sendable {
    case start
    case end
  }

  public let runId: String
  public let kind: Kind
  public let at: Date
  public let durationSeconds: Double?
  public let outcome: NightlyTaskOutcome?
  public let detail: String?

  public static func start(runId: String, at: Date) -> NightlyTaskRecord {
    NightlyTaskRecord(runId: runId, kind: .start, at: at, durationSeconds: nil, outcome: nil, detail: nil)
  }

  public static func end(runId: String, at: Date, duration: TimeInterval, outcome: NightlyTaskOutcome, detail: String?) -> NightlyTaskRecord {
    NightlyTaskRecord(runId: runId, kind: .end, at: at, durationSeconds: duration, outcome: outcome, detail: detail)
  }
}

/// Append-only JSONL file of task runs, kept on the phone (Application Support, no backup
/// exclusion needed: it holds ids, timestamps and outcomes, never content). Reads are whole-file;
/// the log is small and `prune(keepingLast:)` bounds it.
public struct NightlyTaskLog: Sendable {
  public let fileURL: URL

  public init(fileURL: URL) {
    self.fileURL = fileURL
  }

  /// `<Application Support>/roster/nightly-task.jsonl`.
  public static func defaultURL(fileManager: FileManager = .default) throws -> URL {
    let base = try fileManager.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    return base.appendingPathComponent("roster", isDirectory: true).appendingPathComponent("nightly-task.jsonl")
  }

  public func append(_ record: NightlyTaskRecord) throws {
    let directory = fileURL.deletingLastPathComponent()
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    var line = try Self.encoder.encode(record)
    line.append(0x0A)
    if let handle = try? FileHandle(forWritingTo: fileURL) {
      defer { try? handle.close() }
      try handle.seekToEnd()
      try handle.write(contentsOf: line)
    } else {
      try line.write(to: fileURL, options: .atomic)
    }
  }

  /// Every record in file order; a line that does not parse is skipped, never fatal.
  public func records() throws -> [NightlyTaskRecord] {
    guard FileManager.default.fileExists(atPath: fileURL.path) else { return [] }
    let data = try Data(contentsOf: fileURL)
    return data.split(separator: 0x0A).compactMap { try? Self.decoder.decode(NightlyTaskRecord.self, from: $0) }
  }

  /// The newest `limit` records, oldest first.
  public func records(limit: Int) throws -> [NightlyTaskRecord] {
    Array(try records().suffix(max(0, limit)))
  }

  /// Runs with a start and no end, in start order.
  public func openRuns() throws -> [NightlyTaskRecord] {
    let all = try records()
    let ended = Set(all.filter { $0.kind == .end }.map(\.runId))
    return all.filter { $0.kind == .start && !ended.contains($0.runId) }
  }

  /// Rewrites the file with only the newest `count` records.
  public func prune(keepingLast count: Int) throws {
    let kept = try records(limit: count)
    var data = Data()
    for record in kept {
      data.append(try Self.encoder.encode(record))
      data.append(0x0A)
    }
    try data.write(to: fileURL, options: .atomic)
  }

  private static let encoder: JSONEncoder = {
    let encoder = JSONEncoder()
    encoder.dateEncodingStrategy = .iso8601
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    return encoder
  }()

  private static let decoder: JSONDecoder = {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .iso8601
    return decoder
  }()
}

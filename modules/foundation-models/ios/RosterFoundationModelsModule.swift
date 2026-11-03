import ExpoModulesCore
import FoundationModels

/// The Info.plist key app.plugin.js writes: true only when the build claims the PCC entitlement.
private let pccEntitledInfoPlistKey = "RosterPrivateCloudComputeEntitled"

enum ModelTarget: String, Enumerable {
  case onDevice
  case privateCloudCompute
}

struct RespondRequest: Record {
  @Field var target: ModelTarget = .onDevice
  @Field var prompt: String = ""
  @Field var instructions: String?
  /// A JSON Schema as text; SchemaBuilder turns it into a GenerationSchema.
  @Field var schema: String?
  @Field var maximumResponseTokens: Int?
  @Field var temperature: Double?
}

/// Expo bridge over Apple Foundation Models for The Roster (goodparts-8kk). The pure parts live
/// in Core/ and have their own tests; this file only talks to the framework and shapes results.
/// Model failures come back as `{ ok: false, code, message, resetDate }` records, never as
/// rejections, so the TypeScript side owns the typed errors. Background task registration is
/// deliberately absent: goodparts-7si.
public class RosterFoundationModelsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RosterFoundationModels")

    AsyncFunction("availability") { (target: ModelTarget) -> [String: Any] in
      Self.availability(of: target)
    }

    AsyncFunction("quotaUsage") { () -> [String: Any] in
      Self.quotaUsage()
    }

    AsyncFunction("respond") { (request: RespondRequest) async -> [String: Any] in
      await Self.respond(request)
    }
  }

  // MARK: - Availability

  /// Whether the build may call PCC at all. Reads the flag the config plugin wrote.
  static var isPrivateCloudComputeEntitled: Bool {
    Bundle.main.object(forInfoDictionaryKey: pccEntitledInfoPlistKey) as? Bool ?? false
  }

  static func availability(of target: ModelTarget) -> [String: Any] {
    switch target {
    case .onDevice:
      switch SystemLanguageModel.default.availability {
      case .available:
        return ["status": "available"]
      case .unavailable(let reason):
        return ["status": "unavailable", "reason": onDeviceReason(reason)]
      }
    case .privateCloudCompute:
      guard isPrivateCloudComputeEntitled else {
        return ["status": "unavailable", "reason": "entitlementMissing"]
      }
      switch PrivateCloudComputeLanguageModel().availability {
      case .available:
        return ["status": "available"]
      case .unavailable(let reason):
        return ["status": "unavailable", "reason": pccReason(reason)]
      }
    }
  }

  private static func onDeviceReason(_ reason: SystemLanguageModel.Availability.UnavailableReason) -> String {
    switch reason {
    case .deviceNotEligible: return "deviceNotEligible"
    case .appleIntelligenceNotEnabled: return "appleIntelligenceNotEnabled"
    case .modelNotReady: return "modelNotReady"
    @unknown default: return "unknown"
    }
  }

  private static func pccReason(_ reason: PrivateCloudComputeLanguageModel.Availability.UnavailableReason) -> String {
    switch reason {
    case .deviceNotEligible: return "deviceNotEligible"
    case .systemNotReady: return "systemNotReady"
    @unknown default: return "unknown"
    }
  }

  // MARK: - Quota

  static func quotaUsage() -> [String: Any] {
    guard isPrivateCloudComputeEntitled else {
      return ["status": "entitlementMissing"]
    }
    let usage = PrivateCloudComputeLanguageModel().quotaUsage
    let resetDate: Any = usage.resetDate.map(isoString) ?? NSNull()
    switch usage.status {
    case .belowLimit(let below):
      return ["status": "belowLimit", "approachingLimit": below.isApproachingLimit, "resetDate": resetDate]
    case .limitReached:
      return ["status": "limitReached", "resetDate": resetDate]
    @unknown default:
      return ["status": "belowLimit", "approachingLimit": false, "resetDate": resetDate]
    }
  }

  // MARK: - Respond

  static func respond(_ request: RespondRequest) async -> [String: Any] {
    if request.target == .privateCloudCompute, !isPrivateCloudComputeEntitled {
      return failure(ModelFailure(
        code: .entitlementMissing,
        message: "this build was made without com.apple.developer.private-cloud-compute"
      ))
    }
    let options = GenerationOptions(
      temperature: request.temperature,
      maximumResponseTokens: request.maximumResponseTokens
    )
    let instructions = request.instructions.map { Instructions($0) }
    let started = Date()
    do {
      let schema = try request.schema.map { try SchemaBuilder.generationSchema(fromJSON: $0) }
      switch request.target {
      case .onDevice:
        let session = LanguageModelSession(model: .default, instructions: instructions)
        return try await generate(session, prompt: request.prompt, schema: schema, options: options, started: started)
      case .privateCloudCompute:
        let session = LanguageModelSession(model: PrivateCloudComputeLanguageModel(), instructions: instructions)
        return try await generate(session, prompt: request.prompt, schema: schema, options: options, started: started)
      }
    } catch {
      return failure(ModelErrorMapper.map(error))
    }
  }

  private static func generate(
    _ session: LanguageModelSession,
    prompt: String,
    schema: GenerationSchema?,
    options: GenerationOptions,
    started: Date
  ) async throws -> [String: Any] {
    if let schema {
      let response = try await session.respond(to: prompt, schema: schema, options: options)
      return success(response.content.jsonString, usage: response.usage, started: started)
    }
    let response = try await session.respond(to: prompt, options: options)
    return success(response.content, usage: response.usage, started: started)
  }

  private static func success(_ content: String, usage: LanguageModelSession.Usage, started: Date) -> [String: Any] {
    [
      "ok": true,
      "content": content,
      "inputTokens": usage.input.totalTokenCount,
      "outputTokens": usage.output.totalTokenCount,
      "seconds": Date().timeIntervalSince(started),
    ]
  }

  private static func failure(_ failure: ModelFailure) -> [String: Any] {
    [
      "ok": false,
      "code": failure.code.rawValue,
      "message": failure.message,
      "resetDate": failure.resetDate.map(isoString) ?? NSNull(),
    ]
  }

  private static func isoString(_ date: Date) -> String {
    ISO8601DateFormatter().string(from: date)
  }
}

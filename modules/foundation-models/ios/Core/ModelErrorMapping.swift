import Foundation
import FoundationModels

/// The stable codes the TypeScript wrapper turns into typed errors. Add a case, add a class.
public enum ModelFailureCode: String, Sendable, CaseIterable {
  case entitlementMissing
  case quotaReached
  case rateLimited
  case contextSizeExceeded
  case guardrailViolation
  case refusal
  case timeout
  case networkFailure
  case serviceUnavailable
  case unsupportedLanguage
  case unsupportedGuide
  case unsupportedCapability
  case unsupportedTranscript
  case concurrentRequests
  case assetsUnavailable
  case invalidSchema
  case invalidOutput
  case cancelled
  case unknown
}

/// What a failed call reports to JavaScript: a code, a message safe to log, and the wait hint
/// the framework gave, if any (`.rateLimited` and PCC `.quotaLimitReached` carry one).
public struct ModelFailure: Equatable, Sendable {
  public let code: ModelFailureCode
  public let message: String
  public let resetDate: Date?

  public init(code: ModelFailureCode, message: String, resetDate: Date? = nil) {
    self.code = code
    self.message = message
    self.resetDate = resetDate
  }
}

public enum ModelErrorMapper {
  /// Without the managed entitlement `com.apple.developer.private-cloud-compute`, PCC's
  /// `respond()` throws `LanguageModelError` code -1 wrapping this domain and code
  /// (GOO-1119 spike, macOS 27 host). Apple's docs also describe a SIGTRAP on iOS, so the
  /// module refuses PCC before the call when the build was made without the entitlement;
  /// this mapping is the backstop.
  public static let entitlementErrorDomain = "ModelManagerServices.ModelManagerError"
  public static let entitlementErrorCode = 1046

  public static func map(_ error: any Error) -> ModelFailure {
    if error is CancellationError {
      return ModelFailure(code: .cancelled, message: "generation cancelled")
    }
    if let schemaError = error as? SchemaBuildError {
      return ModelFailure(code: .invalidSchema, message: "\(schemaError)")
    }
    if let modelError = error as? LanguageModelError {
      return mapLanguageModelError(modelError)
    }
    if let pccError = error as? PrivateCloudComputeLanguageModel.Error {
      return mapPrivateCloudComputeError(pccError)
    }
    if let sessionError = error as? LanguageModelSession.Error {
      switch sessionError {
      case .concurrentRequests:
        return ModelFailure(code: .concurrentRequests, message: "a request was already in flight on this session")
      default:
        return ModelFailure(code: .unknown, message: "\(sessionError)")
      }
    }
    if error is SystemLanguageModel.Error {
      return ModelFailure(code: .assetsUnavailable, message: "on-device model assets are unavailable")
    }
    if error is GeneratedContent.ParsingError {
      return ModelFailure(code: .invalidOutput, message: "the model's output did not parse")
    }
    if error is GenerationSchema.SchemaError {
      return ModelFailure(code: .invalidSchema, message: "\(error)")
    }
    let nsError = error as NSError
    if containsEntitlementError(nsError) {
      return ModelFailure(
        code: .entitlementMissing,
        message: "Private Cloud Compute needs the entitlement com.apple.developer.private-cloud-compute"
      )
    }
    return ModelFailure(code: .unknown, message: "\(nsError.domain) \(nsError.code)")
  }

  /// True when the error, or any error under `NSUnderlyingErrorKey` or
  /// `NSMultipleUnderlyingErrorsKey`, is ModelManagerError 1046.
  public static func containsEntitlementError(_ error: NSError, depth: Int = 0) -> Bool {
    if error.domain == entitlementErrorDomain, error.code == entitlementErrorCode { return true }
    guard depth < 8 else { return false }
    var children: [NSError] = []
    if let underlying = error.userInfo[NSUnderlyingErrorKey] as? NSError { children.append(underlying) }
    if let several = error.userInfo[NSMultipleUnderlyingErrorsKey] as? [NSError] { children.append(contentsOf: several) }
    return children.contains { containsEntitlementError($0, depth: depth + 1) }
  }

  private static func mapLanguageModelError(_ error: LanguageModelError) -> ModelFailure {
    switch error {
    case .rateLimited(let info):
      return ModelFailure(code: .rateLimited, message: "rate limited", resetDate: info.resetDate)
    case .contextSizeExceeded(let info):
      return ModelFailure(
        code: .contextSizeExceeded,
        message: "context size exceeded: \(info.tokenCount) tokens of \(info.contextSize)"
      )
    case .guardrailViolation:
      return ModelFailure(code: .guardrailViolation, message: "blocked by the safety guardrail")
    case .refusal:
      return ModelFailure(code: .refusal, message: "the model declined")
    case .timeout:
      return ModelFailure(code: .timeout, message: "generation timed out")
    case .unsupportedLanguageOrLocale:
      return ModelFailure(code: .unsupportedLanguage, message: "language or locale not supported")
    case .unsupportedGenerationGuide:
      return ModelFailure(code: .unsupportedGuide, message: "a generation guide in the schema is not supported")
    case .unsupportedCapability:
      return ModelFailure(code: .unsupportedCapability, message: "capability not supported by this model")
    case .unsupportedTranscriptContent:
      return ModelFailure(code: .unsupportedTranscript, message: "transcript content not supported")
    @unknown default:
      let nsError = error as NSError
      if containsEntitlementError(nsError) {
        return ModelFailure(
          code: .entitlementMissing,
          message: "Private Cloud Compute needs the entitlement com.apple.developer.private-cloud-compute"
        )
      }
      return ModelFailure(code: .unknown, message: "\(nsError.domain) \(nsError.code)")
    }
  }

  private static func mapPrivateCloudComputeError(_ error: PrivateCloudComputeLanguageModel.Error) -> ModelFailure {
    switch error {
    case .quotaLimitReached(let info):
      return ModelFailure(code: .quotaReached, message: "Private Cloud Compute quota reached", resetDate: info.resetDate)
    case .networkFailure:
      return ModelFailure(code: .networkFailure, message: "Private Cloud Compute is unreachable")
    case .serviceUnavailable:
      return ModelFailure(code: .serviceUnavailable, message: "Private Cloud Compute is unavailable")
    @unknown default:
      return ModelFailure(code: .unknown, message: "\(error)")
    }
  }
}

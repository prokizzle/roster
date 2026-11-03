import Foundation
import FoundationModels
import Testing

@testable import RosterFoundationModelsCore

private func entitlementChain() -> NSError {
  let inner = NSError(domain: ModelErrorMapper.entitlementErrorDomain, code: ModelErrorMapper.entitlementErrorCode)
  return NSError(
    domain: "FoundationModels.LanguageModelError",
    code: -1,
    userInfo: [NSMultipleUnderlyingErrorsKey: [inner]]
  )
}

@Test func mapsTheMissingEntitlementChainFromTheSpike() {
  let failure = ModelErrorMapper.map(entitlementChain())
  #expect(failure.code == .entitlementMissing)
  #expect(failure.message.contains("com.apple.developer.private-cloud-compute"))
  #expect(failure.resetDate == nil)
}

@Test func findsTheEntitlementErrorUnderASingleUnderlyingKey() {
  let inner = NSError(domain: ModelErrorMapper.entitlementErrorDomain, code: 1046)
  let outer = NSError(domain: "Other", code: 7, userInfo: [NSUnderlyingErrorKey: inner])
  #expect(ModelErrorMapper.containsEntitlementError(outer))
}

@Test func anotherModelManagerCodeIsNotTheEntitlement() {
  let inner = NSError(domain: ModelErrorMapper.entitlementErrorDomain, code: 1001)
  let outer = NSError(domain: "Other", code: 7, userInfo: [NSUnderlyingErrorKey: inner])
  #expect(!ModelErrorMapper.containsEntitlementError(outer))
  #expect(ModelErrorMapper.map(outer).code == .unknown)
}

@Test func mapsCancellation() {
  #expect(ModelErrorMapper.map(CancellationError()).code == .cancelled)
}

@Test func mapsSchemaBuildErrors() {
  let failure = ModelErrorMapper.map(SchemaBuildError.missingItems(path: "#/tags"))
  #expect(failure.code == .invalidSchema)
  #expect(failure.message.contains("#/tags"))
}

@Test func unknownErrorsNameDomainAndCodeOnly() {
  let failure = ModelErrorMapper.map(NSError(domain: "X", code: 42, userInfo: [NSLocalizedDescriptionKey: "secret text"]))
  #expect(failure.code == .unknown)
  #expect(failure.message == "X 42")
}

@Test func everyCodeIsAStableLowerCamelString() {
  for code in ModelFailureCode.allCases {
    #expect(code.rawValue.first!.isLowercase)
    #expect(!code.rawValue.contains(" "))
  }
}

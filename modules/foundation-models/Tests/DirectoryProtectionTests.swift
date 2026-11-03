import Foundation
import Testing
@testable import RosterFoundationModelsCore

@Suite("DirectoryProtection")
struct DirectoryProtectionTests {
  @Test func createsTheDirectoryAndExcludesItFromBackup() throws {
    let dir = FileManager.default.temporaryDirectory
      .appendingPathComponent("roster-protect-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: dir) }

    let status = try DirectoryProtection.protect(directoryAt: dir)

    #expect(FileManager.default.fileExists(atPath: dir.path))
    #expect(status.excludedFromBackup)
    let again = try dir.resourceValues(forKeys: [.isExcludedFromBackupKey])
    #expect(again.isExcludedFromBackup == true)
  }

  @Test func isIdempotentOnAnExistingDirectory() throws {
    let dir = FileManager.default.temporaryDirectory
      .appendingPathComponent("roster-protect-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: dir) }
    _ = try DirectoryProtection.protect(directoryAt: dir)
    let second = try DirectoryProtection.protect(directoryAt: dir)
    #expect(second.excludedFromBackup)
  }

  @Test func theProtectionClassIsTheCompleteUntilFirstUnlockOne() {
    #expect(DirectoryProtection.protectionClass == "NSFileProtectionCompleteUntilFirstUserAuthentication")
  }
}

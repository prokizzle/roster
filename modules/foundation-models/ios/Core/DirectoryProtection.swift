import Foundation

/// Marks the local store's directory as never leaving the phone (goodparts-82q): excluded from
/// iCloud and iTunes backup, and on iOS stamped with the data-protection class as a file
/// attribute (app.plugin.js, `DATA_PROTECTION_CLASS`). The store build also claims the
/// `com.apple.developer.default-data-protection` entitlement; the sideload claims no entitlement
/// at all, because a Personal Team profile does not carry Data Protection (goodparts-oak6). The
/// class is iOS's default for an app's files either way, so the attribute, not the entitlement, is
/// what the store's protection rests on, and the read-back lets the app log what actually holds.
public enum DirectoryProtection {
  /// Must equal `DATA_PROTECTION_CLASS` in app.plugin.js; plugin.test.ts holds the two together.
  public static let protectionClass = "NSFileProtectionCompleteUntilFirstUserAuthentication"

  public struct Status: Sendable, Equatable {
    public let excludedFromBackup: Bool
    /// The file-protection attribute read back, nil where the platform has none (macOS).
    public let protection: String?
  }

  /// Creates the directory if needed, applies both marks, and reads them back.
  public static func protect(directoryAt url: URL) throws -> Status {
    let fm = FileManager.default
    try fm.createDirectory(at: url, withIntermediateDirectories: true)

    var marked = url
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try marked.setResourceValues(values)

    #if os(iOS)
    try fm.setAttributes(
      [.protectionKey: FileProtectionType(rawValue: protectionClass)],
      ofItemAtPath: url.path
    )
    #endif

    let read = try url.resourceValues(forKeys: [.isExcludedFromBackupKey])
    let attributes = try fm.attributesOfItem(atPath: url.path)
    let protection = (attributes[.protectionKey] as? FileProtectionType)?.rawValue
      ?? attributes[.protectionKey] as? String
    return Status(excludedFromBackup: read.isExcludedFromBackup ?? false, protection: protection)
  }
}

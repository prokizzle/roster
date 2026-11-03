import ExpoModulesCore

/// The one native call the local SQLite store needs (goodparts-82q): mark its directory as
/// excluded from backup and data-protected, then report what holds. expo-sqlite opens the
/// database in that directory afterwards.
public class RosterLocalStoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RosterLocalStore")

    Constants(["protectionClass": DirectoryProtection.protectionClass])

    AsyncFunction("protectDirectory") { (path: String) throws -> [String: Any] in
      let status = try DirectoryProtection.protect(directoryAt: URL(fileURLWithPath: path, isDirectory: true))
      return [
        "excludedFromBackup": status.excludedFromBackup,
        "protection": status.protection as Any,
      ]
    }
  }
}

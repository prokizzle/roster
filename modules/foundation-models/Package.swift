// swift-tools-version: 6.0
// Host-side test harness for the pure Swift core (schema building, error mapping). The Expo
// pod compiles the same files from ios/; this package exists so `swift test` runs them on a
// macOS 27 host without an Expo prebuild, the way BecomingOne's packages use Tuist.
import PackageDescription

let package = Package(
  name: "RosterFoundationModelsCore",
  platforms: [.macOS("27.0"), .iOS("27.0")],
  targets: [
    .target(name: "RosterFoundationModelsCore", path: "ios/Core"),
    .testTarget(
      name: "RosterFoundationModelsCoreTests",
      dependencies: ["RosterFoundationModelsCore"],
      path: "Tests"
    ),
  ]
)

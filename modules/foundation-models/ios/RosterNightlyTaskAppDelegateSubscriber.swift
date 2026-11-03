import ExpoModulesCore

/// Registers the nightly task's handler during app launch. BGTaskScheduler requires the handler
/// before `application(_:didFinishLaunchingWithOptions:)` returns, which is earlier than any
/// Expo module's `OnCreate`, so this subscriber exists apart from the module.
public class RosterNightlyTaskAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    NightlyTaskRuntime.shared.register()
    return false
  }
}

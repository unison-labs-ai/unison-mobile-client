require "json"

package = JSON.parse(File.read(File.join(__dir__, "..", "package.json")))

Pod::Spec.new do |s|
  s.name           = "UnisonLiveActivity"
  s.version        = package["version"]
  s.summary        = package["description"]
  s.description    = package["description"]
  s.license        = "MIT"
  s.author         = "Unison"
  s.homepage       = "https://unison.app"
  # The module's ActivityKit code is all @available(iOS 16.1, *)-guarded, so the pod
  # declares a low floor; expo-modules-autolinking raises it to match ExpoModulesCore
  # (the app resolves to iOS 16.4) at pod-install time.
  s.platforms      = { :ios => "15.1" }
  s.swift_version  = "5.9"
  s.source         = { git: "" }
  s.static_framework = true

  s.dependency "ExpoModulesCore"

  # Build the Swift as a clang module, whole-module — matching how
  # expo-modules-autolinking configures its first-party module pods.
  s.pod_target_xcconfig = {
    "DEFINES_MODULE" => "YES",
    "SWIFT_COMPILATION_MODE" => "wholemodule"
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end

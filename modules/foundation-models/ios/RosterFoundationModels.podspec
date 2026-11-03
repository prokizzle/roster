Pod::Spec.new do |s|
  s.name           = 'RosterFoundationModels'
  s.version        = '0.1.0'
  s.summary        = 'Apple Foundation Models (on-device and Private Cloud Compute) for The Roster'
  s.description    = 'Expo module: availability, PCC quota and a schema-guided respond() over FoundationModels.'
  s.author         = 'Nick Prokesch'
  s.homepage       = 'https://github.com/feeling-mindful/goodparts'
  s.platforms      = { :ios => '27.0' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'FoundationModels', 'BackgroundTasks'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end

import { describe, expect, it } from 'vitest';
import { assessPrebuild, entitlementKeys, xcodeEnvLocal } from '../../scripts/sideload-prebuild.mjs';

// The sideload script's checks on the generated ios/ folder (goodparts-oak6, decision 012).
const good = {
  pbxproj: 'PRODUCT_BUNDLE_IDENTIFIER = "com.feelingmindful.roster.sideload";\nPRODUCT_BUNDLE_IDENTIFIER = "com.feelingmindful.roster.sideload";',
  entitlements: '<key>com.apple.developer.default-data-protection</key>\n<string>NSFileProtectionCompleteUntilFirstUserAuthentication</string>',
  infoPlist: '<key>BGTaskSchedulerPermittedIdentifiers</key><array><string>com.feelingmindful.roster.nightly</string></array>\n<key>RosterPrivateCloudComputeEntitled</key>\n<false/>',
  expoPlist: '<key>EXUpdatesEnabled</key>\n<false/>',
};

describe('assessPrebuild', () => {
  it('accepts the sideload project', () => {
    expect(assessPrebuild(good)).toEqual([]);
  });

  it('refuses the store bundle id, a named team, and a quoted or bare id alike', () => {
    expect(assessPrebuild({ ...good, pbxproj: 'PRODUCT_BUNDLE_IDENTIFIER = com.feelingmindful.roster;' })).toEqual([
      'the Xcode project does not use com.feelingmindful.roster.sideload',
      'the Xcode project carries another bundle id: com.feelingmindful.roster',
    ]);
    expect(assessPrebuild({ ...good, pbxproj: 'PRODUCT_BUNDLE_IDENTIFIER = com.feelingmindful.roster.sideload;' })).toEqual([]);
    expect(assessPrebuild({ ...good, pbxproj: `${good.pbxproj}\nDEVELOPMENT_TEAM = ABCDE12345;` })).toEqual(['the Xcode project names a development team; the sideload leaves that to Xcode']);
  });

  it('refuses a Private Cloud Compute claim and missing data protection', () => {
    expect(assessPrebuild({ ...good, entitlements: `${good.entitlements}\n<key>com.apple.developer.private-cloud-compute</key><true/>` })).toEqual([
      'the entitlements claim com.apple.developer.private-cloud-compute; a Personal Team cannot sign it',
    ]);
    expect(assessPrebuild({ ...good, entitlements: '' })).toEqual(['the entitlements lack com.apple.developer.default-data-protection']);
  });

  it('refuses the Info.plist flag on, a missing nightly task, EAS Update on, and a Sentry phase', () => {
    expect(assessPrebuild({ ...good, infoPlist: good.infoPlist.replace('<false/>', '<true/>') })).toEqual(['Info.plist does not say RosterPrivateCloudComputeEntitled = false']);
    expect(assessPrebuild({ ...good, infoPlist: '<key>RosterPrivateCloudComputeEntitled</key>\n<false/>' })).toEqual(['Info.plist does not permit com.feelingmindful.roster.nightly']);
    expect(assessPrebuild({ ...good, expoPlist: '<key>EXUpdatesEnabled</key>\n<true/>' })).toEqual(['Supporting/Expo.plist does not turn EAS Update off']);
    expect(assessPrebuild({ ...good, pbxproj: `${good.pbxproj}\nshellScript = "sentry-cli upload";` })).toEqual(['the Xcode project still has a Sentry phase']);
  });
});

describe('entitlementKeys', () => {
  it('lists the claimed keys', () => {
    expect(entitlementKeys(good.entitlements)).toEqual(['com.apple.developer.default-data-protection']);
    expect(entitlementKeys('')).toEqual([]);
  });
});

describe('xcodeEnvLocal', () => {
  it('exports the node path, quoted', () => {
    expect(xcodeEnvLocal('/Users/x/.local/share/mise/installs/node/22.22.2/bin/node')).toContain('export NODE_BINARY="/Users/x/.local/share/mise/installs/node/22.22.2/bin/node"\n');
  });
});

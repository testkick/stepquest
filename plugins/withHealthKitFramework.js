/**
 * Custom Expo Config Plugin — withHealthKitFramework
 *
 * The react-native-health plugin sets entitlements and Info.plist entries but
 * does NOT add HealthKit.framework to the Xcode "Link Binary With Libraries"
 * build phase.  Without that explicit linker entry the HealthKit permission
 * prompt never fires on a clean install.
 *
 * This plugin uses @expo/config-plugins' withXcodeProject modifier to call
 * project.addFramework('HealthKit.framework', { target }) so the compiler
 * bakes the framework hooks into the final binary.
 *
 * It also uses withEntitlementsPlist to guarantee the
 * com.apple.developer.healthkit entitlement is explicitly set to `true` in the
 * generated .entitlements file. Without this key the provisioning profile will
 * not include the HealthKit capability, causing iOS to silently return
 * NotDetermined from HKHealthStore.requestAuthorization (the "Already
 * Determined" silent-return bug).
 */

const { withXcodeProject, withEntitlementsPlist, withInfoPlist } = require('@expo/config-plugins');

/**
 * @param {import('@expo/config-plugins').ExpoConfig} config
 * @returns {import('@expo/config-plugins').ExpoConfig}
 */
const withHealthKitEntitlements = (config) => {
  return withEntitlementsPlist(config, (cfg) => {
    const entitlements = cfg.modResults;

    // Explicitly set the primary HealthKit entitlement to true.
    // This is the key Apple checks when deciding whether to present the
    // HKHealthStore.requestAuthorization sheet. If it is absent or false the
    // OS silently returns NotDetermined without showing any prompt.
    if (entitlements['com.apple.developer.healthkit'] !== true) {
      console.log(
        '[withHealthKitFramework] Setting com.apple.developer.healthkit = true in .entitlements'
      );
      entitlements['com.apple.developer.healthkit'] = true;
    } else {
      console.log(
        '[withHealthKitFramework] com.apple.developer.healthkit already true — no change needed.'
      );
    }

    // Ensure the access array is present (required by some HealthKit APIs).
    if (!Array.isArray(entitlements['com.apple.developer.healthkit.access'])) {
      console.log(
        '[withHealthKitFramework] Adding com.apple.developer.healthkit.access = [] in .entitlements'
      );
      entitlements['com.apple.developer.healthkit.access'] = [];
    }

    console.log(
      '[withHealthKitFramework] Final HealthKit entitlements:',
      JSON.stringify({
        'com.apple.developer.healthkit': entitlements['com.apple.developer.healthkit'],
        'com.apple.developer.healthkit.access': entitlements['com.apple.developer.healthkit.access'],
        'com.apple.developer.healthkit.background-delivery':
          entitlements['com.apple.developer.healthkit.background-delivery'],
      }, null, 2)
    );

    return cfg;
  });
};

/**
 * @param {import('@expo/config-plugins').ExpoConfig} config
 * @returns {import('@expo/config-plugins').ExpoConfig}
 */
const withHealthKitFrameworkLinker = (config) => {
  return withXcodeProject(config, async (cfg) => {
    const project = cfg.modResults;

    // Resolve the project name the same way Expo internals do
    const projectName = cfg.modRequest.projectName;

    try {
      const {
        getApplicationNativeTarget,
      } = require('@expo/config-plugins/build/ios/utils/Xcodeproj');

      const { uuid: targetUuid } = getApplicationNativeTarget({
        project,
        projectName,
      });

      // addFramework is idempotent in xcode package — it won't duplicate
      // an entry if HealthKit.framework is already listed.
      const result = project.addFramework('HealthKit.framework', {
        target: targetUuid,
        // 'Required' status (weak: false is the default — produces "Required")
        weak: false,
      });

      if (result) {
        console.log(
          '[withHealthKitFramework] HealthKit.framework added to Link Binary With Libraries (Required).'
        );
      } else {
        console.log(
          '[withHealthKitFramework] HealthKit.framework was already present — no changes needed.'
        );
      }
    } catch (err) {
      console.error('[withHealthKitFramework] Failed to add HealthKit.framework:', err);
    }

    return cfg;
  });
};

/**
 * Strips "healthkit" from UIRequiredDeviceCapabilities in Info.plist.
 *
 * Apple returns ITMS-90863 / ITMS-90984 when healthkit is listed as a
 * required device capability because Silicon Macs and Vision Pro lack
 * HealthKit hardware. The app should use the HealthKit *entitlement* (which
 * we keep) and check availability at runtime via HKHealthStore.isAvailable(),
 * but must NOT declare it as a required capability in the plist.
 *
 * @param {import('@expo/config-plugins').ExpoConfig} config
 * @returns {import('@expo/config-plugins').ExpoConfig}
 */
const withHealthKitRequiredCapabilityRemoved = (config) => {
  return withInfoPlist(config, (cfg) => {
    const infoPlist = cfg.modResults;

    if (Array.isArray(infoPlist.UIRequiredDeviceCapabilities)) {
      const before = infoPlist.UIRequiredDeviceCapabilities.length;
      infoPlist.UIRequiredDeviceCapabilities =
        infoPlist.UIRequiredDeviceCapabilities.filter(
          (cap) => cap !== 'healthkit'
        );
      const after = infoPlist.UIRequiredDeviceCapabilities.length;

      if (before !== after) {
        console.log(
          '[withHealthKitFramework] Removed "healthkit" from UIRequiredDeviceCapabilities ' +
            `(was ${before} entries, now ${after}).`
        );
      } else {
        console.log(
          '[withHealthKitFramework] UIRequiredDeviceCapabilities does not contain "healthkit" — no removal needed.'
        );
      }
    } else {
      console.log(
        '[withHealthKitFramework] UIRequiredDeviceCapabilities is not an array — skipping healthkit removal.'
      );
    }

    return cfg;
  });
};

/**
 * Combined plugin: sets entitlements first, removes healthkit from required
 * capabilities, then links the framework.
 *
 * @param {import('@expo/config-plugins').ExpoConfig} config
 * @returns {import('@expo/config-plugins').ExpoConfig}
 */
const withHealthKitFramework = (config) => {
  config = withHealthKitEntitlements(config);
  config = withHealthKitRequiredCapabilityRemoved(config);
  config = withHealthKitFrameworkLinker(config);
  return config;
};

module.exports = withHealthKitFramework;

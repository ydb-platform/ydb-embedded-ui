import {SETTING_KEYS} from '../../../store/reducers/settings/constants';
import {PAGE_IDS} from '../../../utils/constants';
import {
    applyBlobStorageCapacityMetricsSettingAvailability,
    applyDetailedStorageViewSettingAvailability,
    getUserSettings,
} from '../settings';

function getSettingKeys() {
    return getUserSettings({singleClusterMode: true})
        .flatMap((page) => page.sections)
        .flatMap((section) => section.settings)
        .filter((setting) => 'settingKey' in setting)
        .map((setting) => setting.settingKey);
}

describe('getUserSettings', () => {
    test('does not expose the removed network table experiment', () => {
        expect(getSettingKeys()).not.toContain('enableNetworkTable');
    });

    test('does not expose the removed storage expert mode experiment', () => {
        expect(getSettingKeys()).not.toContain('enableStorageExpertMode');
    });

    test('does not expose the removed database navigation experiment', () => {
        expect(getSettingKeys()).not.toContain('enableTenantNavigationV2');
    });

    test('hides Experiments only when no settings remain', () => {
        const pages = getUserSettings({singleClusterMode: true});
        const withoutStorage = applyDetailedStorageViewSettingAvailability(pages, false);
        expect(withoutStorage.some((page) => page.id === PAGE_IDS.EXPERIMENTS)).toBe(true);
        const withoutExperiments = applyBlobStorageCapacityMetricsSettingAvailability(
            withoutStorage,
            false,
        );
        expect(withoutExperiments.some((page) => page.id === PAGE_IDS.EXPERIMENTS)).toBe(false);
    });

    test('exposes blob storage capacity metrics experiment', () => {
        expect(getSettingKeys()).toContain(SETTING_KEYS.ENABLE_BLOB_STORAGE_CAPACITY_METRICS);
    });
});

import {SETTING_KEYS} from '../../../store/reducers/settings/constants';
import {getUserSettings} from '../settings';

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

    test('exposes blob storage capacity metrics experiment', () => {
        expect(getSettingKeys()).toContain(SETTING_KEYS.ENABLE_BLOB_STORAGE_CAPACITY_METRICS);
    });
});

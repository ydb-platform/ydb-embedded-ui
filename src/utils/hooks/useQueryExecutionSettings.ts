import React from 'react';

import {isPlainObject} from 'lodash';

import {
    useSnapshotReadWriteAvailable,
    useTracingLevelOptionAvailable,
} from '../../store/reducers/capabilities/hooks';
import {SETTING_KEYS} from '../../store/reducers/settings/constants';
import type {SettingsObject} from '../../store/reducers/settings/types';
import {useSetting} from '../../store/reducers/settings/useSetting';
import type {QuerySettings} from '../../types/store/query';
import {
    DEFAULT_QUERY_SETTINGS,
    getEffectiveQueryTimeout,
    getEffectiveTransactionMode,
    querySettingsRestoreSchema,
} from '../query';

import {useQueryStreamingSetting} from './useQueryStreamingSetting';

export const useQuerySettings = () => {
    const enableTracingLevel = useTracingLevelOptionAvailable();
    const {
        value: storageSettings,
        saveValue,
        readBeforeWrite,
    } = useSetting<SettingsObject>(SETTING_KEYS.QUERY_EXECUTION_SETTINGS);

    const validatedSettings = React.useMemo(
        () => querySettingsRestoreSchema.parse(storageSettings),
        [storageSettings],
    );
    const [enableQueryStreaming] = useQueryStreamingSetting();
    const storedProfile =
        storageSettings && isPlainObject(storageSettings) ? storageSettings : validatedSettings;
    const profileConfirmed = !readBeforeWrite;
    const updateSettings = React.useCallback(
        (changes: Partial<QuerySettings>, profile?: SettingsObject) => {
            if (!profileConfirmed && profile === undefined) {
                return false;
            }
            return saveValue({...(profile ?? storedProfile), ...changes});
        },
        [profileConfirmed, storedProfile, saveValue],
    );

    const settings: QuerySettings = {
        ...validatedSettings,
        timeout: getEffectiveQueryTimeout(validatedSettings, enableQueryStreaming),
        tracingLevel: enableTracingLevel
            ? validatedSettings.tracingLevel
            : DEFAULT_QUERY_SETTINGS.tracingLevel,
    };

    const recoverProfile =
        readBeforeWrite && (async () => (await readBeforeWrite()) ?? storedProfile);

    return [settings, updateSettings, recoverProfile] as const;
};

export const useQueryExecutionSettings = () => {
    const [settings, updateSettings, recoverProfile] = useQuerySettings();
    const enableSnapshotReadWrite = useSnapshotReadWriteAvailable();
    const transactionMode = getEffectiveTransactionMode(
        settings.transactionMode,
        enableSnapshotReadWrite,
    );

    return [{...settings, transactionMode}, updateSettings, !recoverProfile] as const;
};

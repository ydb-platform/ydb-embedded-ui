import React from 'react';

import {QueryStatus, skipToken} from '@reduxjs/toolkit/query';

import {useTypedDispatch} from '../../../utils/hooks/useTypedDispatch';
import {useTypedSelector} from '../../../utils/hooks/useTypedSelector';

import {SUPERSEDED_SETTINGS_WRITE_ERROR, readSettingForUpdate, settingsApi} from './api';
import {getSettingValue, setSettingValue} from './settings';
import type {SettingSaveTarget} from './types';
import {isValidRemoteSetting, parseSettingValue} from './utils';

type SaveSettingValue<T> = (value: T | undefined) => boolean;

export function useSetting<T>(
    name?: string,
    onSaveError?: (target: SettingSaveTarget) => void,
): {
    value: T | undefined;
    saveValue: SaveSettingValue<T>;
    isLoading: boolean;
    readBeforeWrite?: () => Promise<T | undefined>;
} {
    const remoteAvailable = Boolean(window.api?.metaSettings);
    const dispatch = useTypedDispatch();

    const params = React.useMemo(() => {
        if (name && remoteAvailable) {
            return {name};
        }
        return skipToken;
    }, [remoteAvailable, name]);

    const {isLoading, status, currentData} = settingsApi.useGetSingleSettingQuery(params);
    const valid = React.useMemo(
        () => !name || isValidRemoteSetting(name, currentData),
        [name, currentData],
    );
    const [setMetaSetting] = settingsApi.useSetSingleSettingMutation();
    const settingValue = useTypedSelector((state) => getSettingValue(state, name)) as T | undefined;

    const saveValue = React.useCallback<SaveSettingValue<T>>(
        (value) => {
            if (!name) {
                return false;
            }
            if (remoteAvailable) {
                const saveRequest = setMetaSetting({name, value});
                if (onSaveError) {
                    saveRequest.unwrap().catch((error: unknown) => {
                        if (
                            error &&
                            typeof error === 'object' &&
                            'name' in error &&
                            error.name === SUPERSEDED_SETTINGS_WRITE_ERROR
                        ) {
                            return;
                        }
                        onSaveError('remote');
                    });
                }
                return true;
            }
            const saved = dispatch(setSettingValue(name, value));
            if (!saved) {
                onSaveError?.('local');
            }
            return saved;
        },
        [dispatch, remoteAvailable, name, onSaveError, setMetaSetting],
    );

    return {
        value: settingValue,
        saveValue,
        isLoading,
        readBeforeWrite:
            params !== skipToken && (status !== QueryStatus.fulfilled || !valid)
                ? async () =>
                      parseSettingValue<T>(await dispatch(readSettingForUpdate(params.name)))
                : undefined,
    };
}

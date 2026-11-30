import type {
    GetSettingsParams,
    GetSingleSettingParams,
    SetSettingResponse,
    SetSingleSettingParams,
    SettingValue,
} from '../../../types/api/settings';
import {serializeReduxError} from '../../../utils/errors/serializeReduxError';
import type {AppDispatch} from '../../defaultStore';
import {api} from '../api';

import {
    shouldSnapshotBeforeOverwriteLocalStorage,
    snapshotLocalStorageToRemoteOnce,
} from './RemoteLocalStorageSnapshot';
import {SETTINGS_OPTIONS} from './constants';
import {
    applyRemoteSettingToStoreAndLocalStorage,
    getLocalStorageValueToMigrateIfRemoteMissing,
    handleOptimisticSettingWrite,
} from './effects';
import {isValidRemoteSetting, shouldSyncSettingToLS, stringifySettingValue} from './utils';

const REMOTE_WRITE_DEBOUNCE_MS = 200;
const REMOTE_WRITE_IN_FLIGHT_TIMEOUT_MS = 10_000;

export const SUPERSEDED_SETTINGS_WRITE_ERROR = 'SupersededSettingsWriteError';

function waitForRemoteWrite(completion: Promise<void>): Promise<void> {
    return new Promise((resolve) => {
        // Bound the queue wait independently of the outcome reported to callers.
        const timeoutId = window.setTimeout(resolve, REMOTE_WRITE_IN_FLIGHT_TIMEOUT_MS);
        const release = () => {
            window.clearTimeout(timeoutId);
            resolve();
        };
        completion.then(release, release);
    });
}

type DebounceEntry<T> = {
    timeoutId: number | undefined;
    latestRequest: () => Promise<T>;
    pending: Array<{resolve: (value: T) => void; reject: (error: unknown) => void}>;
    inFlight: boolean;
};

const debouncedRemoteWrites = new Map<string, DebounceEntry<unknown>>();
const latestRemoteWrites = new Map<string, symbol>();
const inFlightLocalStorageMigrations = new Map<string, Promise<void>>();
const readsForUpdate = new Set<{name: string; client: typeof window.api.metaSettings}>();

function triggerFlushDebouncedRemoteWrite(key: string) {
    // Fire-and-forget: concurrency is serialized by `entry.inFlight`.
    flushDebouncedRemoteWrite(key).catch(() => {
        // best-effort
    });
}

async function flushDebouncedRemoteWrite(key: string) {
    const entry = debouncedRemoteWrites.get(key);
    if (!entry || entry.inFlight) {
        return;
    }

    entry.inFlight = true;
    entry.timeoutId = undefined;

    const pending = entry.pending;
    entry.pending = [];

    const completion = Promise.resolve()
        .then(entry.latestRequest)
        .then(
            (result) => pending.forEach((p) => p.resolve(result)),
            (error: unknown) => pending.forEach((p) => p.reject(error)),
        );

    try {
        await waitForRemoteWrite(completion);
    } finally {
        entry.inFlight = false;

        if (entry.pending.length > 0) {
            entry.timeoutId = window.setTimeout(() => {
                triggerFlushDebouncedRemoteWrite(key);
            }, REMOTE_WRITE_DEBOUNCE_MS);
        } else {
            debouncedRemoteWrites.delete(key);
        }
    }
}

function scheduleDebouncedRemoteWrite<T>(key: string, request: () => Promise<T>) {
    const existing = debouncedRemoteWrites.get(key) as DebounceEntry<T> | undefined;
    if (existing) {
        if (existing.timeoutId !== undefined) {
            clearTimeout(existing.timeoutId);
        }
        existing.latestRequest = request;
        return new Promise<T>((resolve, reject) => {
            existing.pending.push({resolve, reject});
            if (!existing.inFlight) {
                existing.timeoutId = window.setTimeout(() => {
                    triggerFlushDebouncedRemoteWrite(key);
                }, REMOTE_WRITE_DEBOUNCE_MS);
            }
        });
    }

    return new Promise<T>((resolve, reject) => {
        const entry: DebounceEntry<T> = {
            timeoutId: undefined,
            latestRequest: request,
            pending: [{resolve, reject}],
            inFlight: false,
        };
        debouncedRemoteWrites.set(key, entry as DebounceEntry<unknown>);
        entry.timeoutId = window.setTimeout(() => {
            triggerFlushDebouncedRemoteWrite(key);
        }, REMOTE_WRITE_DEBOUNCE_MS);
    });
}

function resolveRemoteSettingsClient() {
    if (window.api?.metaSettings) {
        return {client: window.api.metaSettings} as const;
    }

    return undefined;
}

function scheduleLocalStorageMigrationToRemoteIfMissing(args: {
    resolved: {
        client: {setSingleSetting: (params: SetSingleSettingParams) => Promise<SetSettingResponse>};
    };
    name: string;
    valueToMigrate: unknown;
}) {
    const {resolved, name, valueToMigrate} = args;
    // The pending user write will create the missing setting with its edited value.
    if ([...readsForUpdate].some((read) => read.name === name && read.client === resolved.client)) {
        return Promise.resolve();
    }
    const inFlightKey = name;

    const existing = inFlightLocalStorageMigrations.get(inFlightKey);
    if (existing) {
        return existing;
    }

    const promise = (async () => {
        try {
            const normalize = SETTINGS_OPTIONS[name]?.normalizeForMigration;
            const value = normalize ? normalize(valueToMigrate) : valueToMigrate;
            const data = await resolved.client.setSingleSetting({
                name,
                value: stringifySettingValue(value),
            });

            const status = data?.status;
            if (status && status !== 'SUCCESS') {
                throw new Error('Cannot migrate setting - status is not SUCCESS');
            }
        } catch {
            // best-effort
        }
    })();

    inFlightLocalStorageMigrations.set(inFlightKey, promise);
    promise.finally(() => {
        inFlightLocalStorageMigrations.delete(inFlightKey);
    });

    return promise;
}

export const settingsApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getSingleSetting: builder.query<SettingValue | undefined, GetSingleSettingParams>({
            queryFn: async ({name}, {dispatch}) => {
                try {
                    const resolved = resolveRemoteSettingsClient();
                    if (!resolved) {
                        throw new Error('MetaSettings API is not available');
                    }

                    const remoteValue = await resolved.client.getSingleSetting({
                        name,
                        preventBatching: SETTINGS_OPTIONS[name]?.preventBatching,
                    });
                    if (!isValidRemoteSetting(name, remoteValue)) {
                        throw new Error('Invalid remote setting');
                    }
                    if (shouldSnapshotBeforeOverwriteLocalStorage({name, remoteValue})) {
                        await snapshotLocalStorageToRemoteOnce(resolved);
                    }
                    const valueToMigrate = getLocalStorageValueToMigrateIfRemoteMissing({
                        name,
                        remoteValue,
                    });
                    if (valueToMigrate !== undefined) {
                        scheduleLocalStorageMigrationToRemoteIfMissing({
                            resolved,
                            name,
                            valueToMigrate,
                        }).catch(() => {
                            // best-effort
                        });
                    }
                    applyRemoteSettingToStoreAndLocalStorage({name, remoteValue, dispatch});
                    return {data: remoteValue};
                } catch (error) {
                    return {error: serializeReduxError(error)};
                }
            },
        }),
        setSingleSetting: builder.mutation({
            queryFn: async ({
                name,
                value,
            }: Omit<SetSingleSettingParams, 'value'> & {value: unknown}) => {
                const write = Symbol();
                latestRemoteWrites.set(name, write);

                try {
                    const resolved = resolveRemoteSettingsClient();
                    if (!resolved) {
                        throw new Error('MetaSettings API is not available');
                    }

                    const debounceKey = name;

                    const data = await scheduleDebouncedRemoteWrite<SetSettingResponse>(
                        debounceKey,
                        () =>
                            resolved.client.setSingleSetting({
                                name,
                                value: stringifySettingValue(value),
                            }),
                    );

                    const status = data?.status;

                    if (status && status !== 'SUCCESS') {
                        throw new Error('Cannot set setting - status is not SUCCESS');
                    }

                    return {data};
                } catch (error) {
                    // Each write replaces the whole setting. Only the latest value needs a warning.
                    return {
                        error:
                            latestRemoteWrites.get(name) === write
                                ? serializeReduxError(error)
                                : {name: SUPERSEDED_SETTINGS_WRITE_ERROR},
                    };
                } finally {
                    if (latestRemoteWrites.get(name) === write) {
                        latestRemoteWrites.delete(name);
                    }
                }
            },
            async onQueryStarted(args, {dispatch, queryFulfilled}) {
                const {name, value} = args;
                const shouldSyncToLS = shouldSyncSettingToLS(name);

                await handleOptimisticSettingWrite({
                    name,
                    value,
                    dispatch,
                    metaSettingsAvailable: Boolean(window.api?.metaSettings),
                    shouldSyncToLS,
                    awaitRemote: queryFulfilled,
                });
            },
        }),
        getSettings: builder.query<Record<string, SettingValue | undefined>, GetSettingsParams>({
            queryFn: async ({name}: GetSettingsParams, baseApi) => {
                try {
                    const resolved = resolveRemoteSettingsClient();
                    if (!resolved) {
                        throw new Error('MetaSettings API is not available');
                    }
                    const data = await resolved.client.getSettings({name});

                    const validNames = name.filter((key) => isValidRemoteSetting(key, data[key]));
                    const shouldSnapshotBeforeOverwrite = validNames.some((settingName) => {
                        const remoteValue = data[settingName];
                        return shouldSnapshotBeforeOverwriteLocalStorage({
                            name: settingName,
                            remoteValue,
                        });
                    });
                    if (shouldSnapshotBeforeOverwrite) {
                        await snapshotLocalStorageToRemoteOnce(resolved);
                    }

                    const dispatch = baseApi.dispatch as AppDispatch;

                    validNames.forEach((settingName) => {
                        const remoteValue = data[settingName];
                        const valueToMigrate = getLocalStorageValueToMigrateIfRemoteMissing({
                            name: settingName,
                            remoteValue,
                        });
                        if (valueToMigrate !== undefined) {
                            scheduleLocalStorageMigrationToRemoteIfMissing({
                                resolved,
                                name: settingName,
                                valueToMigrate,
                            }).catch(() => {
                                // best-effort
                            });
                        }
                        applyRemoteSettingToStoreAndLocalStorage({
                            name: settingName,
                            remoteValue,
                            dispatch,
                        });
                    });

                    dispatch(
                        settingsApi.util.upsertQueryEntries(
                            name.map((key) => ({
                                endpointName: 'getSingleSetting',
                                arg: {name: key},
                                value: data[key],
                            })),
                        ),
                    );

                    return {data};
                } catch (error) {
                    return {error: serializeReduxError(error)};
                }
            },
        }),
    }),
    overrideExisting: 'throw',
});

export const readSettingForUpdate = (name: string) => async (dispatch: AppDispatch) => {
    const read = {name, client: window.api?.metaSettings};
    readsForUpdate.add(read);
    try {
        const value = await dispatch(
            settingsApi.endpoints.getSingleSetting.initiate(
                {name},
                {subscribe: false, forceRefetch: true},
            ),
        ).unwrap();
        await inFlightLocalStorageMigrations.get(name);
        return value;
    } finally {
        readsForUpdate.delete(read);
    }
};

import {ThemeProvider} from '@gravity-ui/uikit';
import {act, fireEvent, screen, waitFor} from '@testing-library/react';
import {Router} from 'react-router-dom';
import {QueryParamProvider} from 'use-query-params';
import {ReactRouter5Adapter} from 'use-query-params/adapters/react-router-5';

import type {MetaSettingsAPI} from '../../../../../services/api/metaSettings';
import {configureStore} from '../../../../../store';
import {queryApi} from '../../../../../store/reducers/query/query';
import {setQueryAction} from '../../../../../store/reducers/queryActions/queryActions';
import {settingsApi} from '../../../../../store/reducers/settings/api';
import {SETTING_KEYS} from '../../../../../store/reducers/settings/constants';
import {readSettingValueFromLS} from '../../../../../store/reducers/settings/utils';
import type {QuerySettings} from '../../../../../types/store/query';
import {DEFAULT_QUERY_SETTINGS, RESOURCE_POOL_NO_OVERRIDE_VALUE} from '../../../../../utils/query';
import {renderWithStore} from '../../../../../utils/tests/providers';
import * as metrica from '../../../../../utils/yaMetrica';
import {TenantContextProvider} from '../../../TenantContext';
import {QuerySettingsDialog} from '../QuerySettingsDialog';

const profileKey = SETTING_KEYS.QUERY_EXECUTION_SETTINGS;
const database = '/local';
const tenant = {database, databaseFullPath: database, path: database};
const savedScan = {queryMode: 'scan', timeout: 30} as const;
const originalApi = window.api;
const originalMatchMedia = window.matchMedia;

async function renderSettingsDialog(
    settings: Partial<QuerySettings> | undefined,
    resourcePools: string[] = [],
    metaSettings?: MetaSettingsAPI,
) {
    window.matchMedia = jest.fn().mockReturnValue({
        matches: false,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    });
    if (settings) {
        localStorage.setItem(profileKey, JSON.stringify({...DEFAULT_QUERY_SETTINGS, ...settings}));
    }
    const storeConfiguration = configureStore();
    window.api.metaSettings = metaSettings;
    const {history, store} = storeConfiguration;
    await store.dispatch(
        queryApi.util.upsertQueryData('getResourcePools', {database}, resourcePools),
    );
    store.dispatch(setQueryAction('settings'));

    renderWithStore(
        <ThemeProvider theme="light">
            <Router history={history}>
                <QueryParamProvider adapter={ReactRouter5Adapter}>
                    <TenantContextProvider {...tenant}>
                        <QuerySettingsDialog />
                    </TenantContextProvider>
                </QueryParamProvider>
            </Router>
        </ThemeProvider>,
        {storeConfiguration},
    );
    return store;
}

async function renderDialogWithPoolReset() {
    const store = await renderSettingsDialog({...savedScan, resourcePool: 'old-pool'}, [
        'old-pool',
        'available-pool',
    ]);
    const pool = screen.getByRole('combobox', {name: 'Resource pool'});
    expect(pool).toHaveTextContent('old-pool');
    act(() => {
        store.dispatch(
            queryApi.util.updateQueryData('getResourcePools', {database}, () => ['available-pool']),
        );
    });
    await waitFor(() => expect(pool).toHaveTextContent('No pool override'));
}

beforeEach(() => {
    jest.spyOn(metrica, 'reachMetricaGoal').mockImplementation(() => {});
});

afterEach(() => {
    jest.restoreAllMocks();
    window.api = originalApi;
    window.matchMedia = originalMatchMedia;
    localStorage.removeItem(profileKey);
});

function reopenSettings(store: ReturnType<typeof configureStore>['store']) {
    act(() => {
        store.dispatch(setQueryAction('settings'));
    });
}

async function applySettings() {
    fireEvent.click(screen.getByRole('button', {name: 'Apply'}));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

async function selectQueryType(name: RegExp) {
    fireEvent.click(screen.getByRole('combobox', {name: 'Query type'}));
    fireEvent.click(await screen.findByRole('option', {name}));
}

function openAdvanced() {
    fireEvent.click(screen.getByRole('button', {name: 'Advanced settings'}));
}

function numberInput(name: string) {
    return screen.getByRole('spinbutton', {name});
}

function changeNumber(name: string, value: number) {
    fireEvent.change(numberInput(name), {target: {value: String(value)}});
}

async function returnToScan() {
    openAdvanced();
    expect(numberInput('Timeout in seconds')).toHaveValue(30);
    await selectQueryType(/^YQL — QueryService/);
    await selectQueryType(/^Scan Legacy$/);
    expect(numberInput('Timeout in seconds')).toHaveValue(null);
}

function expectApplyEvent(changed: readonly string[], fields: Record<string, unknown> = {}) {
    const track = jest.mocked(metrica.reachMetricaGoal);
    if (!changed.length) {
        expect(track).not.toHaveBeenCalled();
        return;
    }

    expect(track).toHaveBeenCalledTimes(1);
    const [[goal, params]] = track.mock.calls;
    expect(goal).toBe('applyQuerySettings');
    expect(params).toMatchObject(fields);
    const flags = Object.entries(params ?? {}).filter(([key]) => key.endsWith('Changed'));
    expect(flags).toEqual(changed.map((key) => [key, true]));
}

async function openAfterFailedProfileRead(settings?: Partial<QuerySettings>) {
    const {MetaSettingsAPI} = await import('../../../../../services/api/metaSettings');
    const client = new MetaSettingsAPI(
        {},
        {
            singleClusterMode: true,
            proxyMeta: false,
            useRelativePath: false,
            csrfTokenGetter: () => '',
        },
    );
    const read = jest.spyOn(client, 'getSettings').mockImplementation(async (params) => {
        if (params.name.includes(profileKey)) {
            throw new Error('Service unavailable');
        }
        return {};
    });
    const write = jest.spyOn(client, 'setSingleSetting').mockResolvedValue({status: 'SUCCESS'});
    const store = await renderSettingsDialog(settings, [], client);
    const selectProfile = settingsApi.endpoints.getSingleSetting.select({name: profileKey});
    await waitFor(() => expect(selectProfile(store.getState()).isError).toBe(true));

    async function applyAndReadProfile() {
        await applySettings();
        await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
        const [saved] = write.mock.calls[0];
        expect(saved.name).toBe(profileKey);
        return JSON.parse(saved.value);
    }
    return {read, write, store, applyAndReadProfile};
}

test('a confirmed missing remote profile receives one write with the edited local settings', async () => {
    const local = {
        ...DEFAULT_QUERY_SETTINGS,
        statisticsMode: 'none',
        transactionMode: 'snapshot-read-write',
        limitRows: 17,
    } as const;
    const {read, applyAndReadProfile} = await openAfterFailedProfileRead(local);
    read.mockResolvedValue({});
    changeNumber('Limit rows', 49);

    expect(await applyAndReadProfile()).toEqual({...local, limitRows: 49});
});

test('a failed profile read allows closing without a write and retrying an edit', async () => {
    const {read, write, store, applyAndReadProfile} = await openAfterFailedProfileRead();
    await applySettings();
    expect(localStorage.getItem(profileKey)).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expectApplyEvent([]);

    reopenSettings(store);
    changeNumber('Limit rows', 49);
    fireEvent.click(screen.getByRole('button', {name: 'Apply'}));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Click Apply to try again');
    expect(alert).toHaveFocus();
    expect(numberInput('Limit rows')).toHaveValue(49);
    expect(write).not.toHaveBeenCalled();
    expectApplyEvent([]);

    const saved = {
        transactionMode: 'snapshot-read-write',
        statisticsMode: 'none',
        futureField: true,
    };
    read.mockResolvedValue({[profileKey]: JSON.stringify(saved)});
    expect(await applyAndReadProfile()).toEqual({...saved, limitRows: 49});
    expectApplyEvent(['limitRowsChanged'], {
        transactionMode: saved.transactionMode,
        statisticsMode: saved.statisticsMode,
    });
});

test.each([undefined, 49])(
    'Apply saves the cleared Scan timeout after profile recovery (limit edit: %s)',
    async (limitRows) => {
        const profile = {...DEFAULT_QUERY_SETTINGS, ...savedScan, futureField: true};
        const {read, applyAndReadProfile} = await openAfterFailedProfileRead(profile);
        await returnToScan();
        if (limitRows !== undefined) {
            changeNumber('Limit rows', limitRows);
        }

        read.mockClear().mockResolvedValue({[profileKey]: JSON.stringify(profile)});
        expect(await applyAndReadProfile()).toEqual({
            ...profile,
            timeout: undefined,
            limitRows: limitRows ?? profile.limitRows,
        });
        expect(read).toHaveBeenCalledWith({name: [profileKey]});
        expectApplyEvent(limitRows === undefined ? [] : ['limitRowsChanged']);
    },
);

test.each([undefined, 50000])(
    'Apply ignores the automatic pool reset and restored timeout (limit edit: %s)',
    async (limitRows) => {
        await renderDialogWithPoolReset();
        const initial = readSettingValueFromLS<QuerySettings>(profileKey);
        await returnToScan();
        changeNumber('Timeout in seconds', 30);
        if (limitRows !== undefined) {
            jest.mocked(metrica.reachMetricaGoal).mockImplementationOnce(() => {
                throw new Error('Counter unavailable');
            });
            changeNumber('Limit rows', limitRows);
        }
        await applySettings();

        expect(readSettingValueFromLS(profileKey)).toStrictEqual({
            ...initial,
            resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE,
            limitRows: limitRows ?? initial?.limitRows,
        });
        expectApplyEvent(limitRows === undefined ? [] : ['limitRowsChanged'], {
            limitRows,
            queryMode: 'scan',
            timeoutSeconds: 30,
            resourcePoolOverride: false,
        });
    },
);

test.each([undefined, 45])(
    'tracks automatic and manual timeout changes when switching query types (seconds: %s)',
    async (seconds) => {
        const store = await renderSettingsDialog({queryMode: 'query', timeout: null});
        openAdvanced();
        await selectQueryType(/^Scan Legacy$/);
        if (seconds !== undefined) {
            changeNumber('Timeout in seconds', seconds);
        }
        await applySettings();
        expectApplyEvent(
            seconds === undefined ? ['queryModeChanged'] : ['queryModeChanged', 'timeoutChanged'],
            {
                queryMode: 'scan',
                timeoutSeconds: seconds ?? null,
            },
        );

        jest.mocked(metrica.reachMetricaGoal).mockClear();
        reopenSettings(store);
        openAdvanced();
        expect(numberInput('Timeout in seconds')).toHaveValue(seconds ?? null);
        await selectQueryType(/^YQL — QueryService/);
        await applySettings();
        expectApplyEvent(['queryModeChanged'], {queryMode: 'query', timeoutSeconds: null});
    },
);

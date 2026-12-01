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
        localStorage.setItem(
            SETTING_KEYS.QUERY_EXECUTION_SETTINGS,
            JSON.stringify({...DEFAULT_QUERY_SETTINGS, ...settings}),
        );
    }
    const storeConfiguration = configureStore();
    window.api.metaSettings = metaSettings;
    const {history, store} = storeConfiguration;
    await store.dispatch(
        queryApi.util.upsertQueryData('getResourcePools', {database: '/local'}, resourcePools),
    );
    store.dispatch(setQueryAction('settings'));

    renderWithStore(
        <ThemeProvider theme="light">
            <Router history={history}>
                <QueryParamProvider adapter={ReactRouter5Adapter}>
                    <TenantContextProvider
                        database="/local"
                        databaseFullPath="/local"
                        path="/local"
                    >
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
    const store = await renderSettingsDialog({resourcePool: 'old-pool'}, [
        'old-pool',
        'available-pool',
    ]);
    const pool = screen.getByRole('combobox', {name: 'Resource pool'});
    expect(pool).toHaveTextContent('old-pool');
    act(() => {
        store.dispatch(
            queryApi.util.updateQueryData('getResourcePools', {database: '/local'}, () => [
                'available-pool',
            ]),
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
    localStorage.removeItem(SETTING_KEYS.QUERY_EXECUTION_SETTINGS);
});

async function applySettings() {
    fireEvent.click(screen.getByRole('button', {name: 'Apply'}));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

async function selectQueryType(name: RegExp) {
    fireEvent.click(screen.getByRole('combobox', {name: 'Query type'}));
    fireEvent.click(await screen.findByRole('option', {name}));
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
    const name = SETTING_KEYS.QUERY_EXECUTION_SETTINGS;
    const client = new MetaSettingsAPI(
        {},
        {
            singleClusterMode: true,
            proxyMeta: false,
            useRelativePath: false,
            csrfTokenGetter: () => '',
        },
    );
    const read = jest.fn(client.getSettings).mockImplementation(async (params) => {
        if (params.name.includes(name)) {
            throw new Error('Service unavailable');
        }
        return {};
    });
    const write = jest.fn(client.setSingleSetting).mockResolvedValue({status: 'SUCCESS'});
    client.getSettings = read;
    client.setSingleSetting = write;
    const store = await renderSettingsDialog(settings, [], client);
    await waitFor(() =>
        expect(
            settingsApi.endpoints.getSingleSetting.select({name})(store.getState()).isError,
        ).toBe(true),
    );
    return {name, read, write};
}

test('Apply without edits closes after a failed profile read without saving fallback settings', async () => {
    const {name, write} = await openAfterFailedProfileRead();
    await applySettings();
    expect(localStorage.getItem(name)).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expectApplyEvent([]);
});

test('a confirmed missing remote profile receives one write with the edited local settings', async () => {
    const local = {
        ...DEFAULT_QUERY_SETTINGS,
        statisticsMode: 'none',
        transactionMode: 'snapshot-read-write',
        limitRows: 17,
    } as const;
    const {name, read, write} = await openAfterFailedProfileRead(local);
    read.mockResolvedValue({});
    fireEvent.change(screen.getByRole('spinbutton', {name: 'Limit rows'}), {target: {value: '49'}});

    await applySettings();
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    const [saved] = write.mock.calls[0];
    expect(saved.name).toBe(name);
    expect(JSON.parse(saved.value)).toEqual({...local, limitRows: 49});
});

test('Apply keeps the draft on read failure and retries with only the edited fields', async () => {
    const {name, read, write} = await openAfterFailedProfileRead();
    const limit = screen.getByRole('spinbutton', {name: 'Limit rows'});
    fireEvent.change(limit, {target: {value: '49'}});
    fireEvent.click(screen.getByRole('button', {name: 'Apply'}));

    expect(await screen.findByRole('alert')).toHaveTextContent('Click Apply to try again');
    expect(limit).toHaveValue(49);
    expect(write).not.toHaveBeenCalled();
    expectApplyEvent([]);

    const saved = {
        transactionMode: 'snapshot-read-write',
        statisticsMode: 'none',
        futureField: true,
    };
    read.mockResolvedValue({[name]: JSON.stringify(saved)});
    await applySettings();
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(JSON.parse(write.mock.calls[0][0].value)).toEqual({...saved, limitRows: 49});
    expectApplyEvent(['limitRowsChanged'], {
        transactionMode: saved.transactionMode,
        statisticsMode: saved.statisticsMode,
    });
});

test.each([undefined, 49])(
    'Apply saves the cleared Scan timeout after profile recovery (limit edit: %s)',
    async (limitRows) => {
        const profile = {
            ...DEFAULT_QUERY_SETTINGS,
            queryMode: 'scan',
            timeout: 30,
            futureField: true,
        } as const;
        const {name, read, write} = await openAfterFailedProfileRead(profile);
        fireEvent.click(screen.getByRole('button', {name: 'Advanced settings'}));
        expect(screen.getByRole('spinbutton', {name: 'Timeout in seconds'})).toHaveValue(30);
        await selectQueryType(/^YQL — QueryService/);
        await selectQueryType(/^Scan Legacy$/);
        expect(screen.getByRole('spinbutton', {name: 'Timeout in seconds'})).toHaveValue(null);
        if (limitRows !== undefined) {
            fireEvent.change(screen.getByRole('spinbutton', {name: 'Limit rows'}), {
                target: {value: String(limitRows)},
            });
        }

        read.mockClear().mockResolvedValue({[name]: JSON.stringify(profile)});
        await applySettings();
        await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
        expect(read).toHaveBeenCalledWith({name: [name]});
        const [saved] = write.mock.calls[0];
        expect(saved.name).toBe(name);
        expect(JSON.parse(saved.value)).toEqual({
            ...profile,
            timeout: undefined,
            limitRows: limitRows ?? profile.limitRows,
        });
        expectApplyEvent(limitRows === undefined ? [] : ['limitRowsChanged']);
    },
);

test('Apply without edits sends no event after an automatic pool reset', async () => {
    await renderDialogWithPoolReset();
    await applySettings();

    expectApplyEvent([]);
    expect(readSettingValueFromLS(SETTING_KEYS.QUERY_EXECUTION_SETTINGS)).toMatchObject({
        resourcePool: RESOURCE_POOL_NO_OVERRIDE_VALUE,
    });
});

test('Apply tracks only the edited limit after a pool reset and saves it if analytics throws', async () => {
    await renderDialogWithPoolReset();
    jest.mocked(metrica.reachMetricaGoal).mockImplementationOnce(() => {
        throw new Error('Counter unavailable');
    });
    fireEvent.change(screen.getByRole('spinbutton', {name: 'Limit rows'}), {
        target: {value: '50000'},
    });
    await applySettings();

    expect(readSettingValueFromLS(SETTING_KEYS.QUERY_EXECUTION_SETTINGS)).toMatchObject({
        limitRows: 50000,
    });
    expectApplyEvent(['limitRowsChanged'], {limitRows: 50000, resourcePoolOverride: false});
});

test.each([
    ['query', null, 'scan', undefined, ['queryModeChanged']],
    ['scan', undefined, 'query', undefined, ['queryModeChanged']],
    ['scan', 30, 'query', undefined, ['queryModeChanged']],
    ['query', null, 'scan', 45, ['queryModeChanged', 'timeoutChanged']],
] as const)(
    'Apply after %s (timeout %s) → %s with manual seconds %s tracks %j',
    async (initialMode, timeout, nextMode, manualSeconds, expectedChanges) => {
        await renderSettingsDialog({queryMode: initialMode, timeout});
        fireEvent.click(screen.getByRole('button', {name: 'Advanced settings'}));
        await selectQueryType(nextMode === 'scan' ? /^Scan Legacy$/ : /^YQL — QueryService/);
        if (manualSeconds !== undefined) {
            fireEvent.change(screen.getByRole('spinbutton', {name: 'Timeout in seconds'}), {
                target: {value: String(manualSeconds)},
            });
        }
        await applySettings();

        expectApplyEvent(expectedChanges, {
            queryMode: nextMode,
            timeoutSeconds: manualSeconds ?? null,
        });
    },
);

test.each([
    {limitRows: undefined, expectedChanges: []},
    {limitRows: 50000, expectedChanges: ['limitRowsChanged']},
])(
    'Apply tracks $expectedChanges after restoring the saved query type and timeout',
    async ({limitRows, expectedChanges}) => {
        await renderSettingsDialog({queryMode: 'scan', timeout: 30});
        const settingsKey = SETTING_KEYS.QUERY_EXECUTION_SETTINGS;
        const initial = readSettingValueFromLS<QuerySettings>(settingsKey);

        fireEvent.click(screen.getByRole('button', {name: 'Advanced settings'}));
        await selectQueryType(/^YQL — QueryService/);
        await selectQueryType(/^Scan Legacy$/);
        fireEvent.change(screen.getByRole('spinbutton', {name: 'Timeout in seconds'}), {
            target: {value: '30'},
        });
        if (limitRows !== undefined) {
            fireEvent.change(screen.getByRole('spinbutton', {name: 'Limit rows'}), {
                target: {value: String(limitRows)},
            });
        }
        await applySettings();

        expect(readSettingValueFromLS(settingsKey)).toStrictEqual({
            ...initial,
            limitRows: limitRows ?? initial?.limitRows,
        });
        expectApplyEvent(expectedChanges, {limitRows, queryMode: 'scan', timeoutSeconds: 30});
    },
);

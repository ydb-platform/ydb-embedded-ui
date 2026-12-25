import {expect, test} from '@playwright/test';
import type {Page, Route} from '@playwright/test';

import type {YdbEmbeddedAPI} from '../../../../src/services/api';
import {
    DEFAULT_QUERY_SETTINGS,
    MAX_QUERY_TIMEOUT_SECONDS,
    QUERY_MODES,
    STATISTICS_MODES,
    TRANSACTION_MODES,
} from '../../../../src/utils/query';
import {backend, database} from '../../../utils/constants';
import {toggleEditorSetting} from '../../../utils/toggleExperiment';
import {NavigationTabs, TenantPage, VISIBILITY_TIMEOUT} from '../TenantPage';
import {longRunningQuery} from '../constants';

import {ButtonNames, QueryEditor} from './models/QueryEditor';

const querySettingsKey = 'queryExecutionSettings';

async function fulfillResourcePools(route: Route, pools: string[]) {
    await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
            version: 8,
            result: [
                {
                    rows: pools.map((name) => [name]),
                    columns: [{name: 'Name', type: 'Utf8?'}],
                },
            ],
        }),
    });
}

async function setupResourcePoolMock(page: Page, pending?: Promise<void>) {
    await page.route(`${backend}/viewer/json/query?*`, async (route: Route) => {
        const request = route.request();
        const postData = request.postData();

        if (postData && postData.includes('.sys/resource_pools')) {
            await pending;
            await fulfillResourcePools(route, ['default', 'olap']);
        } else {
            await route.fallback();
        }
    });
}

async function reopenEditorWithMetaSettings(
    page: Page,
    mockSettings: (route: Route) => Promise<void>,
) {
    const tenant = new TenantPage(page);
    await tenant.goto({database, schema: database, databasePage: 'database'});
    await page.route('**/meta/*user_settings*', mockSettings);
    await page.waitForFunction(() => Boolean(window.api));
    // Enable the real MetaSettings client before the standalone editor mounts.
    await page.evaluate(() => {
        const Api = window.api.constructor as typeof YdbEmbeddedAPI;
        window.api.metaSettings = new Api({
            singleClusterMode: true,
            useMetaSettings: true,
            webVersion: false,
            withCredentials: false,
            proxyMeta: false,
            useRelativePath: false,
            csrfTokenGetter: undefined,
            defaults: undefined,
        }).metaSettings;
    });
    await tenant.selectNavigationTab(NavigationTabs.Query);
}

async function reopenEditorWithOfflineSettings(
    page: Page,
    mockSettings = (route: Route) => route.fulfill({status: 503}),
) {
    await Promise.all([
        page.waitForResponse(
            (response) =>
                response.status() === 503 &&
                response.url().includes('/meta/get_user_settings') &&
                response.request().postDataJSON().name.includes(querySettingsKey),
        ),
        reopenEditorWithMetaSettings(page, mockSettings),
    ]);
}

async function mockQueryRuns(page: Page, editor: QueryEditor, paths: string[]) {
    const urls = paths.map((path) => backend + path);
    const matchesEndpoint = (url: URL) => urls.includes(url.origin + url.pathname);
    await page.route(matchesEndpoint, (route) => {
        const body = route.request().postData();
        if (!body || body.includes('.sys/resource_pools')) {
            return route.fallback();
        }
        return route.fulfill({json: {version: 8, result: [{rows: [], columns: []}]}});
    });

    return async (query: string) => {
        await editor.setQuery(query);
        const [request] = await Promise.all([
            page.waitForRequest(
                (req) =>
                    matchesEndpoint(new URL(req.url())) &&
                    req.method() === 'POST' &&
                    req.postDataJSON()?.query?.includes(query),
                {timeout: VISIBILITY_TIMEOUT},
            ),
            editor.clickRunButton(),
        ]);
        return request.postDataJSON();
    };
}

async function openSettingsOnViewer(page: Page, queryVersion: number) {
    await page.route('**/viewer/capabilities*', (route) =>
        route.fulfill({json: {Capabilities: {'/viewer/query': queryVersion}}}),
    );
    await Promise.all([
        page.waitForResponse((response) => response.url().includes('/viewer/capabilities')),
        page.reload(),
    ]);
    await new QueryEditor(page).clickGearButton();
}

test.describe('Test Query Settings', async () => {
    const testQuery = 'SELECT 1, 2, 3, 4, 5;';

    test.beforeEach(async ({page}) => {
        await setupResourcePoolMock(page);

        const tenantPage = new TenantPage(page);
        await tenantPage.gotoQueryEditor({
            schema: database,
            database,
        });
    });

    test('Settings dialog discards cancelled drafts and persists applied statistics', async ({
        page,
    }) => {
        const queryEditor = new QueryEditor(page);
        await queryEditor.clickGearButton();

        await expect(queryEditor.settingsDialog.isVisible()).resolves.toBe(true);
        await expect(queryEditor.settingsDialog.selectedStatsLevel).toHaveAccessibleName('Full');
        await expect(page.getByRole('radiogroup', {name: 'Statistic collection'})).toHaveAttribute(
            'aria-labelledby',
            /\S/,
        );
        const advanced = page.getByRole('button', {name: 'Advanced settings', exact: true});
        await expect(advanced).toHaveAttribute('aria-expanded', 'false');
        await queryEditor.settingsDialog.expandAdvanced();
        const tracingLabel = page.getByText('Tracing', {exact: true});
        const tracing = page.getByRole('switch', {name: 'Tracing', exact: true});
        await tracingLabel.click();
        await expect(tracing).toBeChecked();
        await tracingLabel.click();
        await expect(tracing).not.toBeChecked();
        await queryEditor.settingsDialog.changeStatsLevel('none');
        await queryEditor.settingsDialog.clickButton(ButtonNames.Cancel);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);

        await queryEditor.clickGearButton();
        await expect(advanced).toHaveAttribute('aria-expanded', 'false');
        await expect(queryEditor.settingsDialog.selectedStatsLevel).toHaveAccessibleName('Full');
        await queryEditor.settingsDialog.changeStatsLevel('none');
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
        await page.reload();
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.selectedStatsLevel).toHaveAccessibleName('None');
    });

    test('Gear shows the changed query type in its count and ActionTooltip', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        await queryEditor.clickGearButton();

        await queryEditor.settingsDialog.expandAdvanced();
        await page.getByRole('combobox', {name: 'Query type', exact: true}).click();
        await expect(page.getByRole('option')).toHaveCount(4);
        await expect(page.getByRole('option', {name: /\S/})).toHaveCount(4);
        await page.getByRole('option', {name: 'Scan Legacy', exact: true}).click();
        await expect(page.getByTestId('select-popup')).toHaveCount(0);
        await queryEditor.settingsDialog.changeTransactionMode(TRANSACTION_MODES.snapshot);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect
            .poll(() => queryEditor.gearButtonText(), {timeout: VISIBILITY_TIMEOUT})
            .toContain('(2)');

        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeTransactionMode(TRANSACTION_MODES.implicit);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect
            .poll(() => queryEditor.gearButtonText(), {timeout: VISIBILITY_TIMEOUT})
            .toContain('(1)');
        await queryEditor.hoverGearButton();

        const settingsActionTooltip = page
            .locator('.g-action-tooltip')
            .filter({hasText: 'Query execution settings have been changed'});

        await expect(settingsActionTooltip).toBeVisible();
        await expect(
            settingsActionTooltip.getByText('Query type: Scan', {exact: true}),
        ).toBeVisible();
    });

    test('Banner appears after executing script with changed settings', async ({page}) => {
        const queryEditor = new QueryEditor(page);

        // Change a setting
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);

        // Execute a script
        await queryEditor.setQuery(testQuery);
        await queryEditor.clickRunButton();

        // Check if banner appears
        await expect(queryEditor.isBannerVisible()).resolves.toBe(true);
    });

    test('Banner not appears for running query', async ({page}) => {
        const queryEditor = new QueryEditor(page);

        // Change a setting
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);

        // Execute a script
        await queryEditor.setQuery(longRunningQuery);
        await queryEditor.clickRunButton();
        await page.waitForTimeout(500);

        // Check if banner appears
        await expect(queryEditor.isBannerHidden()).resolves.toBe(true);
    });

    test('Banner does not appear when executing script with default settings', async ({page}) => {
        const queryEditor = new QueryEditor(page);

        await queryEditor.setQuery(testQuery);
        await queryEditor.clickRunButton();

        await expect(queryEditor.isBannerHidden()).resolves.toBe(true);
    });

    test('Limit rows reports both bounds and accepts an empty value', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        await queryEditor.clickGearButton();

        await queryEditor.settingsDialog.changeLimitRows(100001);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        const message = 'Too big: expected number to be <=100000';
        await expect(queryEditor.settingsDialog.limitRowsInput).toHaveAccessibleDescription(
            message,
        );
        await expect(page.getByText(message, {exact: true})).toBeVisible();

        await queryEditor.settingsDialog.changeLimitRows(-1);
        await page.getByRole('button', {name: ButtonNames.Apply, exact: true}).press('Enter');
        await expect(queryEditor.settingsDialog.limitRowsInput).toBeFocused();
        await expect(queryEditor.settingsDialog.limitRowsInput).toHaveAccessibleDescription(
            'Too small: expected number to be >0',
        );

        await queryEditor.settingsDialog.clearLimitRows();
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
    });

    test('Keeps Snapshot Read-Write until explicitly switching to Implicit', async ({page}) => {
        const {settingsDialog} = new QueryEditor(page);
        const transactionMode = page.getByRole('combobox', {name: 'Transaction mode'});
        await page.evaluate(
            (settings) => localStorage.setItem('queryExecutionSettings', JSON.stringify(settings)),
            {...DEFAULT_QUERY_SETTINGS, transactionMode: TRANSACTION_MODES.snapshotrw},
        );
        await openSettingsOnViewer(page, 10);
        await expect(transactionMode).toHaveText('Implicit');
        await settingsDialog.changeLimitRows(50000);
        await settingsDialog.clickButton(ButtonNames.Apply);
        await expect(settingsDialog.isHidden()).resolves.toBe(true);

        await openSettingsOnViewer(page, 11);
        await expect(settingsDialog.getLimitRowsValue()).resolves.toBe('50000');
        await expect(page.getByText('50 000', {exact: true})).toBeVisible();
        await expect(transactionMode).toHaveText('Snapshot Read-Write');

        await openSettingsOnViewer(page, 10);
        await settingsDialog.changeTransactionMode(TRANSACTION_MODES.implicit);
        await settingsDialog.clickButton(ButtonNames.Apply);
        await expect(settingsDialog.isHidden()).resolves.toBe(true);

        await openSettingsOnViewer(page, 11);
        await expect(transactionMode).toHaveText('Implicit');
        await transactionMode.click();
        const options = page.getByRole('listbox');
        await expect(options).toBeVisible();
        await expect(options.getByRole('option', {name: /Snapshot Read-Write/})).toHaveCount(0);
    });

    test('At 320px Apply fits and focuses an invalid field in collapsed advanced settings', async ({
        page,
    }) => {
        await page.setViewportSize({width: 320, height: 900});
        const queryEditor = new QueryEditor(page);
        await queryEditor.clickGearButton();
        const dialog = page.locator('.ydb-query-settings-dialog');
        await expect(dialog.getByRole('button', {name: 'Apply'})).toBeInViewport({ratio: 1});
        await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
        await queryEditor.settingsDialog.expandAdvanced();
        const chunkSize = page.getByRole('spinbutton', {name: 'Output chunk max size'});
        await expect(chunkSize).toHaveAttribute('placeholder', /^1\s000\s000$/);
        await chunkSize.pressSequentially('1e');
        await page.getByRole('button', {name: 'Advanced settings'}).click();
        await expect(chunkSize).toBeHidden();
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(chunkSize).toBeFocused();
        await chunkSize.fill('0');
        await page.getByRole('button', {name: 'Apply', exact: true}).press('Enter');
        await expect(chunkSize).toBeFocused();
        await expect(chunkSize).toHaveAccessibleDescription('Too small: expected number to be >0');
        await chunkSize.fill('1024');
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
    });

    test('Timeout persists and Scan sends it in milliseconds until cleared', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        const run = await mockQueryRuns(page, queryEditor, ['/viewer/json/query']);
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.isTimeoutInputVisible()).resolves.toBe(false);
        await queryEditor.settingsDialog.clickTimeoutSwitch();
        await queryEditor.settingsDialog.changeTimeout(MAX_QUERY_TIMEOUT_SECONDS + 1);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.timeoutInput).toHaveAccessibleDescription(
            `Too big: expected number to be <=${MAX_QUERY_TIMEOUT_SECONDS}`,
        );
        await queryEditor.settingsDialog.changeTimeout(MAX_QUERY_TIMEOUT_SECONDS);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);

        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.getTimeoutValue()).resolves.toBe(
            MAX_QUERY_TIMEOUT_SECONDS.toString(),
        );
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);
        await expect(queryEditor.settingsDialog.isTimeoutSwitchChecked()).resolves.toBe(true);
        await expect(queryEditor.settingsDialog.isTimeoutSwitchDisabled()).resolves.toBe(true);
        await expect(queryEditor.settingsDialog.getTimeoutHintText()).resolves.toContain(
            'Not available to turn off in this query type',
        );
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        expect(await run('SELECT 1;')).toHaveProperty('timeout', MAX_QUERY_TIMEOUT_SECONDS * 1000);

        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.clearTimeout();
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        expect(await run('SELECT 2;')).not.toHaveProperty('timeout');
    });

    test('Timeout stays editable when switching query types without streaming', async ({page}) => {
        const queryEditor = new QueryEditor(page);

        // Turn off Query Streaming
        await toggleEditorSetting(page, 'off', 'Query Streaming');

        // Open settings dialog
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.isVisible()).resolves.toBe(true);

        // Verify there's a label instead of a switch
        await expect(queryEditor.settingsDialog.isTimeoutLabelVisible()).resolves.toBe(true);

        // Verify timeout input is visible by default
        await expect(queryEditor.settingsDialog.isTimeoutInputVisible()).resolves.toBe(true);

        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);
        await queryEditor.settingsDialog.changeTimeout(30);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.query);
        await expect(queryEditor.settingsDialog.timeoutInput).toHaveValue('30');
        await queryEditor.settingsDialog.changeTimeout(45);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);

        // Restore Query Streaming
        await toggleEditorSetting(page, 'on', 'Query Streaming');
    });

    const localSettings = {...DEFAULT_QUERY_SETTINGS, queryMode: QUERY_MODES.scan, timeout: 30};
    const savedSettings = {
        ...localSettings,
        transactionMode: TRANSACTION_MODES.snapshotrw,
        statisticsMode: STATISTICS_MODES.none,
        futureField: true,
    };
    for (const {profile, batchValue, expected} of [
        {profile: 'saved', batchValue: JSON.stringify(savedSettings), expected: savedSettings},
        {profile: 'missing', batchValue: undefined, expected: localSettings},
        {profile: 'corrupt', batchValue: '[1,2]', expected: localSettings},
        {profile: 'unknown content type', batchValue: null, expected: savedSettings},
    ]) {
        test(`Apply retries after a failed settings read (${profile} profile)`, async ({page}) => {
            const {timeout, ...expectedProfile} = expected;
            await page.setViewportSize({width: 390, height: 730});
            await page.evaluate(
                ({name, value}) => localStorage.setItem(name, JSON.stringify(value)),
                {name: querySettingsKey, value: localSettings},
            );

            let available = false;
            const writes: unknown[] = [];
            await reopenEditorWithOfflineSettings(page, async (route) => {
                const request = route.request();
                const url = new URL(request.url());
                if (url.pathname.endsWith('/meta/get_user_settings') && available) {
                    await route.fulfill({
                        json: {[querySettingsKey]: batchValue},
                    });
                } else if (
                    available &&
                    request.method() === 'GET' &&
                    url.searchParams.get('name') === querySettingsKey
                ) {
                    await route.fulfill({
                        contentType: 'text/plain',
                        body: JSON.stringify(expected),
                    });
                } else if (
                    request.method() === 'POST' &&
                    url.searchParams.get('name') === querySettingsKey
                ) {
                    writes.push(JSON.parse(request.postDataJSON()));
                    await route.fulfill({json: {status: 'SUCCESS'}});
                } else {
                    await route.fulfill({status: 503});
                }
            });

            const queryEditor = new QueryEditor(page);
            const {settingsDialog} = queryEditor;
            await queryEditor.clickGearButton();
            await expect(settingsDialog.getTimeoutValue()).resolves.toBe(String(timeout));
            await settingsDialog.clickButton(ButtonNames.Apply);
            await expect(settingsDialog.isHidden()).resolves.toBe(true);

            await queryEditor.clickGearButton();
            await settingsDialog.changeQueryMode(QUERY_MODES.query);
            await settingsDialog.changeQueryMode(QUERY_MODES.scan);
            await settingsDialog.clickButton(ButtonNames.Apply);
            const alert = page.getByRole('alert').filter({hasText: 'Click Apply to try again'});
            await expect(alert).toBeFocused();
            await expect(alert).toBeInViewport({ratio: 1});
            await expect(settingsDialog.timeoutInput).toHaveValue('');
            expect(writes).toEqual([]);

            available = true;
            await settingsDialog.clickButton(ButtonNames.Apply);
            await expect(settingsDialog.isHidden()).resolves.toBe(true);
            await expect.poll(() => writes).toEqual([expectedProfile]);
        });
    }

    test('A delayed profile fills untouched fields and preserves draft edits', async ({page}) => {
        const reply = Promise.withResolvers<void>();
        const editor = new QueryEditor(page);
        const saved = {
            ...DEFAULT_QUERY_SETTINGS,
            statisticsMode: STATISTICS_MODES.none,
            timeout: 61,
            futureField: true,
        };
        const writes: unknown[] = [];
        await reopenEditorWithMetaSettings(page, async (route) => {
            const request = route.request();
            const url = new URL(request.url());
            if (
                url.pathname.endsWith('/meta/get_user_settings') &&
                request.postDataJSON().name.includes(querySettingsKey)
            ) {
                // Let the layout bootstrap finish; hold the editor's own profile read.
                if (request.postDataJSON().name.includes('drawer-width')) {
                    await route.fulfill({status: 503});
                    return;
                }
                await reply.promise;
                await route.fulfill({json: {[querySettingsKey]: JSON.stringify(saved)}});
            } else if (
                request.method() === 'POST' &&
                url.searchParams.get('name') === querySettingsKey
            ) {
                writes.push(JSON.parse(request.postDataJSON()));
                await route.fulfill({json: {status: 'SUCCESS'}});
            } else {
                await route.fulfill({json: {}});
            }
        });
        const {settingsDialog} = editor;
        try {
            await editor.clickGearButton();
            await expect(settingsDialog.selectedStatsLevel).toHaveAccessibleName('Full');
            await settingsDialog.changeLimitRows(49);
            await settingsDialog.changeQueryMode(QUERY_MODES.scan);
        } finally {
            reply.resolve();
        }
        await expect(settingsDialog.selectedStatsLevel).toHaveAccessibleName('None');
        await expect(settingsDialog.limitRowsInput).toHaveValue('49');
        await expect(settingsDialog.timeoutInput).toHaveValue('61');
        await settingsDialog.clickButton(ButtonNames.Apply);
        await expect
            .poll(() => writes)
            .toEqual([{...saved, queryMode: QUERY_MODES.scan, limitRows: 49}]);
    });

    test('Resource pool selection persists and controls the outgoing query', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        const run = await mockQueryRuns(page, queryEditor, ['/viewer/json/query', '/viewer/query']);
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeResourcePool('olap');
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);

        const pools = Promise.withResolvers<void>();
        await setupResourcePoolMock(page, pools.promise);
        const poolRequest = page.waitForRequest((request) =>
            Boolean(request.postData()?.includes('.sys/resource_pools')),
        );
        try {
            await Promise.all([poolRequest, reopenEditorWithOfflineSettings(page)]);
            expect(await run('SELECT 1;')).toHaveProperty('resource_pool', 'olap');
        } finally {
            pools.resolve();
        }
        await queryEditor.clickGearButton();
        await expect
            .poll(() => queryEditor.settingsDialog.getResourcePoolOptions())
            .toEqual(expect.arrayContaining(['No pool override', 'default', 'olap']));
        await queryEditor.settingsDialog.clickButton(ButtonNames.Cancel);
        expect(await run('SELECT 1;')).toHaveProperty('resource_pool', 'olap');

        await page.reload();
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.getResourcePoolValue()).resolves.toBe('olap');
        await queryEditor.settingsDialog.changeResourcePool('No pool override');
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        expect(await run('SELECT 2;')).not.toHaveProperty('resource_pool');
    });
});

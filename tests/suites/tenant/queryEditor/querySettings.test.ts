import {expect, test} from '@playwright/test';
import type {Page, Route} from '@playwright/test';

import type {YdbEmbeddedAPI} from '../../../../src/services/api';
import {
    DEFAULT_QUERY_SETTINGS,
    MAX_QUERY_TIMEOUT_SECONDS,
    QUERY_MODES,
    TRANSACTION_MODES,
} from '../../../../src/utils/query';
import {backend, database} from '../../../utils/constants';
import {toggleEditorSetting} from '../../../utils/toggleExperiment';
import {NavigationTabs, TenantPage, VISIBILITY_TIMEOUT} from '../TenantPage';
import {longRunningQuery} from '../constants';

import {ButtonNames, QueryEditor} from './models/QueryEditor';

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

async function reopenEditorWithOfflineSettings(page: Page) {
    const tenant = new TenantPage(page);
    await tenant.goto({database, schema: database, databasePage: 'database'});
    await page.route('**/meta/*user_settings*', (route) => route.fulfill({status: 503}));
    await page.waitForFunction(() => Boolean(window.api));
    const failedRead = page.waitForResponse(
        (response) =>
            response.status() === 503 &&
            response.url().includes('/meta/get_user_settings') &&
            response.request().postDataJSON().name.includes('queryExecutionSettings'),
    );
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
    await Promise.all([failedRead, tenant.selectNavigationTab(NavigationTabs.Query)]);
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

async function openSavedSnapshot(page: Page) {
    await page.evaluate(
        (settings) => localStorage.setItem('queryExecutionSettings', JSON.stringify(settings)),
        {...DEFAULT_QUERY_SETTINGS, transactionMode: TRANSACTION_MODES.snapshotrw},
    );
    await openSettingsOnViewer(page, 10);
    const transactionMode = page.getByRole('combobox', {name: 'Transaction mode'});
    await expect(transactionMode).toHaveText('Implicit');
    return transactionMode;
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
        const options = page.getByRole('option');
        await expect(options).toHaveCount(4);
        for (const option of await options.all()) {
            await expect(option).toHaveAccessibleName(/\S/);
        }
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

    test('Changing only Limit rows preserves Snapshot Read-Write', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        const validValue = 50000;
        const transactionMode = await openSavedSnapshot(page);

        await queryEditor.settingsDialog.changeLimitRows(validValue);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);

        await openSettingsOnViewer(page, 11);
        await expect(queryEditor.settingsDialog.getLimitRowsValue()).resolves.toBe(
            validValue.toString(),
        );
        await expect(page.getByText('50 000', {exact: true})).toBeVisible();
        await expect(transactionMode).toHaveText('Snapshot Read-Write');

        await queryEditor.settingsDialog.changeTransactionMode(TRANSACTION_MODES.serializable);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
        await queryEditor.clickGearButton();
        await expect(transactionMode).toHaveText('Serializable');
        await transactionMode.click();
        const options = page.getByRole('listbox');
        await expect(options).toBeVisible();
        await expect(options.getByRole('option', {name: /Snapshot Read-Write/})).toHaveCount(0);
    });

    test('Choosing Implicit on an older Viewer replaces Snapshot Read-Write', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        const transactionMode = await openSavedSnapshot(page);
        await queryEditor.settingsDialog.changeTransactionMode(TRANSACTION_MODES.implicit);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
        const stored = await page.evaluate(() =>
            JSON.parse(localStorage.getItem('queryExecutionSettings') ?? 'null'),
        );
        expect(stored).toMatchObject({transactionMode: TRANSACTION_MODES.implicit});

        await openSettingsOnViewer(page, 11);
        await expect(transactionMode).toHaveText('Implicit');
    });

    test('Timeout switch is checked, disabled, and has hint when non-query mode is selected', async ({
        page,
    }) => {
        const queryEditor = new QueryEditor(page);

        // Open settings dialog
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.isVisible()).resolves.toBe(true);

        // Initially timeout switch should be enabled and unchecked
        await expect(queryEditor.settingsDialog.isTimeoutSwitchDisabled()).resolves.toBe(false);
        await expect(queryEditor.settingsDialog.isTimeoutSwitchChecked()).resolves.toBe(false);

        // Change to a non-query mode
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);

        // Verify timeout switch is checked and disabled
        await expect(queryEditor.settingsDialog.isTimeoutSwitchChecked()).resolves.toBe(true);
        await expect(queryEditor.settingsDialog.isTimeoutSwitchDisabled()).resolves.toBe(true);

        // Verify hint is visible and has correct text
        await expect(queryEditor.settingsDialog.isTimeoutHintVisible()).resolves.toBe(true);

        // Verify the hint text content
        const hintText = await queryEditor.settingsDialog.getTimeoutHintText();
        expect(hintText).toBeTruthy(); // Should have some text content

        // Hover some other input to remove the hint
        await queryEditor.settingsDialog.hoverStatisticsSelect();
        await page.waitForTimeout(500);

        // Close dialog
        await queryEditor.settingsDialog.clickButton(ButtonNames.Cancel);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
    });

    test('Timeout validates manual seconds and persists the maximum on Apply', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.expandAdvanced();
        await expect(queryEditor.settingsDialog.timeoutInput).toBeHidden();
        await queryEditor.settingsDialog.clickTimeoutSwitch();
        await expect(queryEditor.settingsDialog.timeoutInput).toBeVisible();
        await expect(queryEditor.settingsDialog.isTimeoutSwitchChecked()).resolves.toBe(true);

        await queryEditor.settingsDialog.changeTimeout(MAX_QUERY_TIMEOUT_SECONDS + 1);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        const message = `Too big: expected number to be <=${MAX_QUERY_TIMEOUT_SECONDS}`;
        await expect(queryEditor.settingsDialog.timeoutInput).toHaveAccessibleDescription(message);
        await expect(page.getByText(message, {exact: true})).toBeVisible();

        await queryEditor.settingsDialog.changeTimeout(-10);
        await page.getByRole('button', {name: ButtonNames.Apply, exact: true}).press('Enter');
        await expect(queryEditor.settingsDialog.timeoutInput).toBeFocused();
        await expect(queryEditor.settingsDialog.timeoutInput).toHaveAccessibleDescription(
            'Too small: expected number to be >0',
        );

        await queryEditor.settingsDialog.changeTimeout(MAX_QUERY_TIMEOUT_SECONDS);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);
        await queryEditor.clickGearButton();
        await expect(queryEditor.settingsDialog.getTimeoutValue()).resolves.toBe(
            MAX_QUERY_TIMEOUT_SECONDS.toString(),
        );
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

    test('Scan sends timeout in milliseconds and omits it when cleared', async ({page}) => {
        const queryEditor = new QueryEditor(page);
        const run = await mockQueryRuns(page, queryEditor, ['/viewer/json/query']);
        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.changeQueryMode(QUERY_MODES.scan);
        await queryEditor.settingsDialog.changeTimeout(120);
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        expect(await run('SELECT 1;')).toHaveProperty('timeout', 120000);

        await queryEditor.clickGearButton();
        await queryEditor.settingsDialog.clearTimeout();
        await queryEditor.settingsDialog.clickButton(ButtonNames.Apply);
        expect(await run('SELECT 2;')).not.toHaveProperty('timeout');
    });

    test('When Query Streaming is off, timeout has label and input is visible by default', async ({
        page,
    }) => {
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

        // Close dialog
        await queryEditor.settingsDialog.clickButton(ButtonNames.Cancel);
        await expect(queryEditor.settingsDialog.isHidden()).resolves.toBe(true);

        // Restore Query Streaming
        await toggleEditorSetting(page, 'on', 'Query Streaming');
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

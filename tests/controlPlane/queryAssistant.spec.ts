import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import type {QueryAssistantActionProps} from '../../src/lib';
import {QueryEditor, ResultTabNames} from '../suites/tenant/queryEditor/models/QueryEditor';
import {setupMockStreamingFetch} from '../utils/mockStreamingFetch';

const queryPage = '/database?database=/db&clusterName=scope-a&databasePage=query';
const description = 'An error occurred, please see the Result tab for details';
const actionName = 'Analyze the problem';

async function mockApi(page: Page, failure: 'issues' | 'http' | 'stream' = 'issues') {
    await page.route('**/*', async (route) => {
        const {pathname} = new URL(route.request().url());
        if (!/\/(?:meta|viewer|scheme|capabilities)(?:\/|$)/.test(pathname)) {
            await route.continue();
            return;
        }
        if (pathname.endsWith('/viewer/json/query')) {
            if (route.request().postDataJSON()?.internal_call) {
                await route.fulfill({json: {result: []}});
            } else if (failure === 'http') {
                await route.fulfill({
                    status: 503,
                    headers: {'x-request-id': 'query-503'},
                    json: {message: 'Upstream unavailable'},
                });
            } else {
                await route.fulfill({
                    status: 400,
                    json: {
                        error: {severity: 1, message: 'Cannot find table'},
                        issues: [{message: 'Table /db/orders does not exist', severity: 1}],
                    },
                });
            }
            return;
        }
        let body: unknown = {};
        if (pathname.endsWith('/meta/databases') || pathname.endsWith('/meta/cp_databases')) {
            body = {
                databases: [
                    {Id: 'cp-id', Name: '/db', Type: 'Dedicated', NodeIds: [1], Overall: 'Green'},
                ],
            };
        } else if (pathname.endsWith('/whoami')) {
            body = {UserSID: 'test', IsViewerAllowed: true, IsMonitoringAllowed: true};
        } else if (pathname.endsWith('/capabilities')) {
            body = {
                Capabilities: failure === 'stream' ? {'/viewer/query': 8} : {},
                Settings: {Security: {UseLoginProvider: true}},
            };
        } else if (pathname.endsWith('/meta/db_clusters')) {
            body = {clusters: [{name: 'scope-a', settings: {use_meta_proxy: true}}]};
        } else if (pathname.includes('/describe')) {
            body = {PathDescription: {Self: {PathType: 'Dir', Name: 'db'}}};
        }
        await route.fulfill({json: body});
    });
}

async function runFailedQuery(page: Page) {
    const queryEditor = new QueryEditor(page);
    await queryEditor.setQuery('SELECT * FROM orders;');
    await queryEditor.clickRunButton();
    await expect(queryEditor.waitForStatus('Failed')).resolves.toBe(true);
    return queryEditor;
}

test.describe('Query assistant action', () => {
    test('opens analysis above YDB issues and keeps the placeholder action on Query Plan', async ({
        page,
    }) => {
        await mockApi(page);
        let analyzed: QueryAssistantActionProps | undefined;
        await page.exposeFunction('onAnalyzeQuery', (props: QueryAssistantActionProps) => {
            analyzed = props;
        });
        await page.goto(`${queryPage}&queryAssistantFixture`);

        const editor = await runFailedQuery(page);
        const resultArea = editor.getResultAreaLocator();
        await expect(resultArea.getByText('Cannot find table', {exact: true})).toBeVisible();
        const banner = resultArea.getByTestId('query-issues-banner');
        const button = banner.getByRole('button', {name: actionName});
        await expect(banner.getByText('An error occurred', {exact: true})).toBeVisible();
        await button.focus();
        await page.keyboard.press('Enter');
        await expect
            .poll(() => analyzed)
            .toMatchObject({
                placement: 'result-issues',
                database: '/db',
                queryText: 'PRAGMA OrderedColumns;\n\nSELECT * FROM orders;',
                error: {data: {issues: [{message: 'Table /db/orders does not exist'}]}},
            });
        await page.keyboard.press('Tab');
        await expect(resultArea.getByRole('button', {name: 'Show details'})).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(resultArea.getByText('Table /db/orders does not exist')).toBeVisible();

        await editor.paneWrapper.selectTab(ResultTabNames.QueryPlan);
        await expect(banner).toHaveCount(0);
        await expect(resultArea.getByText(description)).toBeVisible();
        await resultArea.getByRole('button', {name: actionName}).click();
        await expect.poll(() => analyzed?.placement).toBe('placeholder');
    });

    test('analyzes the SQL sent to Explain even after the editor changes', async ({page}) => {
        await mockApi(page);
        let analyzed: QueryAssistantActionProps | undefined;
        await page.exposeFunction('onAnalyzeQuery', (props: QueryAssistantActionProps) => {
            analyzed = props;
        });
        await page.goto(`${queryPage}&queryAssistantFixture`);

        const editor = new QueryEditor(page);
        await editor.setQuery('SELECT * FROM orders;');
        await editor.clickExplainButton();
        const area = editor.getResultAreaLocator();
        await expect(area.getByText('Cannot find table', {exact: true})).toBeVisible();
        await editor.setQuery('SELECT 1;');
        const banner = area.getByTestId('query-issues-banner');
        await banner.getByRole('button', {name: actionName}).click();
        await expect
            .poll(() => analyzed)
            .toMatchObject({
                placement: 'result-issues',
                queryText: 'PRAGMA OrderedColumns;\n\nSELECT * FROM orders;',
                error: {data: {issues: [{message: 'Table /db/orders does not exist'}]}},
            });
    });

    test('offers analysis inside the existing HTTP error with its request details', async ({
        page,
    }) => {
        await mockApi(page, 'http');
        await page.goto(`${queryPage}&queryAssistantFixture`);
        const editor = await runFailedQuery(page);
        const resultArea = editor.getResultAreaLocator();
        const alert = resultArea.locator('.ydb-response-error');
        await expect(alert).toContainText('503');
        await expect(alert.getByText('query-503')).toBeVisible();
        await expect(alert.getByRole('button', {name: actionName})).toBeVisible();
        await expect(resultArea.getByTestId('query-issues-banner')).toHaveCount(0);
    });

    test('keeps already received rows visible under a streaming failure', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 640});
        await mockApi(page, 'stream');
        await page.goto(`${queryPage}&queryAssistantFixture`);
        await setupMockStreamingFetch(page, {errorAfterChunks: 2});
        const editor = await runFailedQuery(page);
        await expect(editor.resultTable.getCellValue(2, 2)).resolves.toBe('2');
        const area = editor.getResultAreaLocator();
        await expect(area.getByTestId('query-issues-banner')).toBeVisible();
        await area.getByRole('button', {name: 'Show details'}).click();
        // A row hidden behind the sticky table header still passes toBeVisible().
        await area.getByText('2', {exact: true}).last().click({trial: true});
    });

    for (const [mode, suffix] of [
        ['unregistered', ''],
        ['unavailable', '&queryAssistantFixture=unavailable'],
    ]) {
        test(`keeps Result and Query Plan usable without an action when ${mode}`, async ({
            page,
        }) => {
            await mockApi(page);
            await page.goto(queryPage + suffix);
            const editor = await runFailedQuery(page);
            const resultArea = editor.getResultAreaLocator();
            await expect(resultArea.getByText('Cannot find table', {exact: true})).toBeVisible();
            await expect(resultArea.getByRole('button', {name: 'Show details'})).toBeVisible();
            await expect(resultArea.getByText('An error occurred', {exact: true})).toHaveCount(0);
            const action = resultArea.getByRole('button', {name: actionName});
            await expect(action).toHaveCount(0);
            await editor.paneWrapper.selectTab(ResultTabNames.QueryPlan);
            await expect(resultArea.getByText('Query Failed', {exact: true})).toBeVisible();
            await expect(action).toHaveCount(0);
        });
    }
});

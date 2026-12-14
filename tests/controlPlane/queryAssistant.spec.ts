import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import type {QueryAssistantActionProps} from '../../src/lib';
import {QueryEditor, ResultTabNames} from '../suites/tenant/queryEditor/models/QueryEditor';
import {setupMockStreamingFetch} from '../utils/mockStreamingFetch';

const queryPage = '/database?database=/db&clusterName=scope-a&databasePage=query';
const description = 'An error occurred, please see the Result tab for details';
const actionName = 'Analise the problem';
const requestId = 'test-req-id-e2e-query-503';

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
                    headers: {'x-request-id': requestId},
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

    test('offers analysis inside the existing HTTP error with its request details', async ({
        page,
    }) => {
        await mockApi(page, 'http');
        await page.goto(`${queryPage}&queryAssistantFixture`);
        const editor = await runFailedQuery(page);
        const resultArea = editor.getResultAreaLocator();
        const alert = resultArea.locator('.ydb-response-error');
        await expect(alert).toContainText('503');
        await expect(alert.getByText(requestId)).toBeVisible();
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

    test('keeps the error reachable when the assistant opens beside a short Result pane', async ({
        page,
    }) => {
        await page.setViewportSize({width: 1280, height: 800});
        await mockApi(page);
        await page.goto(`${queryPage}&queryAssistantFixture`);
        const editor = await runFailedQuery(page);
        const area = editor.getResultAreaLocator();
        const pane = editor.paneWrapper.paneWrapper.last();
        const gutter = page.locator('.query-editor .gutter-vertical');
        const {x, y} = await gutter.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
        });
        const delta = (await pane.evaluate((el) => el.clientHeight)) - 120;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + delta, {steps: 5});
        await page.mouse.up();
        await expect.poll(() => pane.evaluate((el) => el.clientHeight)).toBe(120);

        await page.evaluate(() => {
            window.onAnalyzeQuery = () => {
                document.documentElement.style.setProperty('--ydb-query-right-inset', '600px');
            };
        });
        await area.getByRole('button', {name: actionName}).click();
        await expect.poll(() => area.evaluate((el) => el.getBoundingClientRect().right)).toBe(680);
        await expect(area).toBeVisible();
        await area.getByRole('button', {name: 'Show details'}).click();
        const reason = area.getByText('Table /db/orders does not exist');
        await reason.scrollIntoViewIfNeeded();
        await expect(reason).toBeInViewport({ratio: 1});
        await page.getByRole('button', {name: 'Fullscreen', exact: true}).click({trial: true});
    });

    test('keeps diagnostics to the left of the host assistant panel', async ({page}) => {
        const width = 1280;
        const inset = 600;
        await page.setViewportSize({width, height: 800});
        await mockApi(page, 'http');
        await page.goto(`${queryPage}&queryAssistantFixture`);
        const editor = await runFailedQuery(page);
        const area = editor.getResultAreaLocator();
        const id = area.getByText(requestId);
        await expect(id).toBeVisible();
        await page.evaluate((value) => {
            document.documentElement.style.setProperty('--ydb-query-right-inset', `${value}px`);
        }, inset);
        await expect(id).toBeInViewport({ratio: 1});
        expect(await id.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(
            width - inset,
        );
        await editor.paneWrapper.selectTab(ResultTabNames.QueryPlan);
        const message = area.getByText(description);
        await expect(message).toBeInViewport({ratio: 1});
        expect(
            await message.evaluate((el) => el.getBoundingClientRect().right),
        ).toBeLessThanOrEqual(width - inset);
        await page.getByRole('button', {name: 'Fullscreen', exact: true}).click();
        const fullscreen = page.locator('.ydb-fullscreen_fullscreen');
        await expect(fullscreen.getByText(description)).toBeInViewport({ratio: 1});
        const rightEdge = () => fullscreen.evaluate((el) => el.getBoundingClientRect().right);
        await expect.poll(rightEdge).toBeLessThanOrEqual(width - inset);
        await page.evaluate(() => {
            document.documentElement.style.removeProperty('--ydb-query-right-inset');
        });
        await expect.poll(rightEdge).toBe(width);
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

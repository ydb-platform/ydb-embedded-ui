import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import {QueryEditor, ResultTabNames} from '../suites/tenant/queryEditor/models/QueryEditor';

const queryPage = '/database?database=/db&clusterName=scope-a&databasePage=query';
const description = 'An error occurred, please see the Result tab for details';

async function mockApi(page: Page) {
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const {pathname} = url;
        if (!/\/(?:meta|viewer|scheme|capabilities)(?:\/|$)/.test(pathname)) {
            await route.continue();
            return;
        }
        if (pathname.endsWith('/viewer/json/query')) {
            await route.fulfill({
                status: 400,
                contentType: 'application/json',
                body: JSON.stringify({
                    error: {severity: 1, message: 'Mock failure'},
                    issues: [],
                }),
            });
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
            body = {Capabilities: {}, Settings: {Security: {UseLoginProvider: true}}};
        } else if (pathname.endsWith('/meta/db_clusters')) {
            body = {clusters: [{name: 'scope-a', settings: {use_meta_proxy: true}}]};
        } else if (pathname.includes('/describe')) {
            body = {PathDescription: {Self: {PathType: 'Dir', Name: 'db'}}};
        }
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(body),
        });
    });
}

async function runFailedQuery(page: Page) {
    const queryEditor = new QueryEditor(page);
    await queryEditor.setQuery('SELECT 1');
    await queryEditor.clickRunButton();
    await expect(queryEditor.waitForStatus('Failed')).resolves.toBe(true);
    await queryEditor.paneWrapper.selectTab(ResultTabNames.QueryPlan);
    return queryEditor.getResultAreaLocator();
}

test.describe('Query assistant action', () => {
    test("shows the host's action with the failed query under the Query Failed description", async ({
        page,
    }) => {
        await mockApi(page);
        await page.goto(`${queryPage}&queryAssistantFixture`);

        const resultArea = await runFailedQuery(page);

        await expect(resultArea.getByText(description)).toBeVisible();
        await expect(resultArea.getByTestId('query-assistant-action')).toHaveText(
            /Analyze: PRAGMA OrderedColumns;\s+SELECT 1 — Mock failure/,
        );
        expect(
            await resultArea.evaluate((root, expected) => {
                const nodes = Array.from(root.querySelectorAll<HTMLElement>('*'));
                const text = nodes.find((node) => node.textContent === expected);
                const action = root.querySelector<HTMLElement>(
                    '[data-qa="query-assistant-action"]',
                );
                return Boolean(text && action && nodes.indexOf(text) < nodes.indexOf(action));
            }, description),
        ).toBe(true);
    });

    test('keeps the Query Failed view without an action when the host registers nothing', async ({
        page,
    }) => {
        await mockApi(page);
        await page.goto(queryPage);

        const resultArea = await runFailedQuery(page);

        await expect(resultArea.getByText('Query Failed', {exact: true})).toBeVisible();
        await expect(resultArea.getByTestId('query-assistant-action')).toHaveCount(0);
    });
});

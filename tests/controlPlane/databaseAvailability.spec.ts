import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

type MockState = {
    /** The composite response contains runtime data */
    healthy?: boolean;
    whoamiStatus?: number;
    compositeStatus?: number;
    compositeMessage?: string;
    /** The composite response describes another database */
    unrelated?: boolean;
    /** The record has no path, only the control plane display name */
    displayNameOnly?: boolean;
    /** Hold composite and cluster settings responses until the flag is reset */
    holdCluster?: boolean;
    /** Hold the capabilities response of the database runtime until the flag is reset */
    holdCapabilities?: boolean;
    useMetaProxy?: boolean;
    calls: string[];
};

function getCompositeResponse(url: URL, state: MockState) {
    if (state.compositeMessage) {
        return {status: state.compositeStatus || 200, body: {message: state.compositeMessage}};
    }
    const database = url.searchParams.get('database') || '/db';
    const clusterName = url.searchParams.get('cluster_name') || '';
    return {
        status: state.compositeStatus || 200,
        body: {
            databases: [
                {
                    Id: state.unrelated ? 'unrelated' : 'cp-id',
                    ...(state.displayNameOnly ? {} : {Name: state.unrelated ? '/other' : database}),
                    Type: 'Dedicated',
                    ...(state.healthy ? {NodeIds: [1], Overall: 'Green'} : {}),
                    ControlPlane: {
                        id: 'cp-id',
                        name: `${clusterName}-display`,
                        folder_id: 'folder',
                        endpoint: 'grpcs://example.invalid:2135',
                        status: 'RUNNING',
                    },
                },
            ],
            ...(state.healthy ? {} : {errors: {viewer: 'Failed to resolve database nodes'}}),
        },
    };
}

function getMockResponse(url: URL, state: MockState): {status: number; body: unknown} {
    const {pathname} = url;
    if (pathname.endsWith('/meta/databases') || pathname.endsWith('/meta/cp_databases')) {
        return getCompositeResponse(url, state);
    }
    if (pathname.endsWith('/tenantinfo')) {
        const database = url.searchParams.get('database');
        return {status: 200, body: {TenantInfo: [{Name: database, Type: 'Dedicated'}]}};
    }
    if (pathname.endsWith('/whoami')) {
        const status = state.whoamiStatus || (state.healthy ? 200 : 400);
        return {
            status,
            body:
                status === 200
                    ? {UserSID: 'test', IsViewerAllowed: true, IsMonitoringAllowed: true}
                    : {message: 'Failed to resolve database nodes'},
        };
    }
    if (pathname.endsWith('/capabilities')) {
        const runtimeStatus = state.healthy ? 200 : 400;
        return {
            status: pathname.includes('/viewer/') ? runtimeStatus : 200,
            body: {Capabilities: {}, Settings: {Security: {UseLoginProvider: true}}},
        };
    }
    if (pathname.endsWith('/meta/db_clusters')) {
        return {
            status: 200,
            body: {
                clusters: [
                    {
                        name: url.searchParams.get('name'),
                        settings: {use_meta_proxy: state.useMetaProxy ?? true},
                    },
                ],
            },
        };
    }
    if (pathname.endsWith('/nodelist')) {
        return {status: 200, body: []};
    }
    if (pathname.includes('/describe')) {
        if (url.searchParams.get('path') === '/db/t') {
            return {
                status: 200,
                body: {PathDescription: {Self: {PathType: 'EPathTypeTable', Name: 't'}}},
            };
        }
        return {status: 200, body: {PathDescription: {Self: {PathType: 'Dir', Name: 'db'}}}};
    }
    return {status: 200, body: {}};
}

async function mockApi(page: Page, state: MockState) {
    await page.addInitScript(() => {
        localStorage.setItem('saved_tenant_initial_tab', JSON.stringify('query'));
    });
    await page.context().route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (!/\/(?:meta|viewer|scheme|capabilities)(?:\/|$)/.test(url.pathname)) {
            await route.continue();
            return;
        }
        state.calls.push(url.pathname + url.search);

        const isRuntimeCapabilities =
            url.pathname.includes('/viewer/') && url.pathname.endsWith('/capabilities');
        const isHeld = () =>
            Boolean(
                (state.holdCluster && url.pathname.endsWith('/meta/db_clusters')) ||
                    (state.holdCapabilities && isRuntimeCapabilities),
            );
        while (isHeld()) {
            await new Promise((resolve) => setTimeout(resolve, 10));
        }

        const {status, body} = getMockResponse(url, state);
        await route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
    });
}

/** The database overview built from control plane data */
function cpInfo(page: Page) {
    return page.getByTestId('control-plane-info');
}

function runtimeLabel(page: Page) {
    return page.getByTestId('runtime-unavailable-label');
}

async function retry(page: Page) {
    const button = page.getByRole('button', {name: 'Retry runtime connection'});
    // The button is on the error page, or in the popover of the header label
    if (!(await button.isVisible())) {
        await runtimeLabel(page).click();
    }
    await button.click();
}

function countCalls(state: MockState, pattern: RegExp) {
    return state.calls.filter((path) => pattern.test(path)).length;
}

const RUNTIME_REQUESTS = /nodes|nodelist|describe|healthcheck|selfcheck|query/;
const EXTENSIONS_URL = '/database?clusterName=scope-a&databaseExtensions';

test('legacy name is resolved even when the host defers rendering the page', async ({page}) => {
    await mockApi(page, {calls: [], healthy: true});
    const whoami = page.waitForRequest(/\/viewer\/json\/whoami\b/);
    await page.goto('/tenant?name=/db&clusterName=scope-a&databasePage=database&deferContent');
    const showPage = page.getByRole('button', {name: 'Show page'});
    await expect(showPage).toBeVisible();
    expect(new URL((await whoami).url()).searchParams.get('database')).toBe('/db');
    await showPage.click();
    await expect(page.getByTestId('database-header')).toBeVisible({timeout: 20000});
});

for (const [params, expectedPage] of [
    ['', 'query'],
    ['&tenantPage=diagnostics&diagnosticsTab=monitoring', 'database'],
]) {
    test(`host sidebar keeps its state after redirect to ${expectedPage}`, async ({page}) => {
        await mockApi(page, {calls: [], healthy: true});
        await page.goto(EXTENSIONS_URL + '&database=/db&databasePage=database&deferContent');
        const showPage = page.getByRole('button', {name: 'Show page'});
        await showPage.click();
        const badge = page.getByTestId('host-database');
        await expect(badge).toHaveText('/db', {timeout: 20000});

        await page.evaluate(
            (url) => window.controlPlaneTest.navigate(url),
            '/database?clusterName=scope-a&database=/other' + params,
        );
        await expect(page).toHaveURL(
            (url) =>
                url.searchParams.get('database') === '/other' &&
                url.searchParams.get('databasePage') === expectedPage,
        );
        await expect(showPage).toHaveCount(0);
        await expect(badge).toHaveText('/other');
    });
}

test('legacy database links are resolved before checking permissions', async ({page}) => {
    const state: MockState = {calls: [], healthy: true};
    await mockApi(page, state);
    await page.goto(
        '/env-a/tenant?clusterName=scope-a&name=%2Fdb&tenantPage=diagnostics&diagnosticsTab=monitoring&schema=%2Fdb&from=123#chart',
    );
    // The database page is loaded as a separate chunk on the first visit.
    await expect(page.getByTestId('database-header')).toBeVisible({timeout: 20000});
    await expect(page.getByTestId('cp-extension-monitoring')).toHaveText('cp-id:scope-a-display');
    const url = new URL(page.url());
    expect(url.pathname).toBe('/env-a/database');
    expect(url.hash).toBe('#chart');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        database: '/db',
        schema: '/db',
        clusterName: 'scope-a',
        from: '123',
        databasePage: 'database',
        diagnosticsTab: 'monitoring',
    });
    expect(url.searchParams.has('name')).toBe(false);
    expect(url.searchParams.has('tenantPage')).toBe(false);
    const whoamiDatabases = () =>
        state.calls
            .filter((path) => path.includes('/viewer/json/whoami'))
            .map((path) => new URL(path, page.url()).searchParams.get('database'));
    expect(new Set(whoamiDatabases())).toEqual(new Set(['/db']));

    await page.evaluate(() =>
        window.controlPlaneTest.navigate(
            '/env-a/database?clusterName=scope-a&name=/other&databasePage=database',
        ),
    );
    await expect(page).toHaveURL((next) => next.searchParams.get('database') === '/other');
    await expect.poll(() => new Set(whoamiDatabases())).toEqual(new Set(['/db', '/other']));
});

for (const path of ['/env-a/tenant/', '/cluster:8765/tenant/', '/database/']) {
    test(`trailing slashes preserve the selected tab at ${path}`, async ({page}) => {
        await mockApi(page, {calls: [], healthy: true});
        const legacy = path.endsWith('/tenant/');
        const section = legacy ? 'tenantPage=diagnostics' : 'databasePage=database';
        await page.goto(
            `${path}?clusterName=scope-a&database=/db&diagnosticsTab=monitoring&${section}#chart`,
        );
        await expect(page.getByTestId('database-header')).toBeVisible({timeout: 20000});
        await expect(page.getByRole('tab', {name: 'Monitoring', selected: true})).toBeVisible();
        await expect(page.getByTestId('cp-extension-monitoring')).toHaveText(
            'cp-id:scope-a-display',
        );
        const url = new URL(page.url());
        expect(url.pathname).toBe(path.replace('/tenant/', '/database/'));
        expect(url.searchParams.get('databasePage')).toBe('database');
        expect(url.searchParams.get('diagnosticsTab')).toBe('monitoring');
        expect(url.hash).toBe('#chart');
    });
}

async function mockNetwork(page: Page, nodesVersion: number | 'unavailable' = 20) {
    await mockApi(page, {calls: [], healthy: true, useMetaProxy: false});
    await page.route('**/meta/databases?*', (route) =>
        route.fulfill({
            json: {databases: [{Id: 'cp-id', Name: '/db', Type: 'Dedicated', NodeIds: [1]}]},
        }),
    );
    await page.route('**/viewer/capabilities*', (route) =>
        nodesVersion === 'unavailable'
            ? route.fulfill({status: 503})
            : route.fulfill({json: {Capabilities: {'/viewer/nodes': nodesVersion}}}),
    );
    await page.route('**/describe?*', (route) => {
        if (new URL(route.request().url()).searchParams.get('path') !== '/db/store') {
            return route.fallback();
        }
        return route.fulfill({
            json: {PathDescription: {Self: {PathType: 'EPathTypeColumnStore', Name: 'store'}}},
        });
    });
}

test('Network opens the database root when the link identifies the database by ID', async ({
    page,
}) => {
    await mockNetwork(page);
    const nodes = page.waitForRequest(/\/viewer\/json\/nodes\?/);
    await page.goto(
        '/database?clusterName=scope-a&database=cp-id&schema=/db&databasePage=diagnostics&diagnosticsTab=network#peers',
    );
    await expect(page.getByRole('tab', {name: 'Network', selected: true})).toBeVisible();
    await expect(page.getByTestId('database-header')).toContainText('/db');
    expect(new URL((await nodes).url()).searchParams.get('path')).toBe('/db');
    const url = new URL(page.url());
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        database: 'cp-id',
        schema: '/db',
        databasePage: 'database',
        diagnosticsTab: 'network',
    });
    expect(url.hash).toBe('#peers');
});

test('ColumnStore links to database Network when Viewer capabilities fail', async ({page}) => {
    await mockNetwork(page, 'unavailable');
    await page.goto(
        '/database?clusterName=scope-a&database=/db&schema=/db/store&databasePage=diagnostics&diagnosticsTab=describe',
    );
    await expect(page.getByRole('tab', {name: 'Describe', selected: true})).toBeVisible();
    const network = page.getByRole('tab', {name: 'Network'});
    await expect(network.getByRole('link')).toHaveAttribute('href', /databasePage=database/);
    const request = page.waitForRequest(/\/viewer\/json\/netinfo\?/);
    await network.click();
    await expect(page.getByTestId('database-header')).toContainText('/db');
    await expect(page.getByRole('tab', {name: 'Network', selected: true})).toBeVisible();
    expect(new URL((await request).url()).searchParams.get('path')).toBe('/db');
    await page.goBack();
    await expect(page.getByRole('tab', {name: 'Describe', selected: true})).toBeVisible();
});

for (const version of ['unavailable', 13] as const) {
    test(`ColumnStore Network bookmarks open Database when nodes version is ${version}`, async ({
        page,
    }) => {
        await mockNetwork(page, version);
        await page.goto(
            '/tenant?clusterName=scope-a&database=/db&schema=/db/store&tenantPage=diagnostics&diagnosticsTab=network#peers',
        );
        await expect(page.getByRole('tab', {name: 'Network', selected: true})).toBeVisible();
        await expect(page.getByTestId('database-header')).toContainText('/db');
        await expect(page).toHaveURL(
            (url) =>
                url.searchParams.get('databasePage') === 'database' &&
                url.searchParams.get('schema') === '/db/store' &&
                url.hash === '#peers',
        );
    });
}

test('Network keeps the ColumnStore path on legacy links and tab changes', async ({page}) => {
    await mockNetwork(page);
    const nodes = page.waitForRequest(/\/viewer\/json\/nodes\?/);
    await page.goto(
        '/tenant?clusterName=scope-a&database=/db&schema=/db/store&tenantPage=diagnostics&diagnosticsTab=network',
    );
    expect(new URL((await nodes).url()).searchParams.get('path')).toBe('/db/store');
    const sidebar = page.getByTestId('aside-navigation');
    await sidebar.getByRole('link', {name: 'Diagnostics'}).click();
    await expect(page.getByRole('tab', {name: 'Network', selected: true})).toBeVisible();
    await page.getByRole('tab', {name: 'Describe'}).click();
    await page.getByRole('tab', {name: 'Network'}).click();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'diagnostics' &&
            url.searchParams.get('diagnosticsTab') === 'network',
    );
    const databaseNodes = page.waitForRequest(/\/viewer\/json\/nodes\?/);
    await sidebar.getByRole('link', {name: 'Database', exact: true}).click();
    expect(new URL((await databaseNodes).url()).searchParams.get('path')).toBe('/db');
});

test('legacy schema links open Describe instead of the saved SQL editor', async ({page}) => {
    await mockApi(page, {calls: [], healthy: true, useMetaProxy: false});
    await page.goto(
        '/tenant?clusterName=scope-a&database=/db&schema=/db/t&tenantPage=schema&summaryTab=overview&diagnosticsTab=describe#details',
    );
    await expect(page.getByRole('tab', {name: 'Describe', selected: true})).toBeVisible();
    await expect(page.locator('.ydb-object-summary__entity-type')).toHaveText('Table');
    await expect(page.getByRole('heading', {name: 'Schema', exact: true})).toBeVisible();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'diagnostics' &&
            url.searchParams.get('schema') === '/db/t' &&
            url.searchParams.get('summaryTab') === 'overview' &&
            url.hash === '#details',
    );
});

test('a moved Storage link keeps its target and hash after storage defaults load', async ({
    page,
}) => {
    const state: MockState = {calls: [], healthy: true};
    await mockApi(page, state);
    await page.goto(
        '/database?clusterName=scope-a&database=/db&databasePage=diagnostics&diagnosticsTab=storage#groups',
    );
    await expect(page.getByRole('tab', {name: 'Storage', selected: true})).toBeVisible();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'database' &&
            url.searchParams.get('type') === 'groups' &&
            url.hash === '#groups',
    );
    const storageFlags = () =>
        state.calls
            .filter((path) => path.includes('/viewer/json/nodelist'))
            .map((path) => new URL(path, page.url()).searchParams.get('include_storage'));
    await expect.poll(storageFlags).toEqual(['true']);

    await page.getByTestId('aside-navigation').getByRole('link', {name: 'SQL Editor'}).click();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'query' &&
            url.searchParams.get('diagnosticsTab') === 'storage',
    );
    await expect.poll(storageFlags).toEqual(['true', null]);
});

test('a moved tab reopens after a runtime outage without changing the saved section', async ({
    page,
}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto(
        '/tenant?database=/db&clusterName=scope-a&tenantPage=diagnostics&diagnosticsTab=topQueries',
    );
    await expect(cpInfo(page)).toBeVisible();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'database' &&
            url.searchParams.get('diagnosticsTab') === 'topQueries',
    );
    state.healthy = true;
    await retry(page);
    await expect(page.getByRole('tab', {name: 'Queries', selected: true})).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('saved_tenant_initial_tab'))).toBe(
        '"query"',
    );
});

test('sidebar links leave a moved tab by regular and modified clicks', async ({page, context}) => {
    await mockApi(page, {calls: [], healthy: true});
    await page.goto(
        '/database?clusterName=scope-a&database=/db&databasePage=diagnostics&diagnosticsTab=monitoring',
    );
    const monitoring = page.getByTestId('cp-extension-monitoring');
    await expect(monitoring).toBeVisible();
    const sidebar = page.getByTestId('aside-navigation');
    const diagnostics = sidebar.getByRole('link', {name: 'Diagnostics'});
    const original = page.url();
    const [popup] = await Promise.all([
        context.waitForEvent('page'),
        diagnostics.click({modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control']}),
    ]);
    await expect(popup.getByRole('tab', {name: 'Info', selected: true})).toBeVisible();
    await expect(popup).toHaveURL(/databasePage=diagnostics/);
    await popup.close();
    expect(page.url()).toBe(original);

    await diagnostics.click();
    await expect(page.getByRole('tab', {name: 'Info', selected: true})).toBeVisible();
    await expect(page).toHaveURL(/databasePage=diagnostics/);
    await page.goBack();
    await expect(monitoring).toBeVisible();
    await sidebar.getByRole('link', {name: 'SQL Editor'}).click();
    await expect(page.locator('.query-editor__monaco .monaco-editor')).toBeVisible();
    await expect(page).toHaveURL(/databasePage=query/);
    await sidebar.getByRole('link', {name: 'Database', exact: true}).click();
    await expect(monitoring).toBeVisible();
    await page.getByRole('tab', {name: 'Tablets'}).click();
    await diagnostics.click();
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('databasePage') === 'diagnostics' &&
            url.searchParams.get('diagnosticsTab') === 'tablets',
    );
    await expect(page.getByRole('tab', {name: 'Tablets', selected: true})).toBeVisible();
});

test('database header and overview extensions follow the active database', async ({page}) => {
    await mockApi(page, {calls: [], healthy: true});
    const path = `${EXTENSIONS_URL}&databasePage=database&database=`;
    await page.goto(path + '/db');

    const badge = page.getByTestId('host-database');
    const notice = page.getByTestId('host-overview');
    const activity = page.getByText('Queries Activity', {exact: true});
    await expect(activity).toBeVisible({timeout: 20000});
    await expect(badge).toHaveText('/db');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText('/db');
    const noticeBottom = await notice.evaluate((node) => node.getBoundingClientRect().bottom);
    const activityTop = await activity.evaluate((node) => node.getBoundingClientRect().top);
    expect(noticeBottom).toBeLessThanOrEqual(activityTop);

    await page.evaluate((url) => window.controlPlaneTest.navigate(url), path + '/other');
    await expect(badge).toHaveText('/other');
    await expect(notice).toHaveText('/other');

    await page.getByRole('tab', {name: 'Monitoring'}).click();
    await expect(notice).toHaveCount(0);
    await expect(badge).toHaveCount(1);
});

for (const extension of ['visible', 'empty']) {
    test(`database breadcrumbs stay fixed vertically (${extension} extension)`, async ({page}) => {
        await mockApi(page, {calls: [], healthy: true});
        await page.setViewportSize({width: 1440, height: 820});
        await page.goto(
            `${EXTENSIONS_URL}=${extension}&databasesFixture&database=/db&databasePage=database`,
        );

        const breadcrumbs = page.locator('.header__breadcrumbs');
        await breadcrumbs.locator('.header__breadcrumbs-item_home:visible').waitFor();
        await expect(page.getByTestId('host-overview')).toHaveText('/db');
        const badge = breadcrumbs.getByTestId('host-database').filter({visible: true});
        await expect(badge).toHaveCount(extension === 'empty' ? 0 : 1);

        const scrollTop = await breadcrumbs.evaluate((row) => {
            row.scrollTo(0, row.scrollHeight);
            return row.scrollTop;
        });
        expect(scrollTop).toBe(0);
    });
}

test('extra database labels leave room for the header actions', async ({page}) => {
    await mockApi(page, {calls: [], healthy: true});
    await page.setViewportSize({width: 560, height: 820});
    await page.goto(`${EXTENSIONS_URL}&database=/db&databasePage=database`);
    await expect(page.getByText('Queries Activity', {exact: true})).toBeVisible();
    const header = page.locator('header');
    await expect(header.getByText('0 issues')).toBeVisible();
    await expect(header.getByText('Scheduled maintenance')).toBeVisible();
    await expect(page.locator('.header__actions-menu')).toBeInViewport({ratio: 1});
    await page.locator('.header__breadcrumbs').evaluate((row) => row.scrollTo(row.scrollWidth, 0));
    await expect(header.getByTestId('host-database')).toBeInViewport({ratio: 1});
});

test('cold runtime outage shows control plane data in the regular page without runtime requests', async ({
    page,
}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&databasePage=query');

    // The database section is shown instead of the requested one, which cannot work
    await expect(cpInfo(page)).toBeVisible();
    await expect(cpInfo(page).getByText('scope-a-display', {exact: true})).toBeVisible();
    await expect(runtimeLabel(page)).toBeVisible();
    await expect(page.locator('.ydb-navigation-wrapper__button-wrapper_disabled')).toHaveCount(2);

    // Only the tabs served by the control plane are offered
    await expect(page.getByRole('tab', {name: 'Nodes'})).toHaveCount(0);
    await page.getByRole('tab', {name: 'Backups'}).click();
    await expect(page.getByTestId('cp-extension-backups')).toHaveText('cp-id:scope-a-display');
    await page.getByRole('tab', {name: 'Monitoring'}).click();
    await expect(page.getByTestId('cp-extension-monitoring')).toHaveText('cp-id:scope-a-display');

    expect(countCalls(state, RUNTIME_REQUESTS)).toBe(0);
    // Extensions reuse the cached composite response
    expect(countCalls(state, /\/meta\/databases/)).toBe(1);
    // The saved default section is not overwritten
    expect(await page.evaluate(() => localStorage.getItem('saved_tenant_initial_tab'))).toBe(
        '"query"',
    );
});

test('a display name is shown to the user and is never passed as the database path', async ({
    page,
}) => {
    const state: MockState = {calls: [], displayNameOnly: true};
    await mockApi(page, state);
    await page.goto('/database?database=cp-id&clusterName=scope-a&diagnosticsTab=monitoring');
    await expect(page.locator('header').getByText('scope-a-display', {exact: true})).toBeVisible();
    await expect(page.getByTestId('cp-extension-monitoring')).toHaveAttribute('data-full-path', '');
});

test('a saved legacy preference cannot disable sidebar navigation during an outage', async ({
    page,
}) => {
    const state: MockState = {calls: []};
    await page.addInitScript(() => localStorage.setItem('enableTenantNavigationV2', 'false'));
    await mockApi(page, state);
    await page.goto(`${EXTENSIONS_URL}&database=/db`);
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.locator('header').getByTestId('host-database')).toHaveText('/db');
    await expect(cpInfo(page).getByTestId('host-overview')).toHaveText('/db');
    await expect(runtimeLabel(page)).toBeVisible();
    const unavailable = page.locator('.ydb-navigation-wrapper__button-wrapper_disabled');
    await expect(unavailable).toHaveCount(2);

    state.healthy = true;
    await retry(page);
    await expect(runtimeLabel(page)).toHaveCount(0);
    await expect(cpInfo(page)).toHaveCount(0);
    await expect(unavailable).toHaveCount(0);
    await expect(
        page.getByTestId('aside-navigation').locator('a[href*="databasePage=query"]'),
    ).toBeVisible();
});

test('a failed healthcheck stays clickable during refresh and recovers without a reload', async ({
    page,
}) => {
    await mockApi(page, {calls: [], healthy: true});
    const healthcheck = '**/viewer/json/healthcheck?*';
    await page.route(healthcheck, (route) =>
        route.fulfill({status: 503, contentType: 'text/plain', body: 'NodeDisconnected'}),
    );
    await page.goto(
        '/database?database=/db&clusterName=scope-a&databasePage=diagnostics&diagnosticsTab=nodes',
    );
    const header = page.getByRole('banner');
    const label = header.getByRole('button', {name: 'Healthcheck unavailable', exact: true});
    await expect(label).toBeVisible();

    const response = Promise.withResolvers<void>();
    await page.route(healthcheck, async (route) => {
        await response.promise;
        await route.fulfill({json: {self_check_result: 'GOOD', issue_log: []}});
    });
    try {
        await Promise.all([
            page.waitForRequest(healthcheck),
            page.getByRole('button', {name: 'Refresh', exact: true}).click(),
        ]);
        const drawer = page.getByTestId('tenant-healthcheck-details');
        const checkDetails = async () => {
            await expect(label).toBeVisible();
            await label.click();
            await expect(drawer).toContainText('NodeDisconnected');
            await page.keyboard.press('Escape');
            await expect(drawer).toBeHidden();
        };
        await checkDetails();
        await checkDetails();
    } finally {
        response.resolve();
    }
    await expect(header.getByRole('button', {name: 'Good: 0 issues', exact: true})).toBeVisible();
});

test('a failed healthcheck refresh clears the previous status in the header and drawer', async ({
    page,
}) => {
    await mockApi(page, {calls: [], healthy: true});
    await page.route('**/viewer/json/healthcheck?*', (route) =>
        route.fulfill({
            json: {
                self_check_result: 'DEGRADED',
                issue_log: [
                    {id: 'one', status: 'YELLOW', type: 'NODE', message: 'Node unavailable'},
                ],
            },
        }),
    );
    await page.goto(
        '/database?database=/db&clusterName=scope-a&databasePage=diagnostics&diagnosticsTab=nodes',
    );
    const header = page.getByRole('banner');
    await header.getByRole('button', {name: 'Degraded: 1 issue', exact: true}).click();
    const drawer = page.getByTestId('tenant-healthcheck-details');
    const previousStatus = 'Some issues, but still working';
    await expect(drawer).toContainText(previousStatus);

    await page.route('**/viewer/json/healthcheck?*', (route) =>
        route.fulfill({status: 503, contentType: 'text/plain', body: 'NodeDisconnected'}),
    );
    await drawer.getByRole('button', {name: 'Refresh', exact: true}).click();
    await expect(drawer).toContainText('NodeDisconnected');
    await expect(drawer).not.toContainText(previousStatus);
    await page.keyboard.press('Escape');
    await expect(
        header.getByRole('button', {name: 'Healthcheck unavailable', exact: true}),
    ).toBeVisible();
});

test('a healthcheck link does not open the drawer without the runtime', async ({page}) => {
    // The user is known, so healthcheck itself is allowed
    const state: MockState = {calls: [], whoamiStatus: 200};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&showHealthcheck=1');
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.getByTestId('tenant-healthcheck-details')).toHaveCount(0);
    expect(countCalls(state, RUNTIME_REQUESTS)).toBe(0);

    // The link is kept: the drawer opens once the runtime responds
    state.healthy = true;
    await retry(page);
    await expect(page.getByTestId('tenant-healthcheck-details')).toBeVisible();
});

test('the database id from the link is sent to the composite API and identifies the record', async ({
    page,
}) => {
    // The record is returned under another path, only the id matches
    const state: MockState = {unrelated: true, calls: []};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&databaseId=cp-id');

    await expect(cpInfo(page)).toBeVisible();
    await expect(page.getByTestId('database-header')).toContainText('/other');
    const compositeCalls = state.calls.filter((call) => call.includes('/meta/databases'));
    expect(compositeCalls).toHaveLength(1);
    expect(new URLSearchParams(compositeCalls[0].split('?')[1]).get('database_id')).toBe('cp-id');

    // The id is kept while navigating inside the page
    await page.getByRole('tab', {name: 'Backups'}).click();
    // An extension that passes the id gets the same record from the same request
    await expect(page.getByTestId('cp-extension-backups')).toHaveText('cp-id:scope-a-display');
    expect(new URL(page.url()).searchParams.get('databaseId')).toBe('cp-id');
    expect(countCalls(state, /\/meta\/databases/)).toBe(1);
});

test('the access drawer waits for the runtime and gets the selected object', async ({page}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto(
        '/database?database=/db&clusterName=scope-a&schema=/db/table&showGrantAccess=1&accessFixture',
    );
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.getByTestId('access-drawer-path')).toHaveCount(0);

    // The link is kept: the drawer opens for the object from it, not for the database
    state.healthy = true;
    await retry(page);
    await expect(page.getByTestId('access-drawer-path')).toHaveText('/db/table');
});

test('a failed composite request does not count as a runtime response', async ({page}) => {
    const state: MockState = {
        calls: [],
        compositeStatus: 500,
        compositeMessage: 'Composite database request failed',
    };
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a');
    await expect.poll(() => countCalls(state, /\/meta\/databases/)).toBeGreaterThan(0);
    await expect(page.getByText('400 Bad Request').first()).toBeVisible();

    // The first successful response has control plane data only: still a cold start
    state.compositeStatus = undefined;
    state.compositeMessage = undefined;
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.locator('.ydb-navigation-wrapper__button-wrapper_disabled')).toHaveCount(2);
});

test('a page that still waits for capabilities is not counted as opened', async ({page}) => {
    const state: MockState = {
        calls: [],
        whoamiStatus: 200,
        compositeStatus: 503,
        compositeMessage: 'Composite database request failed',
        holdCapabilities: true,
    };
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&databasePage=query');
    await expect.poll(() => countCalls(state, /\/meta\/databases/)).toBeGreaterThan(0);
    await expect.poll(() => countCalls(state, /\/viewer\/.*capabilities/)).toBeGreaterThan(0);

    // Control plane data arrives before the page is shown: this is a cold start
    state.compositeStatus = undefined;
    state.compositeMessage = undefined;
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    state.holdCapabilities = false;
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.locator('.query-editor__monaco')).toHaveCount(0);
    // The workspace was never opened, so it requested nothing
    expect(countCalls(state, /describe|\/query/)).toBe(0);
});

test('a page opened despite a failed composite request survives a later outage', async ({page}) => {
    // The user is known, so the regular page opens with the error of the composite request
    const state: MockState = {
        calls: [],
        whoamiStatus: 200,
        compositeStatus: 503,
        compositeMessage: 'Composite database request failed',
    };
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&databasePage=query');
    const editor = page.locator('.query-editor__monaco .monaco-editor');
    // The editor chunk may still be compiling on a cold dev server
    await expect(editor).toBeVisible({timeout: 20000});
    await expect.poll(() => page.evaluate(() => Boolean(window.ydbEditor))).toBe(true);
    await page.evaluate(() => window.ydbEditor?.setValue('SELECT 42; -- unsaved'));
    const editorNode = await editor.elementHandle();

    // The next response has control plane data only: the editor is not replaced
    state.compositeStatus = undefined;
    state.compositeMessage = undefined;
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    await expect(runtimeLabel(page)).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);
    expect(await editorNode?.evaluate((node) => node.isConnected)).toBe(true);
    expect(await page.evaluate(() => window.ydbEditor?.getValue())).toBe('SELECT 42; -- unsaved');
});

test('a hidden tab from the link falls back to the overview, a control plane tab is kept', async ({
    page,
}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&diagnosticsTab=nodes');
    await expect(cpInfo(page)).toBeVisible();
    // The requested tab stays in the URL and opens once the runtime responds
    expect(new URL(page.url()).searchParams.get('diagnosticsTab')).toBe('nodes');

    await page.goto('/database?database=/db&clusterName=scope-a&diagnosticsTab=backups');
    await expect(page.getByTestId('cp-extension-backups')).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);
});

test('retry restores the runtime page with its original deep link', async ({page}) => {
    const state: MockState = {calls: [], healthy: true, whoamiStatus: 400};
    await mockApi(page, state);
    await page.goto(
        '/database?database=/db&clusterName=scope-a&databasePage=diagnostics&diagnosticsTab=nodes',
    );
    await expect(cpInfo(page)).toBeVisible();
    expect(countCalls(state, RUNTIME_REQUESTS)).toBe(0);

    state.whoamiStatus = 200;
    await retry(page);

    await expect(cpInfo(page)).toHaveCount(0);
    await expect.poll(() => countCalls(state, /\/nodelist/)).toBeGreaterThan(0);
    expect(new URL(page.url()).searchParams.get('diagnosticsTab')).toBe('nodes');
});

test('runtime page stays mounted when a refetch fails or returns control plane data only', async ({
    page,
}) => {
    const state: MockState = {calls: [], healthy: true};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&databasePage=query');

    const editor = page.locator('.query-editor__monaco .monaco-editor');
    // The editor chunk may still be compiling on a cold dev server
    await expect(editor).toBeVisible({timeout: 20000});
    await expect.poll(() => page.evaluate(() => Boolean(window.ydbEditor))).toBe(true);
    await page.evaluate(() => window.ydbEditor?.setValue('SELECT 42; -- unsaved'));
    const editorNode = await editor.elementHandle();
    const isEditorMounted = () => editorNode?.evaluate((node) => node.isConnected);

    // A failed refetch keeps the retained runtime data
    state.compositeStatus = 500;
    state.compositeMessage = 'Transient composite failure';
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    expect(await isEditorMounted()).toBe(true);
    await expect(runtimeLabel(page)).toHaveCount(0);

    // A control plane only refetch warns instead of replacing the page
    state.compositeStatus = undefined;
    state.compositeMessage = undefined;
    state.healthy = false;
    state.whoamiStatus = 200;
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    await expect(runtimeLabel(page)).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);
    expect(await isEditorMounted()).toBe(true);
    expect(await page.evaluate(() => window.ydbEditor?.getValue())).toBe('SELECT 42; -- unsaved');
    // Runtime actions are not offered without runtime data
    await expect(
        page.locator('header').getByRole('button', {name: 'Copy path', exact: true}),
    ).toHaveCount(0);

    state.healthy = true;
    await retry(page);
    await expect(runtimeLabel(page)).toHaveCount(0);
    expect(await isEditorMounted()).toBe(true);
    await expect(
        page.locator('header').getByRole('button', {name: 'Copy path', exact: true}),
    ).toBeVisible();
});

test('retry shows the actual composite failure until the runtime recovers', async ({page}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a&diagnosticsTab=backups');
    await expect(page.getByTestId('cp-extension-backups')).toHaveText('cp-id:scope-a-display');

    state.compositeStatus = 500;
    state.compositeMessage = 'Composite database request failed';
    await retry(page);
    await expect(page.getByText('Composite database request failed', {exact: true})).toBeVisible();
    // Control plane data of a failed request is not shown
    await expect(cpInfo(page)).toHaveCount(0);
    await expect(page.getByTestId('cp-extension-backups')).toHaveCount(0);

    state.compositeStatus = undefined;
    state.compositeMessage = undefined;
    await retry(page);
    await expect(page.getByTestId('cp-extension-backups')).toHaveText('cp-id:scope-a-display');
});

test('a denied whoami hides the header extension despite cached Viewer data', async ({page}) => {
    const state: MockState = {calls: [], healthy: true};
    await mockApi(page, state);
    await page.goto('/database?database=/db&databasePage=database&databaseExtensions');
    const badge = page.locator('header').getByTestId('host-database');
    await expect(badge).toHaveText('/db');
    await expect(page.getByTestId('host-overview')).toBeVisible();

    state.whoamiStatus = 403;
    await page.evaluate(() => window.controlPlaneTest.refreshWhoami());
    await expect(page.getByText('Request access to the database')).toBeVisible();
    await expect(badge).toHaveCount(0);

    state.whoamiStatus = 200;
    await page.evaluate(() => window.controlPlaneTest.refreshWhoami());
    await expect(badge).toHaveText('/db');
    expect(countCalls(state, /\/tenantinfo/)).toBe(1);
});

test('an access error hides control plane data and keeps the custom access error', async ({
    page,
}) => {
    const state: MockState = {calls: []};
    await mockApi(page, state);
    await page.goto(`${EXTENSIONS_URL}&database=/db`);
    await expect(cpInfo(page)).toBeVisible();
    await expect(page.locator('header').getByTestId('host-database')).toHaveText('/db');
    await expect(cpInfo(page).getByTestId('host-overview')).toHaveText('/db');

    state.whoamiStatus = 403;
    await retry(page);
    await expect(page.getByText('Request access to the database')).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);
    await expect(page.getByTestId('host-database')).toHaveCount(0);
    await expect(page.getByTestId('host-overview')).toHaveCount(0);
    await expect(page.getByText('scope-a-display', {exact: true})).toHaveCount(0);
    expect(countCalls(state, RUNTIME_REQUESTS)).toBe(0);
});

test('a denied composite request keeps the access error of the package consumer', async ({
    page,
}) => {
    const state: MockState = {calls: [], whoamiStatus: 200, compositeStatus: 403};
    await mockApi(page, state);
    const requestAccess = page.getByRole('button', {name: 'Request access', exact: true});
    await page.goto('/database?database=/db&clusterName=scope-a&accessFixture');
    await expect(page.getByText('Request access to the database')).toBeVisible();
    await expect(requestAccess).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);

    // An operational whoami failure does not hide the denied database
    state.whoamiStatus = 400;
    await page.reload();
    await expect(requestAccess).toBeVisible();
    await expect(page.getByText('400 Bad Request')).toHaveCount(0);
});

test('a database opened by its id keeps the known path in the access error', async ({page}) => {
    // The record of `cp-id` has the path `/other`
    const state: MockState = {calls: [], healthy: true, unrelated: true};
    await mockApi(page, state);
    await page.goto('/database?database=cp-id&clusterName=scope-a&accessFixture');
    await expect(page.locator('header').getByText('other', {exact: true})).toBeVisible();

    state.compositeStatus = 403;
    await page.evaluate(() => window.controlPlaneTest.refreshTenant());
    await expect(page.getByText('Denied object: /other')).toBeVisible();
});

test('control plane data of another database is not shown', async ({page}) => {
    const state: MockState = {calls: [], unrelated: true};
    await mockApi(page, state);
    await page.goto('/database?database=/db&clusterName=scope-a');
    // Neither the runtime nor a record of this database: the outage page with a retry
    await expect(page.getByRole('button', {name: 'Retry runtime connection'})).toBeVisible();
    await expect(page.getByText('Failed to resolve database nodes')).toBeVisible();
    await expect(cpInfo(page)).toHaveCount(0);
    await expect(page.getByText('scope-a-display', {exact: true})).toHaveCount(0);
});

test('a Viewer waits for cluster settings instead of a speculative composite request', async ({
    page,
}) => {
    const state: MockState = {calls: [], healthy: true, useMetaProxy: false, holdCluster: true};
    await mockApi(page, state);
    await page.goto(
        '/database?database=/db&clusterName=scope-a&databasePage=diagnostics&diagnosticsTab=nodes',
    );
    await expect.poll(() => countCalls(state, /\/meta\/db_clusters/)).toBeGreaterThan(0);
    expect(countCalls(state, /\/meta\/(databases|cp_databases)/)).toBe(0);

    state.holdCluster = false;
    await expect.poll(() => countCalls(state, /\/meta\/cp_databases/)).toBe(1);
    await expect.poll(() => countCalls(state, /\/nodelist/)).toBeGreaterThan(0);
    expect(countCalls(state, /\/meta\/databases/)).toBe(0);
    await expect(cpInfo(page)).toHaveCount(0);
});

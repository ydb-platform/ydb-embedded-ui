import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import type {MetaTenants, TransitioningTenant} from '../../src/types/api/meta';
import type {TTenant} from '../../src/types/api/tenant';
import {State} from '../../src/types/api/tenant';
import type {DescribeTopicResult} from '../../src/types/api/topic';

interface MockOptions {
    navigationV2?: boolean;
    hasCp?: boolean;
    hasOperationsCapability?: boolean;
    distinctCpIds?: boolean;
    cpStatus?: number;
    nextPageError?: {active: boolean};
}

async function mockApi(
    page: Page,
    {hasCp = true, hasOperationsCapability = true, distinctCpIds, navigationV2 = true}: MockOptions,
) {
    await page.addInitScript(
        (enabled) => localStorage.setItem('enableTenantNavigationV2', String(enabled)),
        navigationV2,
    );
    await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const {pathname} = url;
        if (!/\/(?:meta|viewer|scheme|capabilities)(?:\/|$)/.test(pathname)) {
            await route.continue();
            return;
        }
        const scope =
            distinctCpIds && new URL(page.url()).pathname.startsWith('/env-b/') ? '-b' : '';
        let body: unknown = {};
        if (pathname.endsWith('/meta/databases') || pathname.endsWith('/meta/cp_databases')) {
            body = {
                databases: [
                    {
                        Id: `cp-id${scope}`,
                        Name: url.searchParams.get('database') || '/db',
                        Type: 'Dedicated',
                        NodeIds: [1],
                        Overall: 'Green',
                        ...(hasCp
                            ? {
                                  ControlPlane: {
                                      id: `cp-id${scope}`,
                                      name: 'test-database',
                                      folder_id: `folder${scope}`,
                                      endpoint: 'grpcs://example.invalid:2135',
                                      status: 'RUNNING',
                                  },
                              }
                            : {}),
                    },
                ],
            };
        } else if (pathname.endsWith('/whoami')) {
            body = {UserSID: 'test', IsViewerAllowed: true, IsMonitoringAllowed: true};
        } else if (pathname.endsWith('/capabilities')) {
            body = {
                Capabilities:
                    pathname.includes('/viewer/') || !hasOperationsCapability
                        ? {}
                        : {'/meta/list_operations': 1, '/meta/list_resource_presets': 1},
                Settings: {Security: {UseLoginProvider: true}},
            };
        } else if (pathname.endsWith('/meta/db_clusters')) {
            body = {
                clusters: [{name: url.searchParams.get('name'), settings: {use_meta_proxy: true}}],
            };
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

for (const navigationV2 of [false, true]) {
    test(`opens the host's Replications tab in navigation V${navigationV2 ? 2 : 1}`, async ({
        page,
    }) => {
        await mockApi(page, {navigationV2, hasCp: false});
        const databasePage = navigationV2 ? 'database' : 'diagnostics';
        const path = `/database?database=/db&clusterName=scope-a&databasePage=${databasePage}`;
        const link = page.locator('a[data-tab="replications"]');

        await page.goto(path + '&diagnosticsTab=replications');
        await expect(
            page.getByRole('tab', {name: navigationV2 ? 'Overview' : 'Info', selected: true}),
        ).toBeVisible({timeout: 20000});
        await expect(link).toHaveCount(0);
        await expect(page.getByText('Replications for /db', {exact: true})).toHaveCount(0);

        await page.goto(path + '&replicationsFixture');
        await link.click();
        await expect(page.getByText('Replications for /db', {exact: true})).toBeVisible();
        await expect(page).toHaveURL(
            (url) =>
                url.searchParams.get('databasePage') === databasePage &&
                url.searchParams.get('diagnosticsTab') === 'replications',
        );
    });
}

async function mockTopic(page: Page, navigationV2 = true) {
    await mockApi(page, {navigationV2});
    const path = '/db/events/orders';
    const url = `/database?database=/db&clusterName=scope-a&databasePage=diagnostics&schema=${path}`;
    const monitoringUrl = url + '&topicMonitoringFixture&diagnosticsTab=topicMonitoring';
    const select = page.getByRole('combobox', {name: 'Consumer:'});
    const refresh = page.getByRole('button', {name: 'Refresh', exact: true});
    const dashboard = page.getByTestId('topic-monitoring');
    const dashboardProps = () => dashboard.evaluate((node) => JSON.parse(node.textContent || '{}'));
    const topic = {
        clusterName: 'scope-a',
        database: '/db',
        databaseFullPath: '/db',
        path,
        topic: 'events/orders',
    };
    const data: DescribeTopicResult = {
        consumers: [
            {name: 'reader', streaming_consumer_type: {}},
            {name: 'queue', shared_consumer_type: {}},
        ],
        partitions: [{partition_id: '42'}],
        topic_stats: {},
    };
    const describeTopic = {status: 200, data, calls: 0};
    const consumerRequests: (string | null)[] = [];
    const error = page.getByText('Failed to describe topic', {exact: true});
    await page.route(/\/nodelist\?/, (route) => route.fulfill({json: []}));
    await page.route(/\/describe\?/, (route) => {
        const schemaPath = new URL(route.request().url()).searchParams.get('path');
        if (!schemaPath?.startsWith('/db/events/')) {
            return route.fallback();
        }
        return route.fulfill({
            json: {
                Path: schemaPath,
                PathDescription: {
                    Self: {Name: schemaPath.split('/').pop(), PathType: 'EPathTypePersQueueGroup'},
                },
            },
        });
    });
    await page.route(/\/describe_topic\?/, (route) => {
        describeTopic.calls++;
        const {status} = describeTopic;
        return route.fulfill({
            status,
            json: status === 200 ? data : {error: 'Failed to describe topic'},
        });
    });
    await page.route(/\/describe_consumer\?/, (route) => {
        consumerRequests.push(new URL(route.request().url()).searchParams.get('consumer'));
        const partition = {
            partition_id: '17',
            partition_consumer_stats: {committed_offset: '1010'},
        };
        return route.fulfill({json: {partitions: [partition]}});
    });
    const open = async (target: string) => {
        await page.goto(target);
        await page.locator('a[data-tab="partitions"]').waitFor();
    };
    return {
        topic,
        url,
        monitoringUrl,
        select,
        refresh,
        dashboard,
        dashboardProps,
        describeTopic,
        consumerRequests,
        error,
        open,
    };
}

test('Consumers refreshes data without changing the URL selection', async ({page}) => {
    const {open, url, describeTopic} = await mockTopic(page);
    await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '1000'));
    await open(url + '&diagnosticsTab=consumers&selectedConsumer=other');
    await expect(page.getByRole('link', {name: 'reader', exact: true})).toBeVisible();
    await expect(page.getByText('Write idle time', {exact: true})).toBeVisible();
    describeTopic.data.consumers = [{name: 'another-reader'}];
    await expect(page.getByRole('link', {name: 'another-reader', exact: true})).toBeVisible();
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'other',
    );
    await page.getByRole('tab', {name: 'Info', exact: true}).click();
    await expect(page.getByText('Average write speed', {exact: true})).toBeVisible();
});

test('Partitions polls only the selected consumer', async ({page}) => {
    const {open, url, select, describeTopic, consumerRequests} = await mockTopic(page);
    await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '1000'));
    await open(url + '&diagnosticsTab=partitions&selectedConsumer=reader');
    await expect(select).toContainText('reader');
    const readSpeed = page.getByRole('columnheader', {name: 'Read speed'});
    await expect(readSpeed.first()).toBeVisible();
    await expect.poll(() => consumerRequests.length).toBeGreaterThanOrEqual(2);
    expect(new Set(consumerRequests)).toEqual(new Set(['reader']));
    expect(describeTopic.calls).toBe(1);

    await select.click();
    await page.getByRole('option', {name: 'No consumer'}).click();
    await expect(page).toHaveURL((current) => !current.searchParams.has('selectedConsumer'));
    await expect(page.getByRole('cell', {name: '42', exact: true})).toBeVisible();
    await expect(readSpeed).toHaveCount(0);
});

test('Partitions shows consumer offsets when the topic description fails', async ({page}) => {
    const {open, url, select, describeTopic, consumerRequests, error, refresh} =
        await mockTopic(page);
    describeTopic.status = 503;
    await open(url + '&diagnosticsTab=partitions&selectedConsumer=reader');
    const offset = page.getByRole('cell', {name: '1010', exact: true});
    await expect(error).toBeVisible();
    await expect(select).toBeDisabled();
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'reader',
    );
    await expect(offset).toBeVisible();
    await expect(select).toContainText('reader');
    expect(consumerRequests).toEqual(['reader']);

    describeTopic.status = 200;
    await refresh.click();
    await expect(error).toHaveCount(0);
    await expect(select).toBeEnabled();
    await expect(select).toContainText('reader');
    await expect(offset.getByRole('button')).toBeEnabled();

    describeTopic.data.consumers = [];
    await refresh.click();
    await expect(page).toHaveURL((current) => !current.searchParams.has('selectedConsumer'));
    await expect(select).toContainText('No consumer');
    await expect(select).toBeDisabled();
    await expect(offset).toHaveCount(0);
});

test('Partitions ignores a removed consumer and loads partitions for the new cluster', async ({
    page,
}) => {
    const {open, url, describeTopic, consumerRequests} = await mockTopic(page);
    await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '0'));
    await page.route(/\/scope-b\/.*\/describe_topic\?/, (route) =>
        route.fulfill({
            json: {...describeTopic.data, consumers: [], partitions: [{partition_id: '43'}]},
        }),
    );
    const first = url + '&diagnosticsTab=partitions';
    await open(first);
    await expect(page.getByRole('cell', {name: '42', exact: true})).toBeVisible();

    await page.evaluate(
        (target) => window.controlPlaneTest.navigate(target),
        first.replace('scope-a', 'scope-b') + '&selectedConsumer=reader',
    );
    await expect(page).toHaveURL((current) => !current.searchParams.has('selectedConsumer'));
    await expect(page.getByRole('cell', {name: '43', exact: true})).toBeVisible();
    await expect(page.getByRole('cell', {name: '42', exact: true})).toHaveCount(0);
    expect(consumerRequests).toEqual([]);
});

test('topic monitoring reads consumers for the current topic and cluster without a reload', async ({
    page,
}) => {
    const {open, monitoringUrl, select, dashboardProps} = await mockTopic(page);
    await page.route(/\/describe_topic\?/, (route) => {
        const {pathname, searchParams} = new URL(route.request().url());
        const shared = pathname.includes('/scope-b/') && pathname.startsWith('/env-a/');
        const name = pathname.startsWith('/other-backend/') ? 'local' : 'reader';
        const consumers = shared
            ? [
                  {name, shared_consumer_type: {}},
                  {name: 'only-b', streaming_consumer_type: {}},
              ]
            : [{name, streaming_consumer_type: {}}];
        if (searchParams.get('path')?.endsWith('/invoices')) {
            consumers.push({name: 'bills', streaming_consumer_type: {}});
        }
        return route.fulfill({json: {consumers}});
    });
    const first = '/env-a' + monitoringUrl + '&selectedConsumer=reader';
    const second = first.replace('scope-a', 'scope-b');
    const navigate = (target: string) =>
        page.evaluate((path) => window.controlPlaneTest.navigate(path), target);
    await open(first);
    await expect
        .poll(dashboardProps)
        .toMatchObject({consumer: {name: 'reader', type: 'streaming'}});

    await navigate(second.replace('selectedConsumer=reader', 'selectedConsumer=only-b'));
    await expect(select).toContainText('only-b');
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'only-b',
    );
    await navigate(second);
    await expect.poll(dashboardProps).toMatchObject({
        clusterName: 'scope-b',
        consumer: {name: 'reader', type: 'shared'},
    });

    const nextEnvironment = second.replace('/env-a/', '/env-b/');
    await navigate(nextEnvironment);
    await expect.poll(dashboardProps).toMatchObject({
        environment: 'env-b',
        consumer: {name: 'reader', type: 'streaming'},
    });
    await navigate(
        nextEnvironment.replace('selectedConsumer=reader', 'selectedConsumer=local') +
            '&backend=/other-backend',
    );
    await expect.poll(dashboardProps).toMatchObject({
        backend: '/other-backend',
        consumer: {name: 'local', type: 'streaming'},
    });

    await navigate(
        nextEnvironment
            .replace('/orders', '/invoices')
            .replace('selectedConsumer=reader', 'selectedConsumer=bills') +
            '&backend=/other-backend',
    );
    await expect.poll(dashboardProps).toMatchObject({
        topic: 'events/invoices',
        consumer: {name: 'bills', type: 'streaming'},
    });
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'bills',
    );
});

test('topic monitoring uses the linked database path on Meta failure', async ({page}) => {
    const {open, topic, monitoringUrl, select, dashboardProps} = await mockTopic(page);
    await page.route(/\/meta\/databases\?/, (route) => route.fulfill({status: 503}));
    const metadata = page.waitForResponse(/\/meta\/databases\?/);
    await open(monitoringUrl + '&selectedConsumer=reader');
    expect((await metadata).status()).toBe(503);
    await expect
        .poll(dashboardProps)
        .toEqual({...topic, consumer: {name: 'reader', type: 'streaming'}});
    await select.click();
    await page.getByRole('option', {name: 'No consumer'}).click();
    await expect.poll(dashboardProps).toEqual(topic);
});

test('topic monitoring recovers missing metadata for a database ID on Refresh', async ({page}) => {
    const {open, topic, url, dashboard, dashboardProps, describeTopic, refresh} =
        await mockTopic(page);
    let available = false;
    await page.route(/\/meta\/databases\?/, (route) =>
        available
            ? route.fulfill({json: {databases: [{Id: 'cp-id', Name: '/db', Type: 'Dedicated'}]}})
            : route.fulfill({status: 503}),
    );
    await open(
        url.replace('database=/db', 'database=cp-id') +
            '&topicMonitoringFixture=context&diagnosticsTab=topicMonitoring',
    );
    const databaseError = page.getByText('Database information is not available', {exact: true});
    await expect(databaseError).toBeVisible();
    await expect(page.getByRole('button', {name: 'Retry', exact: true})).toHaveCount(0);
    await expect(dashboard).toHaveCount(0);

    available = true;
    await refresh.click();
    await expect.poll(dashboardProps).toEqual({...topic, database: 'cp-id'});
    await expect(databaseError).toHaveCount(0);
    await expect(page.getByRole('tab', {name: 'Monitoring', selected: true})).toBeVisible();
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('diagnosticsTab') === 'topicMonitoring',
    );
    expect(describeTopic.calls).toBe(0);
});

test('topic monitoring uses manual refresh and keeps the last dashboard on error', async ({
    page,
}) => {
    const {
        open,
        topic,
        monitoringUrl,
        select,
        dashboard,
        dashboardProps,
        describeTopic,
        refresh,
        error,
    } = await mockTopic(page);
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '1000'));
    describeTopic.status = 500;
    await open(monitoringUrl + '&selectedConsumer=queue');
    await expect(error).toBeVisible();
    await page.clock.runFor(2000);
    expect(describeTopic.calls).toBe(1);
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'queue',
    );
    await expect(dashboard).toHaveCount(0);

    describeTopic.status = 200;
    await refresh.click();
    await expect(select).toContainText('queue');
    await expect(error).toHaveCount(0);
    const lastDashboard = {...topic, consumer: {name: 'queue', type: 'shared'}};
    await expect.poll(dashboardProps).toEqual(lastDashboard);
    await page.clock.runFor(2000);
    expect(describeTopic.calls).toBe(2);

    describeTopic.status = 500;
    await refresh.click();
    await expect(error).toBeVisible();
    await expect(select).toContainText('queue');
    await expect.poll(dashboardProps).toEqual(lastDashboard);
});

test('topic monitoring is available only with a host renderer in navigation V1', async ({page}) => {
    const {open, topic, url, select, dashboardProps, describeTopic} = await mockTopic(page, false);
    const tab = page.locator('a[data-tab="topicMonitoring"]');
    await open(url + '&diagnosticsTab=topicMonitoring');
    await expect(tab).toHaveCount(0);

    await open(url + '&topicMonitoringFixture=context&diagnosticsTab=describe');
    const before = describeTopic.calls;
    await tab.click();
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('databasePage') === 'diagnostics',
    );
    await expect.poll(dashboardProps).toEqual(topic);
    await expect(select).toHaveCount(0);
    expect(describeTopic.calls).toBe(before);
});

test('topic monitoring reuses the topic and shares the selected consumer with partitions', async ({
    page,
}) => {
    const {open, topic, url, select, dashboardProps, describeTopic, refresh} =
        await mockTopic(page);
    await open(url + '&topicMonitoringFixture&diagnosticsTab=partitions&selectedConsumer=reader');
    await expect(select).toContainText('reader');
    await page.locator('a[data-tab="consumers"]').click();
    await expect(page.getByRole('link', {name: 'reader', exact: true})).toBeVisible();
    await page.locator('a[data-tab="topicMonitoring"]').click();
    await expect
        .poll(dashboardProps)
        .toEqual({...topic, consumer: {name: 'reader', type: 'streaming'}});
    await select.click();
    await page.getByRole('option', {name: 'queue', exact: true}).click();
    await expect
        .poll(dashboardProps)
        .toEqual({...topic, consumer: {name: 'queue', type: 'shared'}});
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('selectedConsumer') === 'queue',
    );
    await select.click();
    await page.getByRole('option', {name: 'No consumer'}).click();
    await expect.poll(dashboardProps).toEqual(topic);
    await expect(page).toHaveURL((current) => !current.searchParams.has('selectedConsumer'));
    expect(describeTopic.calls).toBe(1);

    describeTopic.data.consumers = undefined;
    await refresh.click();
    await expect(select).toBeDisabled();
    await expect.poll(dashboardProps).toEqual(topic);
});

type OperationCall = {path: string; body: Record<string, unknown>};

async function mockOperations(page: Page, options: MockOptions = {}) {
    const {cpStatus = 200, nextPageError} = options;
    await mockApi(page, options);
    const calls: OperationCall[] = [];
    await page.route(/\/(?:operation\/list|meta\/list_operations)(?:\?|$)/, async (route) => {
        const path = new URL(route.request().url()).pathname;
        const body = route.request().postDataJSON() ?? {};
        calls.push({path, body});
        let data: unknown = {};
        let status = 200;
        if (path.endsWith('/operation/list')) {
            data = {
                operations: [
                    {
                        id: 'database-error',
                        ready: true,
                        status: 'GENERIC_ERROR',
                        issues: [
                            {
                                message: 'Export failed',
                                issues: [{message: 'Nested storage failure'}],
                            },
                        ],
                        create_time: {seconds: '1794477600'},
                        end_time: {seconds: '1794477660'},
                        created_by: 'db-user',
                    },
                    {id: 'database-before', ready: true, status: 'SUCCESS'},
                ],
                next_page_token: '0',
            };
        } else if (path.endsWith('/meta/list_operations')) {
            status = cpStatus;
            const scope = new URL(page.url()).pathname.startsWith('/env-b/') ? 'b' : 'a';
            data = body.page_token
                ? {
                      operations: [
                          {
                              id: `cp-success-${scope}`,
                              created_by: 'cp-user',
                              description: 'Create database',
                              done: true,
                              created_at: {seconds: '1794477600'},
                              modified_at: {seconds: '1794477660'},
                          },
                      ],
                  }
                : {
                      operations: [
                          {
                              id: `cp-error-${scope}`,
                              description: 'Update database',
                              done: true,
                              error: {code: 13, message: 'Cannot allocate database resources'},
                              created_by: 'cp-user',
                              created_at: {seconds: '1794477600'},
                              modified_at: {seconds: '1794477660'},
                          },
                          ...Array.from({length: Number(body.page_size) - 1}, (_, index) => ({
                              id: `cp-pending-${scope}-${index}`,
                              description: 'Backup database',
                              created_by: 'cp-user',
                              created_at: {seconds: String(1794477540 - index * 60)},
                          })),
                      ],
                      next_page_token: 'next-page',
                  };
        }
        if (path.endsWith('/meta/list_operations') && body.page_token && nextPageError?.active) {
            status = 503;
            data = {message: 'Temporary CP failure'};
        }
        await route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(data),
        });
    });
    return calls;
}

test.describe('Operations', () => {
    const path =
        '/database?database=/db&clusterName=scope-a&databasePage=database&diagnosticsTab=operations';

    test('shows CP columns, scroll pagination, custom author rendering and error details', async ({
        page,
    }) => {
        const calls = await mockOperations(page);
        await page.goto(`${path}&resolveUsers=true&operationSource=database`);
        await expect(page.getByText('database-error', {exact: true})).toBeVisible({timeout: 20000});
        await page.getByRole('button', {name: 'Show details for operation database-error'}).click();
        await expect(page.getByRole('dialog').locator('pre')).toHaveText(
            'Export failed\n  Nested storage failure',
        );
        await page.getByRole('button', {name: 'Close', exact: true}).click();
        await page.getByRole('radio', {name: 'Control plane', exact: true}).click();
        const errorRow = page.getByRole('row').filter({hasText: 'cp-error-a'});
        await expect(errorRow).toBeVisible();
        await expect(errorRow).toContainText('Update database');
        await expect(errorRow).toContainText('user@example.test');
        await expect(errorRow.getByRole('link', {name: 'user@example.test'})).toHaveAttribute(
            'href',
            '/accounts/cp-user',
        );
        const idCell = errorRow.getByRole('cell').first();
        const copyId = idCell.getByRole('button', {name: 'Copy operation cp-error-a ID'});
        await expect(copyId).toHaveCSS('opacity', '0');
        await idCell.hover();
        await expect(copyId).toHaveCSS('opacity', '1');
        await errorRow.getByRole('cell').nth(1).hover();
        await expect(copyId).toHaveCSS('opacity', '0');
        await copyId.focus();
        await expect(copyId).toHaveCSS('opacity', '1');

        // A custom author renderer must keep body cells aligned with sticky headers.
        const headers = page.getByRole('table').first().getByRole('columnheader');
        const cells = errorRow.getByRole('cell');
        for (let index = 0; index < 6; index++) {
            const header = await headers.nth(index).boundingBox();
            const cell = await cells.nth(index).boundingBox();
            expect(header?.x).toBeCloseTo(cell?.x ?? 0, 0);
        }

        await expect(page.getByText('cp-success-a', {exact: true})).toHaveCount(0);
        await expect(page.getByRole('table').first().getByRole('columnheader')).toHaveText([
            'ID',
            'Status',
            'User',
            'Operation',
            'Started at',
            'Updated at',
        ]);
        await expect(errorRow.getByRole('cell').nth(5)).not.toHaveText('—');
        await page.getByRole('button', {name: 'Show details for operation cp-error-a'}).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('dialog').locator('pre')).toHaveText(
            'Cannot allocate database resources',
        );
        await expect(
            page.getByRole('dialog').getByRole('button', {name: 'Copy', exact: true}),
        ).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', {name: 'Load more', exact: true})).toHaveCount(0);
        const scrollContainer = page.locator('.kv-tenant-diagnostics__page-wrapper');
        await scrollContainer.evaluate((element) => element.scrollTo({top: element.scrollHeight}));
        await expect
            .poll(() => calls.filter((call) => call.path.endsWith('/meta/list_operations')).length)
            .toBe(2);
        await scrollContainer.evaluate((element) => element.scrollTo({top: 0}));
        await expect(page.getByText('cp-success-a', {exact: true})).toBeVisible();
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        await expect(page.getByRole('row').filter({hasText: 'cp-success-a'})).toContainText(
            'user@example.test',
        );
        await expect(page.getByRole('button', {name: 'Load more', exact: true})).toHaveCount(0);
        await page.getByPlaceholder('Filter by ID').fill('cp-success');
        await expect(page.getByText('cp-error-a', {exact: true})).toHaveCount(0);
        await expect(page.getByText('cp-success-a', {exact: true})).toBeVisible();
        await page.getByRole('columnheader', {name: 'ID', exact: true}).first().click();
        await page.getByRole('combobox', {name: 'Filter operations by status'}).click();
        await page.getByRole('option', {name: 'Error', exact: true}).click();
        await expect(page.getByText('No matching operations', {exact: true})).toBeVisible();
        await page.getByPlaceholder('Filter by ID').fill('');
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        await expect(page.getByText('cp-success-a', {exact: true})).toHaveCount(0);
        await page.getByRole('radio', {name: 'Database', exact: true}).click();
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
        await expect(
            page.getByRole('columnheader', {name: 'Duration', exact: true}).first(),
        ).toBeVisible();
        await expect(
            page
                .getByRole('row')
                .filter({hasText: /database-error|database-before/})
                .first()
                .getByRole('cell')
                .first(),
        ).toHaveText('database-error');
    });

    test('legacy kind and search links keep Database mode and their filters', async ({page}) => {
        const calls = await mockOperations(page);
        for (const query of [
            'kind=export',
            'search=database-error',
            'kind=export&search=database-error',
        ]) {
            await page.goto(`${path}&${query}`);
            await expect(page.getByRole('radio', {name: 'Database', exact: true})).toBeChecked();
            await expect(page.getByText('database-error', {exact: true})).toBeVisible();
            await expect(page.getByPlaceholder('Filter by ID')).toHaveValue(
                query.includes('search=') ? 'database-error' : '',
            );
            if (query.includes('kind=')) {
                await expect(page.getByRole('combobox').last()).toHaveText('Export');
            }
            await expect(page.getByText('database-before', {exact: true})).toHaveCount(
                query.includes('search=') ? 0 : 1,
            );
        }
        expect(calls.filter((call) => call.path.endsWith('/meta/list_operations'))).toHaveLength(0);
    });

    test('explicit CP mode overrides legacy filters and preserves them when switching to Database', async ({
        page,
    }) => {
        const calls = await mockOperations(page);
        await page.goto(`${path}&kind=export&search=database-error&operationSource=control-plane`);
        await expect(page.getByRole('radio', {name: 'Control plane', exact: true})).toBeChecked();
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        await expect(page.getByPlaceholder('Filter by ID')).toHaveValue('');
        expect(calls.filter((call) => call.path.endsWith('/operation/list'))).toHaveLength(0);
        await page.getByRole('radio', {name: 'Database', exact: true}).click();
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
        await expect(page.getByPlaceholder('Filter by ID')).toHaveValue('database-error');
        await expect(page.getByRole('combobox').last()).toHaveText('Export');
        await expect(page.getByText('database-before', {exact: true})).toHaveCount(0);
    });

    test('a stale CP link falls back to Database without CP identity', async ({page}) => {
        const calls = await mockOperations(page, {hasCp: false});
        await page.goto(`${path}&operationSource=control-plane`);
        await expect(page.getByText('database-error', {exact: true})).toBeVisible({timeout: 20000});
        await expect(page.getByRole('radio', {name: 'Control plane', exact: true})).toHaveCount(0);
        expect(calls.filter((call) => call.path.endsWith('/meta/list_operations'))).toHaveLength(0);
        await expect(page).toHaveURL(/operationSource=database/);
        await page.goto(path);
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
        await expect(page.getByRole('radiogroup', {name: 'Operation source'})).toHaveCount(0);
        await expect(page.getByRole('combobox', {name: 'Filter operations by status'})).toHaveCount(
            0,
        );
        expect(calls.filter((call) => call.path.endsWith('/meta/list_operations'))).toHaveLength(0);
    });

    test('CP rows and cursors reset when environment changes with the same database id', async ({
        page,
    }) => {
        const calls = await mockOperations(page, {distinctCpIds: true});
        await page.goto(`/env-a${path}&operationSource=control-plane`);
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        await page.getByPlaceholder('Filter by ID').fill('cp-success');
        await expect(page.getByText('cp-success-a', {exact: true})).toBeVisible();
        await page.evaluate(
            (target) => window.controlPlaneTest.navigate(target),
            `/env-b${path}&operationSource=control-plane`,
        );
        await expect(page.getByText('cp-error-b', {exact: true})).toBeVisible();
        await expect(page.getByText('cp-error-a', {exact: true})).toHaveCount(0);
        const cpCalls = calls.filter((call) => call.path.endsWith('/meta/list_operations'));
        expect(cpCalls).toHaveLength(3);
        expect(cpCalls[2].body).toMatchObject({resource_id: 'cp-id-b', folder_id: 'folder-b'});
        expect(cpCalls[2].body.page_token).toBeUndefined();
    });

    test('unsupported CP list falls back to Database and canonicalizes a stale link', async ({
        page,
    }) => {
        const calls = await mockOperations(page, {hasOperationsCapability: false});
        await page.goto(`${path}&operationSource=control-plane`);
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
        await expect(page.getByRole('radiogroup', {name: 'Operation source'})).toHaveCount(0);
        await expect(page).toHaveURL(/operationSource=database/);
        expect(calls.filter((call) => call.path.endsWith('/meta/list_operations'))).toHaveLength(0);
        await page.goto(path);
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
        expect(calls.filter((call) => call.path.endsWith('/meta/list_operations'))).toHaveLength(0);
    });

    test('scroll retries a failed next page without an automatic retry loop', async ({page}) => {
        const nextPageError = {active: true};
        const calls = await mockOperations(page, {nextPageError});
        await page.goto(path);
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        const scrollContainer = page.locator('.kv-tenant-diagnostics__page-wrapper');
        await scrollContainer.evaluate((element) => element.scrollTo({top: element.scrollHeight}));
        await expect(page.getByText('Temporary CP failure', {exact: true})).toBeVisible();
        const failures = calls.filter((call) => call.body.page_token).length;
        await page.evaluate(
            () =>
                new Promise<void>((resolve) =>
                    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                ),
        );
        expect(calls.filter((call) => call.body.page_token)).toHaveLength(failures);
        nextPageError.active = false;
        await scrollContainer.evaluate((element) => element.scrollTo({top: 0}));
        await scrollContainer.evaluate((element) => element.scrollTo({top: element.scrollHeight}));
        await expect
            .poll(() => calls.filter((call) => call.body.page_token).length)
            .toBe(failures + 1);
        await scrollContainer.evaluate((element) => element.scrollTo({top: 0}));
        await expect(page.getByText('cp-success-a', {exact: true})).toBeVisible();
        await expect(page.getByText('Temporary CP failure', {exact: true})).toHaveCount(0);
        await expect(page.getByText('cp-error-a', {exact: true})).toBeVisible();
        expect(
            calls
                .filter((call) => call.body.page_token)
                .every((call) => call.body.page_token === 'next-page'),
        ).toBe(true);
    });

    test('defaults to CP when connected and keeps Database reachable after a permission failure', async ({
        page,
    }) => {
        const calls = await mockOperations(page, {cpStatus: 403});
        await page.goto(path);
        const databaseMode = page.getByRole('radio', {name: 'Database', exact: true});
        await expect(page.getByText('Access denied', {exact: true})).toBeVisible({timeout: 20000});
        await expect(databaseMode).toBeVisible();
        await expect(page.getByRole('radio', {name: 'Control plane', exact: true})).toBeChecked();
        await expect(
            page.getByRole('combobox', {name: 'Filter operations by status'}),
        ).toBeVisible();
        expect(calls.filter((call) => call.path.endsWith('/operation/list'))).toHaveLength(0);
        expect(
            calls.find((call) => call.path.endsWith('/meta/list_operations'))?.body.page_size,
        ).toBe(100);
        await expect(page.getByText('cp-error-a', {exact: true})).toHaveCount(0);
        await databaseMode.click();
        await expect(page.getByText('database-error', {exact: true})).toBeVisible();
    });
});

const databasesUrl = '/home/databases?databasesFixture';

test('My databases shows confirmed write blocks in the Database cell', async ({page}) => {
    await mockApi(page, {});
    await page.route('**/meta/databases?*', (route) =>
        route.fulfill({
            json: {
                databases: [
                    {
                        Name: '/db/quota',
                        Type: 'Dedicated',
                        Overall: 'Green',
                        DomainState: {DiskQuotaExceeded: true},
                    },
                    {
                        Name: '/db/space',
                        Type: 'Dedicated',
                        DomainState: {DiskQuotaExceeded: true, StorageSpaceExhausted: true},
                    },
                    {Name: '/db/unknown', Type: 'Dedicated'},
                    {
                        Name: '/db/available',
                        Type: 'Serverless',
                        DomainState: {DiskQuotaExceeded: false},
                    },
                ],
            },
        }),
    );
    await page.goto('/home/databases?databasesFixture');
    const badge = (name: string) =>
        page
            .getByRole('cell')
            .filter({
                has: page.getByRole('link', {name, exact: true}),
            })
            .getByText('Writes blocked', {exact: true});
    await badge('quota').hover();
    await expect(page.getByRole('tooltip')).toContainText('exceeded its storage quota');
    await badge('space').hover();
    await expect(page.getByRole('tooltip')).toContainText('running out of space');
    await expect(badge('unknown')).toHaveCount(0);
    await expect(badge('available')).toHaveCount(0);
});

test('My databases has no storage column, even when it was saved as selected', async ({page}) => {
    await mockApi(page, {});
    await page.addInitScript(() =>
        localStorage.setItem(
            'myDatabasesTableSelectedColumns',
            JSON.stringify(['Name', 'storage']),
        ),
    );
    await page.goto(databasesUrl);
    const header = page.locator('thead').first();
    await expect(header.locator('th')).toHaveText(['Database']);
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    const settings = page.locator('.g-popup');
    await expect(settings.getByText('YDB logical resources', {exact: true})).toBeVisible();
    await expect(settings.getByText('Storage', {exact: true})).toHaveCount(0);
});

test('My databases truncates narrow column titles and keeps their help accessible', async ({
    page,
}) => {
    await mockApi(page, {});
    await page.addInitScript(() =>
        localStorage.setItem('myDatabasesTableColumnsWidth', JSON.stringify({cpu: 80})),
    );
    await page.goto('/home/databases?databasesFixture');

    const header = page.locator('thead').first();
    const title = header.getByText('CPU used', {exact: true});
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await header.getByRole('button', {name: 'CPU used'}).hover();
    await expect(page.getByText('CPU currently used by the database, in cores.')).toBeVisible();
});

async function mockDatabases(page: Page, databases: TTenant[], options: MockOptions = {}) {
    await mockApi(page, options);
    await page.route('**/meta/databases?*', (route) => route.fulfill({json: {databases}}));
}

const cloudDatabases: TTenant[] = [
    {Name: '/db/first', Type: 'Dedicated', Cluster: 'alpha', UserAttributes: {cloud_id: 'cloud-b'}},
    {
        Name: '/db/second',
        Type: 'Serverless',
        Cluster: 'alpha',
        UserAttributes: {cloud_id: 'cloud-a'},
    },
    {Name: '/db/third', Type: 'Dedicated', Cluster: 'beta', UserAttributes: {cloud_id: 'cloud-b'}},
];

test('My databases filters by cluster without cloud IDs or Control Plane', async ({page}) => {
    await mockDatabases(page, [
        {
            Name: '/db/first',
            Type: 'Dedicated',
            Cluster: 'alpha',
            TablesStorage: [{Type: 'SSD', Size: '90', HardQuota: '100'}],
            NodeIds: [1, 2],
            StorageGroups: '3',
        },
        {
            Name: '/db/second',
            Type: 'Serverless',
            Cluster: 'beta',
            ControlPlane: {},
            NodeIds: [3],
            StorageGroups: '1',
        },
        {
            Name: '/db/shared',
            Type: 'Shared',
            Cluster: 'hidden',
            ControlPlane: {cloud_id: 'shared-cloud'},
            StorageGroups: '99',
        },
        {Name: '/db/domain', Type: 'Domain', Cluster: 'hidden', NodeIds: [4]},
        {Name: '/db/unknown-type', Type: 'UnknownTenantType', Cluster: 'hidden'},
        {Name: '/db/untyped', Cluster: 'hidden'},
    ]);
    let resolverCalls = 0;
    await page.exposeFunction('resolveTestCloudNames', () => {
        resolverCalls++;
        return [];
    });
    await page.addInitScript(() => {
        if (!localStorage.getItem('databasesTableSelectedColumns')) {
            localStorage.setItem(
                'databasesTableSelectedColumns',
                JSON.stringify(['Name', 'nodesCount']),
            );
        }
    });
    await page.goto(databasesUrl + '&resolveCloudNames&cloudId=obsolete&groupBy=cpu');
    const first = page.getByRole('link', {name: 'first', exact: true});
    const second = page.getByRole('link', {name: 'second', exact: true});
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    await expect(page.getByText('Databases: 2', {exact: true})).toBeVisible();
    await expect(
        page.getByRole('link', {name: /^(shared|domain|unknown-type|untyped)$/}),
    ).toHaveCount(0);
    await expect(page.getByText('Show shared', {exact: true})).toHaveCount(0);
    await expect(page.getByRole('combobox', {name: 'Cloud', exact: true})).toHaveCount(0);
    const header = page.locator('thead').first();
    const logical = header.getByRole('columnheader', {name: 'YDB logical resources', exact: true});
    await expect(logical).toHaveCount(0);
    await expect(header.getByText('Nodes', {exact: true})).toHaveCount(0);
    await expect(header.getByText('Storage groups', {exact: true})).toHaveCount(0);
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    // Columns of a group are shown and hidden together.
    const settings = page.locator('.g-popup');
    await expect(settings.getByText(/^(Nodes|Storage groups)$/)).toHaveCount(0);
    await settings.getByText('YDB logical resources', {exact: true}).click();
    await expect(logical).toHaveAttribute('colspan', '2');
    await page.reload();
    await expect(
        header.getByRole('columnheader', {name: 'State', exact: true}).locator('+ th'),
    ).toHaveText('YDB logical resources');
    const groupBy = page.getByRole('combobox', {name: /Group by/});
    await expect(groupBy).toHaveCount(0);
    await expect(header.locator('tr').nth(1).locator('th')).toHaveText(['Nodes', 'Storage groups']);
    const totals = page.locator('.data-table__sticky_footer').getByRole('cell');
    await expect(totals).toHaveText(['Total', '', '', '3', '4', '', '', '']);
    expect(await page.evaluate(() => localStorage.getItem('databasesTableSelectedColumns'))).toBe(
        JSON.stringify(['Name', 'nodesCount']),
    );
    await page.getByRole('combobox', {name: 'Cluster', exact: true}).click();
    await expect(page.getByRole('option')).toHaveText(['alpha', 'beta']);
    await page.getByRole('option', {name: 'beta', exact: true}).click();
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
    await expect(page).toHaveURL(/[?&]cluster=beta(?:&|$)/);
    await page.getByRole('combobox', {name: 'Cluster', exact: true}).press('Escape');
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    await page.locator('.g-popup').getByText('State', {exact: true}).click();
    await expect(header.getByRole('columnheader', {name: 'State', exact: true})).toHaveCount(0);
    await expect(
        header.getByRole('columnheader', {name: 'Type', exact: true}).locator('+ th'),
    ).toHaveText('YDB logical resources');
    expect(resolverCalls).toBe(0);
});

test('My databases filters by type, restores the selection and clears it', async ({page}) => {
    await mockDatabases(page, [
        {Name: '/db/orders-one', Type: 'Serverless', StorageGroups: '2'},
        {Name: '/db/orders-two', Type: 'Dedicated', StorageGroups: '4'},
        {Name: '/db/analytics', Type: 'Dedicated', StorageGroups: '8'},
    ]);
    await page.addInitScript(() =>
        localStorage.setItem(
            'myDatabasesTableSelectedColumns',
            JSON.stringify(['Name', 'groupsCount']),
        ),
    );
    await page.goto(databasesUrl + '&search=orders&databaseType=Shared');
    const type = page.getByRole('combobox', {name: 'Type', exact: true});
    const groupsColumn = page
        .locator('thead')
        .first()
        .getByRole('columnheader', {name: 'Storage groups', exact: true});
    await expect(groupsColumn).toBeVisible();
    const groupsIndex = Number(await groupsColumn.getAttribute('data-index'));
    const groupsTotal = page
        .locator('.data-table__sticky_footer')
        .getByRole('cell')
        .nth(groupsIndex);
    await expect(type).toContainText('All');
    await expect(groupsTotal).toHaveText('6');
    await type.click();
    await expect(page.getByRole('option')).toHaveText(['Serverless', 'Dedicated']);
    await page.getByRole('option', {name: 'Serverless', exact: true}).click();
    await expect(page).toHaveURL(/[?&]databaseType=Serverless(?:&|$)/);
    await expect(groupsTotal).toHaveText('2');
    await page.reload();
    await expect(type).toContainText('Serverless');
    await expect(page.getByRole('link', {name: 'orders-one', exact: true})).toBeVisible();
    await expect(page.getByText('Databases: 1 of 3', {exact: true})).toBeVisible();
    await type.click();
    await page.getByRole('option', {name: 'Dedicated', exact: true}).click();
    await expect(page.getByRole('link', {name: 'orders-two', exact: true})).toBeVisible();
    await expect(groupsTotal).toHaveText('4');
    await page.getByTestId('select-clear').click();
    await expect(type).toContainText('All');
    await expect(page).not.toHaveURL(/[?&]databaseType=/);
    await expect(page.getByText('Databases: 2 of 3', {exact: true})).toBeVisible();
    await expect(groupsTotal).toHaveText('6');
});

test('My databases restores cloud and cluster filters by ID and opens the matching database', async ({
    page,
}) => {
    await mockDatabases(page, cloudDatabases);
    await page.goto(databasesUrl + '&cluster=alpha');
    const cloud = page.getByRole('combobox', {name: 'Cloud', exact: true});
    await cloud.click();
    await expect(page.getByRole('option')).toHaveText(['cloud-a', 'cloud-b']);
    await page.getByRole('option', {name: 'cloud-b', exact: true}).click();
    await expect(page).toHaveURL(/[?&]cloudId=cloud-b(?:&|$)/);
    await page.reload();
    await expect(cloud).toContainText('cloud-b');
    await expect(page.getByText('Databases: 1 of 3', {exact: true})).toBeVisible();
    await expect(page.getByRole('link', {name: 'second', exact: true})).toHaveCount(0);
    await expect(page.getByRole('link', {name: 'third', exact: true})).toHaveCount(0);
    const first = page.getByRole('link', {name: 'first', exact: true});
    await expect(first).toBeVisible();
    const search = page.getByPlaceholder('Database name');
    await search.fill('first');
    await search.press('ArrowDown');
    const opened = page.waitForEvent('popup');
    await search.press('Enter');
    const database = await opened;
    await expect(database).toHaveURL(
        (url) =>
            url.searchParams.get('database') === '/db/first' &&
            url.searchParams.get('clusterName') === 'alpha',
    );
    await database.close();
    await search.fill('second');
    await expect(page.getByText('No such databases')).toBeVisible();
});

test('My databases resolves cloud names on open and searches by both name and ID', async ({
    page,
}) => {
    await mockDatabases(page, cloudDatabases);
    const calls: {ids: string[]; environment?: string}[] = [];
    let releaseNames!: () => void;
    const pending = new Promise<void>((resolve) => {
        releaseNames = resolve;
    });
    await page.exposeFunction(
        'resolveTestCloudNames',
        async (ids: string[], environment?: string) => {
            calls.push({ids, environment});
            await pending;
            return [{id: 'cloud-b', name: 'Production'}];
        },
    );
    await page.goto(databasesUrl + '&resolveCloudNames&cloudId=cloud-b');
    const cloud = page.getByRole('combobox', {name: 'Cloud', exact: true});
    await expect(cloud).toContainText('cloud-b');
    expect(calls).toHaveLength(0);
    await cloud.click();
    await expect(page.getByRole('listbox').locator('.g-loader')).toBeVisible();
    expect(calls).toEqual([{ids: ['cloud-a', 'cloud-b'], environment: 'env-a'}]);
    releaseNames();
    const production = page.getByRole('option', {name: 'Production', exact: true});
    await expect(production).toBeVisible();
    await expect(page.getByRole('option', {name: 'cloud-a', exact: true})).toBeVisible();
    const search = page.getByPlaceholder('Search by cloud name or ID');
    for (const query of ['prod', 'cloud-b']) {
        await search.fill(query);
        await expect(page.getByRole('option')).toHaveText(['Production']);
    }
    // A cloud that appears while the filter is closed is resolved when it is opened again
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    const fourth = {Name: '/db/fourth', Type: 'Dedicated', UserAttributes: {cloud_id: 'cloud-c'}};
    await page.route('**/meta/databases?*', (route) =>
        route.fulfill({json: {databases: [...cloudDatabases, fourth]}}),
    );
    await page.getByRole('button', {name: 'Refresh', exact: true}).click();
    await expect(page.getByText('Databases: 2 of 4', {exact: true})).toBeVisible();
    await expect(cloud).toContainText('Production');
    expect(calls).toHaveLength(1);
    await cloud.click();
    await expect.poll(() => calls.at(-1)?.ids).toEqual(['cloud-a', 'cloud-b', 'cloud-c']);
});

test('My databases keeps cloud IDs selectable after name resolution fails', async ({page}) => {
    await mockDatabases(page, cloudDatabases);
    let resolverCalls = 0;
    await page.exposeFunction('resolveTestCloudNames', () => {
        resolverCalls++;
        throw new Error('Cloud names unavailable');
    });
    await page.goto(databasesUrl + '&resolveCloudNames');
    await page.getByRole('combobox', {name: 'Cloud', exact: true}).click();
    await page.getByRole('option', {name: 'cloud-a', exact: true}).click();
    await expect(page.getByRole('link', {name: 'second', exact: true})).toBeVisible();
    await expect(page.getByText('Databases: 1 of 3', {exact: true})).toBeVisible();
    expect(resolverCalls).toBe(1);
});

test('My databases displays allocations from cluster presets and groups by CPU and memory', async ({
    page,
}) => {
    await mockDatabases(page, [
        {
            Name: '/db/provisioned',
            Type: 'Dedicated',
            Cluster: 'alpha',
            CoresUsed: 3,
            ControlPlane: {resource_preset_id: 'small', scale_policy: {fixed_scale: {size: 2}}},
            MemoryUsed: String(3 * 1024 ** 3),
        },
        {Name: '/db/legacy', Type: 'Dedicated', Cluster: 'beta', StorageAllocatedSize: '500'},
        {Name: '/db/shared-compute', Type: 'Serverless', Cluster: 'alpha', ControlPlane: {id: 's'}},
    ]);
    await page.route('**/meta/list_resource_presets*', (route) =>
        route.fulfill({json: {resource_presets: [{id: 'small', cores: '4', memory: '4'}]}}),
    );
    await page.goto(databasesUrl + '&groupBy=storage-quota');
    const header = page.locator('thead').first();
    const allocated = header.getByRole('columnheader', {
        name: 'Allocated physical resources',
        exact: true,
    });
    await expect(allocated).toHaveAttribute('colspan', '2');
    await expect(
        header.getByRole('columnheader', {name: 'State', exact: true}).locator('+ th'),
    ).toHaveText('Allocated physical resources');
    await expect(header.locator('tr').nth(1).locator('th')).toHaveText(['CPU', 'Memory']);
    await expect(header.getByText('YDB logical resources', {exact: true})).toHaveCount(0);
    const provisioned = page
        .getByRole('row')
        .filter({has: page.getByRole('link', {name: 'provisioned', exact: true})});
    for (const value of ['8', '9 GB']) {
        await expect(provisioned.getByRole('cell', {name: value, exact: true})).toBeVisible();
    }
    const totals = page.locator('.data-table__sticky_footer').getByRole('row');
    await expect(totals.getByRole('cell', {name: '≥ 8', exact: true})).toBeVisible();
    await expect(totals.getByRole('cell', {name: '≥ 9 GB', exact: true})).toBeVisible();
    // Titles of column groups fit into the columns settings
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    for (const title of ['Allocated physical resources', 'YDB logical resources']) {
        const item = page.locator('.g-popup').getByText(title, {exact: true});
        await expect(item).toBeVisible();
        expect(await item.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
    await page.keyboard.press('Escape');
    const groupBy = page.getByRole('combobox', {name: /Group by/});
    await groupBy.click();
    await expect(page.getByRole('option')).toHaveText([
        'CPU used / allocated',
        'Memory used / allocated',
    ]);
    await page.getByRole('option', {name: 'CPU used / allocated'}).click();
    await expect(page).toHaveURL(/[?&]groupBy=cpu(?:&|$)/);
    await expect(page.getByRole('button', {name: /Insufficient data/})).toBeVisible();
    // A serverless database on shared compute is not a database with unknown allocation
    await expect(page.getByRole('button', {name: /No allocated resources/})).toBeVisible();
    await page.getByRole('button', {name: /<50%/}).click();
    await expect(provisioned).toBeVisible();
    await expect(totals.getByRole('cell', {name: '8', exact: true})).toBeVisible();
    await page.getByRole('button', {name: /Insufficient data/}).click();
    await expect(totals).toHaveCount(2);
    await expect(totals.nth(1).getByText('—', {exact: true})).toHaveCount(2);
    await expect(allocated).toHaveAttribute('colspan', '2');
    await groupBy.click();
    await page.getByRole('option', {name: 'Memory used / allocated'}).click();
    const lowMemory = page.getByRole('button', {name: /<50%/});
    await expect(lowMemory).toHaveAttribute('aria-expanded', 'false');
    await lowMemory.click();
    await expect(provisioned).toBeVisible();
    await page.getByPlaceholder('Database name').fill('legacy');
    await expect(page.getByRole('button', {name: /<50%/})).toHaveCount(0);
    await expect(groupBy).toContainText('Memory used / allocated');
});

test('My databases asks for the presets restricted to the cloud of a database', async ({page}) => {
    const twoSlots = {scale_policy: {fixed_scale: {size: 2}}};
    await mockDatabases(page, [
        {
            Name: '/db/common',
            Type: 'Dedicated',
            Cluster: 'alpha',
            UserAttributes: {cloud_id: 'cloud-0'},
            ControlPlane: {resource_preset_id: 'small', ...twoSlots},
        },
        {
            Name: '/db/restricted',
            Type: 'Dedicated',
            Cluster: 'alpha',
            UserAttributes: {cloud_id: 'cloud-1'},
            ControlPlane: {resource_preset_id: 'small-m4', ...twoSlots},
        },
    ]);
    const requests: unknown[] = [];
    await page.route('**/meta/list_resource_presets*', (route) => {
        const request = route.request().postDataJSON();
        requests.push(request);
        // Control Plane lists a restricted preset only for the clouds it is allowed for
        const presets = [{id: 'small', cores: '2', memory: '4'}];
        if (request.cloud_id === 'cloud-1') {
            presets.push({id: 'small-m4', cores: '8', memory: '4'});
        }
        return route.fulfill({json: {resource_presets: presets}});
    });
    await page.goto(databasesUrl);
    const allocatedCores = (database: string, cores: string) =>
        page
            .getByRole('row')
            .filter({has: page.getByRole('link', {name: database, exact: true})})
            .getByRole('cell', {name: cores, exact: true});
    await expect(allocatedCores('common', '4')).toBeVisible();
    await expect(allocatedCores('restricted', '16')).toBeVisible();
    // The cloud of a database with a common preset is not asked about
    expect(requests).toEqual([
        {cluster_name: 'alpha'},
        {cluster_name: 'alpha', cloud_id: 'cloud-1'},
    ]);
});

test('My databases hides allocated resources when meta cannot list resource presets', async ({
    page,
}) => {
    await mockDatabases(
        page,
        [
            {
                Name: '/db/provisioned',
                Type: 'Dedicated',
                Cluster: 'alpha',
                CoresUsed: 3,
                ControlPlane: {resource_preset_id: 'small', scale_policy: {fixed_scale: {size: 2}}},
            },
        ],
        {hasOperationsCapability: false},
    );
    let presetRequests = 0;
    await page.route('**/meta/list_resource_presets*', (route) => {
        presetRequests++;
        return route.fulfill({json: {resource_presets: [{id: 'small', cores: '4', memory: '4'}]}});
    });
    await page.goto(databasesUrl + '&groupBy=cpu');
    await expect(page.getByRole('link', {name: 'provisioned', exact: true})).toBeVisible();
    const header = page.locator('thead').first();
    await expect(header.getByText('Allocated physical resources', {exact: true})).toHaveCount(0);
    await expect(page.getByRole('combobox', {name: /Group by/})).toHaveCount(0);
    await expect(page.getByRole('button', {name: /Insufficient data/})).toHaveCount(0);
    expect(presetRequests).toBe(0);
});

test('My databases sorts storage group counts and hides empty headers after reload', async ({
    page,
}) => {
    await mockDatabases(
        page,
        [10, 2, 100].map((used) => ({
            Name: '/db/usage-' + used,
            Type: 'Dedicated',
            ControlPlane: {id: 'id-' + used},
            StorageGroups: String(used),
        })),
    );
    await page.addInitScript(() => {
        const key = 'myDatabasesTableSelectedColumns';
        if (!localStorage.getItem(key)) {
            localStorage.setItem(key, JSON.stringify(['Name', 'groupsCount']));
        }
    });
    await page.goto(databasesUrl);
    const header = page.locator('thead').first();
    const allocated = header.getByRole('columnheader', {
        name: 'YDB logical resources',
        exact: true,
    });
    await expect(allocated).toHaveAttribute('colspan', '1');
    await expect(header.locator('tr').nth(1)).toHaveText('Storage groups');
    const values = page.locator('.data-table__box tbody tr td:nth-child(2)');
    await expect(values).toHaveCount(3);
    await header.getByText('Storage groups', {exact: true}).click();
    await expect(values).toHaveText(['100', '10', '2']);
    await header.getByText('Storage groups', {exact: true}).click();
    await expect(values).toHaveText(['2', '10', '100']);
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    await page.locator('.g-popup').getByText('YDB logical resources', {exact: true}).click();
    await page.reload();
    await expect(header.getByText('Storage groups', {exact: true})).toHaveCount(0);
    await expect(allocated).toHaveCount(0);
    await expect(page.locator('.data-table__sticky_footer')).toHaveCount(0);
    await expect(header.locator('tr')).toHaveCount(1);
});

test('My databases pins allocated totals while scrolling and recalculates them after search', async ({
    page,
}) => {
    await mockDatabases(
        page,
        Array.from({length: 80}, (_, index) => ({
            Name: '/db/item-' + index,
            Type: 'Dedicated',
            Cluster: 'alpha',
            ControlPlane: {
                id: 'id-' + index,
                resource_preset_id: 'small',
                scale_policy: {fixed_scale: {size: 1}},
            },
            StorageGroups: index === 0 ? '0' : '2',
            NodeIds: [index],
        })),
    );
    await page.route('**/meta/list_resource_presets*', (route) =>
        route.fulfill({json: {resource_presets: [{id: 'small', cores: '2', memory: '4'}]}}),
    );
    await page.addInitScript(() =>
        localStorage.setItem(
            'myDatabasesTableSelectedColumns',
            JSON.stringify([
                'Name',
                'allocatedCpuCores',
                'allocatedMemory',
                'nodesCount',
                'groupsCount',
            ]),
        ),
    );
    await page.goto(databasesUrl);
    const footer = page.locator('.data-table__sticky_footer');
    const cells = footer.getByRole('cell');
    await expect(cells).toHaveText(['Total', '160', '344 GB', '80', '158']);
    await expect(footer).toBeInViewport();
    const footerTop = () => footer.evaluate((node) => node.getBoundingClientRect().top);
    const top = await footerTop();
    const scroller = await footer.evaluateHandle((node) => {
        for (let el = node.parentElement; el; el = el.parentElement) {
            if (
                el.scrollHeight > el.clientHeight &&
                /auto|scroll/.test(getComputedStyle(el).overflowY)
            ) {
                return el;
            }
        }
        return document.scrollingElement ?? document.documentElement;
    });
    await scroller.evaluate((node) => {
        node.scrollTo({top: 480});
    });
    await expect.poll(() => scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(300);
    await expect.poll(async () => Math.abs((await footerTop()) - top)).toBeLessThan(2);
    const search = page.getByPlaceholder('Database name');
    // The totals are not a row to pick: no highlight under the pointer
    const totalsRow = footer.getByRole('row');
    const totalsColor = () => totalsRow.evaluate((node) => getComputedStyle(node).backgroundColor);
    const idleColor = await totalsColor();
    await totalsRow.hover();
    await page.waitForTimeout(300);
    expect(await totalsColor()).toBe(idleColor);
    await page.mouse.move(0, 0);
    await search.fill('item-79');
    await expect(cells).toHaveText(['Total', '2', '4 GB', '1', '2']);
    await search.fill('absent');
    await expect(footer).toHaveCount(0);
});

test('My databases keeps a row selected from the keyboard visible between groups', async ({
    page,
}) => {
    await mockDatabases(
        page,
        Array.from({length: 30}, (_, index) => ({
            Name: '/db/item-' + index,
            Type: 'Dedicated',
            Cluster: 'alpha',
            // 10%, 60% and 95% of the two allocated cores: three groups of ten databases
            CoresUsed: [0.2, 1.2, 1.9][index % 3],
            ControlPlane: {
                id: 'id-' + index,
                resource_preset_id: 'small',
                scale_policy: {fixed_scale: {size: 1}},
            },
        })),
    );
    await page.route('**/meta/list_resource_presets*', (route) =>
        route.fulfill({json: {resource_presets: [{id: 'small', cores: '2', memory: '4'}]}}),
    );
    await page.goto(databasesUrl + '&groupBy=cpu');
    const groups = page.getByRole('button', {name: /%/});
    await expect(groups).toHaveCount(3);
    for (const group of await groups.all()) {
        await group.click();
    }
    // A pointer resting over the table takes the selection over when rows move under it
    await page.mouse.move(0, 0);
    // How much of the selected row lies under the sticky head or the pinned totals of its table
    const covered = () =>
        page.evaluate(() => {
            const row = document.querySelector('.ydb-keyboard-focused-row');
            const table = row?.closest('.ydb-resizeable-data-table');
            if (!row || !table) {
                return undefined;
            }
            const edge = (part: string) =>
                table.querySelector(`.data-table__sticky_${part}`)?.getBoundingClientRect();
            const {top, bottom} = row.getBoundingClientRect();
            const head = edge('head');
            const totals = edge('footer');
            return Math.max(0, head ? head.bottom - top : 0, totals ? bottom - totals.top : 0);
        });
    const search = page.getByPlaceholder('Database name');
    await search.focus();
    // Down across one group boundary, then up across two
    for (const [key, steps] of [
        ['ArrowDown', 15],
        ['ArrowUp', 28],
    ] as const) {
        for (let step = 0; step < steps; step++) {
            await search.press(key);
            // A sticky head always lies 1px over the first row, and positions are fractional
            await expect.poll(covered, {message: `${key} ${step}`}).toBeLessThan(2);
        }
    }
});

const creatingDatabase: TransitioningTenant = {
    Cluster: 'alpha',
    Id: 'creating-id',
    Type: 'Serverless',
    ControlPlane: {id: 'creating-id', name: 'Pending database', status: 'PROVISIONING'},
};

async function mockDatabaseTransitions(page: Page, response: MetaTenants) {
    await mockApi(page, {});
    await page.route(/\/meta\/(?:cp_)?databases(?:\?|$)/, (route) => {
        const {searchParams} = new URL(route.request().url());
        return route.fulfill({
            json:
                searchParams.get('include_transitions') === '1'
                    ? response
                    : {databases: response.databases},
        });
    });
}

function transitionRow(page: Page, name: string) {
    return page.getByRole('row').filter({has: page.getByText(name, {exact: true})});
}

test('My databases keeps available rows and updates partial Meta warnings on refresh', async ({
    page,
}) => {
    const response: MetaTenants = {
        databases: [],
        transitioning_databases: [creatingDatabase],
        errors: {viewer: 'Viewer unavailable'},
    };
    await mockDatabaseTransitions(page, response);
    await page.goto(databasesUrl);

    const warning = page.getByTestId('data-issues-alert');
    const refresh = page.getByRole('button', {name: 'Refresh', exact: true});
    await expect(transitionRow(page, 'Pending database').getByText('Provisioning')).toBeVisible();
    await expect(warning).toContainText('Viewer unavailable');

    response.databases = [{Cluster: 'alpha', Id: 'live-id', Name: '/Root/live', Type: 'Dedicated'}];
    response.transitioning_databases = [];
    response.errors = {control_plane: 'Control plane unavailable'};
    await refresh.click();
    await expect(page.getByRole('link', {name: 'live', exact: true})).toBeVisible();
    await expect(warning).toContainText('Control plane unavailable');
    await expect(warning).not.toContainText('Viewer unavailable');

    delete response.errors;
    await refresh.click();
    await expect(warning).toHaveCount(0);
    await expect(page.getByRole('link', {name: 'live', exact: true})).toBeVisible();
});

for (const sort of ['unsorted', 'by state']) {
    test(`My databases keeps keyboard selection after provisioning on refresh (${sort})`, async ({
        page,
    }) => {
        const zulu: TTenant = {
            Cluster: 'alpha',
            Id: 'zulu-id',
            Name: '/Root/zulu',
            Type: 'Dedicated',
            State: State.RUNNING,
            ControlPlane: {id: 'zulu-id', name: 'Zulu'},
        };
        const response: MetaTenants = {
            databases: [zulu],
            transitioning_databases: [creatingDatabase],
        };
        await mockDatabaseTransitions(page, response);
        await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '1000'));
        await page.goto(databasesUrl);

        const pending = transitionRow(page, 'Pending database');
        await expect(pending.getByText('Provisioning')).toBeVisible();
        if (sort === 'by state') {
            await page.getByRole('columnheader', {name: 'State', exact: true}).first().click();
        }
        await page.mouse.move(0, 0);
        const search = page.getByPlaceholder('Database name');
        await search.press(sort === 'by state' ? 'ArrowUp' : 'ArrowDown');
        await expect(pending).toHaveClass(/ydb-keyboard-focused-row/);

        const ready: TTenant = {
            Cluster: creatingDatabase.Cluster,
            Id: 'viewer-id',
            Name: '/Root/pending',
            Type: creatingDatabase.Type,
            State: State.RUNNING,
            ControlPlane: {...creatingDatabase.ControlPlane, status: 'RUNNING'},
        };
        response.databases = sort === 'by state' ? [zulu, ready] : [ready, zulu];
        response.transitioning_databases = [];
        await expect(pending.getByText('Running')).toBeVisible();
        await expect(pending).toHaveClass(/ydb-keyboard-focused-row/);
    });
}

test('My databases sorts by displayed name before and after provisioning', async ({page}) => {
    const alpha: TTenant = {
        Cluster: 'alpha',
        Id: 'alpha-id',
        Name: '/Root/alpha',
        Type: 'Dedicated',
        ControlPlane: {id: 'alpha-id', name: 'Alpha'},
    };
    const zulu: TTenant = {
        Cluster: 'alpha',
        Id: 'zulu-id',
        Name: '/Root/zulu',
        Type: 'Dedicated',
        ControlPlane: {id: 'zulu-id', name: 'Zulu'},
    };
    const response: MetaTenants = {
        databases: [zulu],
        transitioning_databases: [
            {
                Cluster: 'alpha',
                Id: 'alpha-id',
                Type: 'Dedicated',
                ControlPlane: {id: 'alpha-id', name: 'Alpha', status: 'PROVISIONING'},
            },
        ],
    };
    await mockDatabaseTransitions(page, response);
    const header = page.locator('thead').first().getByRole('columnheader', {name: 'Database'});
    const rows = page.getByRole('row').filter({hasText: /Alpha|Zulu/});
    const sortAscending = async () => {
        await header.click();
        await header.click();
        await expect(rows).toHaveText([/Alpha/, /Zulu/]);
    };

    await page.goto(databasesUrl);
    await expect(transitionRow(page, 'Alpha').getByText('Provisioning')).toBeVisible();
    await sortAscending();

    response.databases = [zulu, alpha];
    response.transitioning_databases = [];
    await page.reload();
    await expect(transitionRow(page, 'Alpha').getByRole('link', {name: 'Alpha'})).toBeVisible();
    await sortAscending();
});

test('My databases overlays confirmed deletion and groups databases without runtime metrics', async ({
    page,
}) => {
    const deleting: TransitioningTenant = {
        Cluster: 'alpha',
        Id: 'deleting-id',
        Name: '/db/live',
        Type: 'Dedicated',
        ViewerName: '/db/live',
        ControlPlane: {id: 'deleting-id', name: 'Live database', status: 'DELETING'},
    };
    await mockDatabaseTransitions(page, {
        databases: [
            {
                Cluster: deleting.Cluster,
                Id: deleting.Id,
                Name: deleting.Name,
                Type: deleting.Type,
                State: State.RUNNING,
                CoresUsed: 1,
                ControlPlane: {
                    ...deleting.ControlPlane,
                    status: 'RUNNING',
                    resource_preset_id: 'small',
                    scale_policy: {fixed_scale: {size: 1}},
                },
            },
        ],
        transitioning_databases: [creatingDatabase, deleting],
    });
    await page.route('**/meta/list_resource_presets*', (route) =>
        route.fulfill({json: {resource_presets: [{id: 'small', cores: '4', memory: '4'}]}}),
    );
    await page.goto(databasesUrl);
    const existing = transitionRow(page, 'Live database');
    await expect(existing).toHaveCount(1);
    await expect(existing.getByRole('link', {name: 'Live database'})).toBeVisible();
    await expect(existing.getByText('Deleting', {exact: true})).toBeVisible();
    const creating = transitionRow(page, 'Pending database');
    await expect(creating.getByText('Provisioning', {exact: true})).toBeVisible();
    await expect(creating.getByRole('link')).toHaveCount(0);
    await expect(creating.getByRole('button')).toHaveCount(0);
    const totals = page.locator('.data-table__sticky_footer');
    await expect(totals.getByRole('cell', {name: '4', exact: true})).toBeVisible();
    await expect(totals.getByText(/≥/)).toHaveCount(0);

    await page.getByRole('combobox', {name: /Group by/}).click();
    await page.getByRole('option', {name: 'CPU used / allocated'}).click();
    const unknown = page.getByRole('button', {name: /Insufficient data/});
    await expect(unknown).toContainText('Databases: 1');
    await unknown.click();
    await expect(creating.getByText('Provisioning', {exact: true})).toBeVisible();
    await expect(creating.getByRole('link')).toHaveCount(0);
    await expect(creating.getByRole('button')).toHaveCount(0);
    await expect(creating.getByText('—', {exact: true}).first()).toBeVisible();
    await expect(totals.getByText('—', {exact: true}).first()).toBeVisible();
    await expect(totals.getByRole('button')).toHaveCount(0);
    await expect(totals.getByRole('link')).toHaveCount(0);
});

test('Cluster databases keeps its sole Viewer domain alongside transitions', async ({page}) => {
    await mockDatabaseTransitions(page, {
        databases: [{Cluster: 'alpha', Name: '/Root', Type: 'Domain'}],
        transitioning_databases: [
            creatingDatabase,
            {
                Cluster: 'alpha',
                Id: 'shared-deleting-id',
                Type: 'Shared',
                ControlPlane: {
                    id: 'shared-deleting-id',
                    name: 'Removing shared',
                    status: 'DELETING',
                },
            },
        ],
    });
    await page.route('**/meta/db_clusters?*', (route) =>
        route.fulfill({json: {clusters: [{name: 'alpha', settings: {use_meta_proxy: false}}]}}),
    );
    await page.route('**/viewer/json/nodelist*', (route) => route.fulfill({json: []}));
    const legacyRequest = page.waitForRequest((request) => {
        const {pathname, searchParams} = new URL(request.url());
        return (
            pathname.endsWith('/meta/cp_databases') &&
            searchParams.get('include_transitions') === '1'
        );
    });
    await page.goto('/cluster/databases?clusterName=alpha');
    await legacyRequest;
    await expect(page.getByRole('link', {name: 'Root', exact: true})).toBeVisible();
    for (const [name, status] of [
        ['Pending database', 'Provisioning'],
        ['Removing shared', 'Deleting'],
    ]) {
        const row = transitionRow(page, name);
        await expect(row.getByText(status, {exact: true})).toBeVisible();
        await expect(row.getByRole('link')).toHaveCount(0);
        await expect(row.getByRole('button')).toHaveCount(0);
        await expect(row.getByText('—', {exact: true}).first()).toBeVisible();
    }
});

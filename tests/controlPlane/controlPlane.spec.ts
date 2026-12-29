import {expect, test} from '@playwright/test';
import type {Page, Route} from '@playwright/test';

import {EFlag} from '../../src/types/api/enums';
import type {MetaTenants, TransitioningTenant} from '../../src/types/api/meta';
import type {TTenant} from '../../src/types/api/tenant';
import {State} from '../../src/types/api/tenant';
import type {DescribeTopicResult} from '../../src/types/api/topic';

interface MockOptions {
    hasCp?: boolean;
    hasOperationsCapability?: boolean;
    distinctCpIds?: boolean;
    cpStatus?: number;
    nextPageError?: {active: boolean};
}

async function mockApi(
    page: Page,
    {hasCp = true, hasOperationsCapability = true, distinctCpIds}: MockOptions,
) {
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
                        : {'/meta/list_operations': 1},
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

test("opens the host's Replications tab", async ({page}) => {
    await mockApi(page, {hasCp: false});
    const databasePage = 'database';
    const path = `/database?database=/db&clusterName=scope-a&databasePage=${databasePage}`;
    const link = page.locator('a[data-tab="replications"]');

    await page.goto(path + '&diagnosticsTab=replications');
    await expect(page.getByRole('tab', {name: 'Overview', selected: true})).toBeVisible({
        timeout: 20000,
    });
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

async function mockDescribe(page: Page, pathPrefix: string, pathType: string) {
    await page.route(/\/describe\?/, (route) => {
        const path = new URL(route.request().url()).searchParams.get('path');
        if (!path?.startsWith(pathPrefix)) {
            return route.fallback();
        }
        return route.fulfill({
            json: {
                Path: path,
                PathDescription: {
                    Self: {Name: path.split('/').pop(), PathType: pathType},
                },
            },
        });
    });
}

async function mockStreamingQuery(page: Page) {
    await mockApi(page, {});
    await mockDescribe(page, '/db/queries/', 'EPathTypeStreamingQuery');
    const path = '/db/queries/orders';
    const url = `/env-a/database?database=/db&clusterName=scope-a&databasePage=diagnostics&schema=${path}`;
    const dashboard = page.getByTestId('streaming-query-monitoring');
    return {
        path,
        url,
        dashboard,
        dashboardProps: () => dashboard.evaluate((node) => JSON.parse(node.textContent || '{}')),
    };
}

test('streaming query monitoring requires its own renderer and follows the selected query', async ({
    page,
}) => {
    const {url, path, dashboardProps} = await mockStreamingQuery(page);
    const tab = page.locator('a[data-tab="streamingQueryMonitoring"]');
    await page.goto(url + '&topicMonitoringFixture&diagnosticsTab=streamingQueryMonitoring');
    await expect(page.locator('a[data-tab="computationGraph"]')).toBeVisible();
    await expect(tab).toHaveCount(0);
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('diagnosticsTab') === 'overview',
    );

    const enabled = url + '&streamingQueryMonitoringFixture';
    await page.goto(enabled + '&diagnosticsTab=describe');
    await tab.click();
    await expect(page).toHaveURL(
        (current) =>
            current.searchParams.get('databasePage') === 'diagnostics' &&
            current.searchParams.get('diagnosticsTab') === 'streamingQueryMonitoring',
    );
    const query = {
        environment: 'env-a',
        clusterName: 'scope-a',
        database: '/db',
        databaseFullPath: '/db',
        path,
    };
    await expect.poll(dashboardProps).toEqual(query);

    const next = enabled.replace('scope-a', 'scope-b').replace('/orders', '/invoices');
    await page.evaluate(
        (target) => window.controlPlaneTest.navigate(target),
        next + '&diagnosticsTab=streamingQueryMonitoring&backend=/other-backend',
    );
    await expect.poll(dashboardProps).toEqual({
        ...query,
        clusterName: 'scope-b',
        backend: '/other-backend',
        path: '/db/queries/invoices',
    });
});

test('streaming query monitoring keeps a deep link while resolving the database ID', async ({
    page,
}) => {
    const {url, path, dashboard, dashboardProps} = await mockStreamingQuery(page);
    let available = false;
    await page.route(/\/meta\/databases\?/, (route) =>
        available
            ? route.fulfill({json: {databases: [{Id: 'cp-id', Name: '/db', Type: 'Dedicated'}]}})
            : route.fulfill({status: 503}),
    );
    await page.goto(
        url.replace('database=/db', 'database=cp-id') +
            '&streamingQueryMonitoringFixture&diagnosticsTab=streamingQueryMonitoring',
    );
    await expect(
        page.getByText('Database information is not available', {exact: true}),
    ).toBeVisible();
    await expect(dashboard).toHaveCount(0);
    available = true;
    await page.getByRole('button', {name: 'Refresh', exact: true}).click();
    await expect
        .poll(dashboardProps)
        .toMatchObject({database: 'cp-id', databaseFullPath: '/db', path});
    await expect(page.getByRole('tab', {name: 'Monitoring', selected: true})).toBeVisible();
    await expect(page).toHaveURL(
        (current) => current.searchParams.get('diagnosticsTab') === 'streamingQueryMonitoring',
    );
});

async function mockTopic(page: Page) {
    await mockApi(page, {});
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
    await mockDescribe(page, '/db/events/', 'EPathTypePersQueueGroup');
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

test('topic monitoring is available only with a host renderer', async ({page}) => {
    const {open, topic, url, select, dashboardProps, describeTopic} = await mockTopic(page);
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

test('My databases restores saved flat columns and ignores unavailable column IDs', async ({
    page,
}) => {
    await mockApi(page, {});
    await page.addInitScript(() =>
        localStorage.setItem(
            'myDatabasesTableSelectedColumns',
            JSON.stringify(['Name', 'allocatedMemory', 'storage']),
        ),
    );
    await page.goto(databasesUrl);
    const header = page.locator('thead').first();
    await expect(header.getByRole('columnheader')).toHaveText(['Database', 'Storage']);
    await page.getByRole('button', {name: /^\d+\/\d+$/}).click();
    const settings = page.locator('.g-popup');
    await expect(settings.getByText('Groups', {exact: true})).toBeVisible();
    await expect(settings.getByText('Nodes', {exact: true})).toBeVisible();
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

test('a custom Databases view filters, refreshes and opens databases without the default table', async ({
    page,
}) => {
    const databases: TTenant[] = [
        {Name: '/db/orders-one', Cluster: 'alpha', Type: 'Serverless'},
        {Name: '/db/orders-two', Cluster: 'beta', Type: 'Dedicated'},
        {Name: '/db/orders-three', Cluster: 'beta', Type: 'Serverless'},
        {Name: '/db/analytics', Cluster: 'beta', Type: 'Serverless'},
    ];
    await mockDatabases(page, databases);
    await page.goto(databasesUrl + '&databasesViewFixture&project=north');

    const view = page.getByRole('region', {name: 'Database list'});
    const items = view.getByRole('listitem');
    const search = view.getByPlaceholder('Database name');
    await expect(view.getByRole('status')).toHaveText('env-a: 4 of 4');
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(view.getByRole('combobox')).toHaveCount(0);

    const preset = view.getByRole('button', {name: 'Serverless in beta'});
    await preset.click();
    await expect(items).toHaveCount(2);
    await search.fill('orders');
    await expect(items).toHaveText(['/db/orders-three']);
    await expect(view.getByRole('status')).toHaveText('env-a: 1 of 4');
    await expect(page).toHaveURL(
        ({searchParams}) =>
            searchParams.get('cluster') === 'beta' &&
            searchParams.get('databaseType') === 'Serverless' &&
            searchParams.get('search') === 'orders' &&
            searchParams.get('project') === 'north',
    );

    await page.reload();
    await expect(search).toHaveValue('orders');
    await expect(preset).toHaveAttribute('aria-pressed', 'true');
    await expect(items).toHaveText(['/db/orders-three']);
    databases.push({Name: '/db/orders-new', Cluster: 'beta', Type: 'Serverless'});
    await page.getByRole('button', {name: 'Refresh', exact: true}).click();
    await expect(view.getByRole('status')).toHaveText('env-a: 2 of 5');
    await view.getByRole('button', {name: 'Reset filters'}).click();
    await expect(search).toHaveValue('');
    await expect(preset).toHaveAttribute('aria-pressed', 'false');
    await expect(items).toHaveCount(5);
    await expect(page).toHaveURL(
        ({searchParams}) =>
            !searchParams.has('cluster') &&
            !searchParams.has('databaseType') &&
            !searchParams.has('search') &&
            searchParams.get('project') === 'north',
    );

    const opened = page.waitForEvent('popup');
    await view.getByRole('button', {name: '/db/orders-new'}).click();
    const database = await opened;
    await expect(database).toHaveURL(
        ({searchParams}) =>
            searchParams.get('database') === '/db/orders-new' &&
            searchParams.get('clusterName') === 'beta',
    );
    await database.close();
});

test('a custom Databases view combines standard columns with a required host field', async ({
    page,
}) => {
    await mockDatabases(page, [{Name: '/db/orders', Type: 'Dedicated', Cluster: 'alpha'}]);
    await page.goto(databasesUrl + '&extendedTableFixture');
    const row = transitionRow(page, 'orders');
    await expect(row.getByRole('link', {name: 'orders'})).toBeVisible();
    await expect(row.getByText('Level 3', {exact: true})).toBeVisible();
});

test.describe('Keyboard selection on database refresh', () => {
    async function selectSales(page: Page, databases: TTenant[], grouped = true) {
        await page.clock.install();
        await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '15000'));
        await mockDatabases(page, databases);
        await page.goto(databasesUrl + (grouped ? '&groupedTableFixture' : ''));
        const search = page.getByPlaceholder('Database name');
        const focused = page.locator('.ydb-keyboard-focused-row');
        await expect(page.getByRole('link', {name: 'sales', exact: true})).toBeVisible();
        await page.mouse.move(0, 0);
        await search.press('ArrowUp');
        await expect(focused).toContainText('sales');
        await page.evaluate(() => {
            window.open = (url) => {
                document.body.dataset.openedDatabase = String(url);
                return null;
            };
        });
        return {search, focused};
    }

    const sales: TTenant = {
        Name: '/db/sales',
        Id: 'sales-id',
        Type: 'Dedicated',
        Cluster: 'beta',
        CoresUsed: 2,
    };
    const orders: TTenant = {
        Name: '/db/orders',
        Type: 'Dedicated',
        Cluster: 'alpha',
        CoresUsed: 0.5,
    };

    for (const keepSource of [true, false]) {
        const source = keepSource ? 'stays open' : 'disappears';
        test(`Moving a database clears selection when its original group ${source}`, async ({
            page,
        }) => {
            const databases = [sales, orders];
            if (keepSource) {
                databases.push({...orders, CoresUsed: 2, Name: '/db/reports'});
            }
            const {search, focused} = await selectSales(page, databases);
            databases[0] = {...sales, CoresUsed: 0.5};
            await page.clock.fastForward(15000);
            await expect(page.getByRole('button', {name: /Idle.*2/})).toBeVisible();
            await expect(focused).toHaveCount(0);
            await search.press('Enter');
            await expect(page.locator('body')).not.toHaveAttribute('data-opened-database');

            // Returning to the original group must not revive the lost selection.
            databases[0] = sales;
            await page.clock.fastForward(15000);
            await expect(page.getByRole('button', {name: /Idle.*1/})).toBeVisible();
            await expect(focused).toHaveCount(0);
            await search.press('Enter');
            await expect(page.locator('body')).not.toHaveAttribute('data-opened-database');
            await search.press('ArrowUp');
            await expect(focused).toContainText('sales');
            await search.press('Enter');
            await expect(page.locator('body')).toHaveAttribute('data-opened-database', /sales/);
        });
    }

    test('Reordering within a group keeps the selection and a new search resets it', async ({
        page,
    }) => {
        const databases = [sales, {...orders, CoresUsed: 2}];
        const {search, focused} = await selectSales(page, databases);
        databases.reverse();
        await page.clock.fastForward(15000);
        await expect(page.getByRole('link', {name: /^(orders|sales)$/}).first()).toHaveText(
            'orders',
        );
        await expect(focused).toContainText('sales');
        await search.press('Enter');
        await expect(page.locator('body')).toHaveAttribute('data-opened-database', /sales/);
        databases.pop();
        await page.clock.fastForward(15000);
        await expect(focused).toHaveCount(0);
        await search.fill('orders');
        await expect(page).toHaveURL(/[?&]search=orders/);
        await search.press('Enter');
        await expect(page.locator('body')).toHaveAttribute('data-opened-database', /orders/);
    });

    for (const empty of [false, true]) {
        const transition = empty ? 'after an empty response' : 'in one refresh';
        test(`Enter ignores a replacement in a flat list ${transition}`, async ({page}) => {
            const databases = [sales];
            const {search, focused} = await selectSales(page, databases, false);
            if (empty) {
                databases.pop();
                await page.clock.fastForward(15000);
                await expect(page.getByRole('link', {name: 'sales', exact: true})).toHaveCount(0);
            }
            databases[0] = orders;
            await page.clock.fastForward(15000);
            await expect(page.getByRole('link', {name: 'orders', exact: true})).toBeVisible();
            await expect(focused).toHaveCount(0);
            await search.press('Enter');
            await expect(page.locator('body')).not.toHaveAttribute('data-opened-database');
            await search.press('ArrowDown');
            await expect(focused).toContainText('orders');
            await search.press('Enter');
            await expect(page.locator('body')).toHaveAttribute('data-opened-database', /orders/);
        });
    }
});

const healthcheckListUrl = databasesUrl + '&databasesViewFixture&healthcheckFixture';
const ordersDatabase: TTenant = {
    Name: '/db/orders',
    Id: 'db-id-1',
    Cluster: 'alpha',
    Type: 'Dedicated',
};

test('a custom list waits for current cluster settings before offering healthcheck', async ({
    page,
}) => {
    await mockDatabases(page, [ordersDatabase]);
    const check = page.getByRole('button', {name: 'Check /db/orders'});
    for (const cluster of ['alpha', 'beta']) {
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
            release = resolve;
        });
        const path = healthcheckListUrl + '&clusterName=' + cluster;
        const requestPath = '**/meta/db_clusters?*name=' + cluster + '*';
        await page.route(requestPath, async (route) => {
            await pending;
            await route.fulfill({
                json: {clusters: [{name: cluster, settings: {use_meta_proxy: true}}]},
            });
        });
        try {
            const request = page.waitForRequest(requestPath);
            if (cluster === 'alpha') {
                await page.goto(path);
            } else {
                await page.evaluate((url) => window.controlPlaneTest.navigate(url), path);
            }
            await request;
            await expect(page.getByRole('button', {name: '/db/orders', exact: true})).toBeVisible();
            await expect(check).toHaveCount(0);
        } finally {
            release();
        }
        await expect(check).toBeVisible();
    }
});

test('a custom table waits for cluster settings before linking to a database', async ({page}) => {
    await mockDatabases(page, [
        {...ordersDatabase, Id: 'cp-orders', ControlPlane: {id: 'cp-orders'}},
    ]);
    const settings = Promise.withResolvers<void>();
    await page.route('**/meta/db_clusters?*name=alpha*', async (route) => {
        await settings.promise;
        await route.fulfill({
            json: {clusters: [{name: 'alpha', settings: {use_database_id: false}}]},
        });
    });
    const row = transitionRow(page, 'orders');
    try {
        await page.goto(
            databasesUrl + '&extendedTableFixture&healthcheckFixture&clusterName=alpha',
        );
        await expect(row.getByText('Level 3')).toBeVisible();
        await expect(row.getByRole('link')).toHaveCount(0);
    } finally {
        settings.resolve();
    }
    await expect(row.getByRole('link', {name: 'orders'})).toHaveAttribute(
        'href',
        /database=%2Fdb%2Forders/,
    );
});

test('My databases opens the right healthcheck for rows with empty IDs', async ({page}) => {
    await mockDatabases(page, [
        {...ordersDatabase, Id: '', Name: '/db/first'},
        {...ordersDatabase, Id: '', Name: '/db/second', KnownIds: ['shared']},
        {...ordersDatabase, Id: 'shared', Name: '/db/shared', Type: 'Shared'},
    ]);
    await page.goto(healthcheckListUrl);
    const request = page.waitForRequest('**/viewer/json/healthcheck?*');
    await page.getByRole('button', {name: 'Check /db/second'}).click();
    expect(new URL((await request).url()).searchParams.get('database')).toBe('/db/second');
    const drawer = page.getByTestId('database-list-healthcheck-details');
    await expect(drawer).toContainText('/db/second');
    await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
});

const viewerOrders = {...ordersDatabase, Id: 'viewer-orders', Overall: EFlag.Green};
const metaOrders = {
    ...viewerOrders,
    Id: 'cp-orders',
    KnownIds: [viewerOrders.Id],
    ControlPlane: {id: 'cp-orders', status: 'RUNNING'},
};

async function openPollingHealthcheck(
    page: Page,
    response: MetaTenants,
    report?: (route: Route) => Promise<void>,
) {
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '15000'));
    await mockDatabaseTransitions(page, response);
    if (report) {
        await page.route('**/viewer/json/healthcheck?*', report);
    }
    await page.goto(databasesUrl + '&healthcheckFixture');
    await transitionRow(page, 'orders').getByText('Good', {exact: true}).click();
    const drawer = page.getByTestId('database-list-healthcheck-details');
    await expect(drawer).toContainText('/db/orders');
    return drawer;
}

for (const change of ['lost', 'restored'] as const) {
    test(`My databases keeps healthcheck filters when Control Plane data is ${change}`, async ({
        page,
    }) => {
        const full = {databases: [metaOrders], errors: undefined};
        const partial = {
            databases: [viewerOrders],
            errors: {control_plane: 'Control plane unavailable'},
        };
        const response = {...(change === 'lost' ? full : partial)};
        const drawer = await openPollingHealthcheck(page, response);
        const search = drawer.getByPlaceholder('Search issue...');
        await drawer.getByRole('radio', {name: /Compute/}).check();
        await drawer.getByRole('radio', {name: /Storage/}).check();
        await search.fill('warning');
        const hasFilter = (url: URL) =>
            url.searchParams.get('view') === 'storage' &&
            url.searchParams.get('issuesFilter') === 'warning';
        await expect(page).toHaveURL(hasFilter);

        Object.assign(response, change === 'lost' ? partial : full);
        const database = change === 'lost' ? '/db/orders' : 'cp-orders';
        const [request] = await Promise.all([
            page.waitForRequest('**/viewer/json/healthcheck?*'),
            page.clock.fastForward(15000),
        ]);
        expect(new URL(request.url()).searchParams.get('database')).toBe(database);
        const warning = page.getByTestId('data-issues-alert');
        await expect(warning).toHaveCount(change === 'lost' ? 1 : 0);
        await expect(drawer).toBeVisible();
        await expect(search).toHaveValue('warning');
        await expect(page).toHaveURL(hasFilter);
    });
}

for (const scenario of ['recreated', 'renamed'] as const) {
    test(`My databases isolates healthcheck when a path is reused (${scenario})`, async ({
        page,
    }) => {
        await page.clock.install();
        await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '15000'));
        const response = {databases: [viewerOrders]};
        await mockDatabaseTransitions(page, response);
        const requests: (string | null)[] = [];
        await page.route('**/viewer/json/healthcheck?*', (route) => {
            requests.push(new URL(route.request().url()).searchParams.get('database'));
            const {Id, Name} = response.databases[0];
            return route.fulfill({
                json: {
                    self_check_result: 'DEGRADED',
                    issue_log: [
                        {
                            id: 'issue',
                            type: 'STORAGE',
                            status: 'ORANGE',
                            message: Id + ' at ' + Name,
                        },
                    ],
                },
            });
        });
        await page.goto(healthcheckListUrl);
        const drawer = page.getByTestId('database-list-healthcheck-details');
        await page.getByRole('button', {name: 'Check /db/orders'}).click();
        await expect(drawer).toContainText('viewer-orders at /db/orders');

        const replacement = {...viewerOrders, Id: 'replacement'};
        const renamed = scenario === 'renamed';
        response.databases = [{...replacement, Name: renamed ? '/db/sales' : '/db/orders'}];
        await page.clock.fastForward(15000);
        await expect(drawer).toBeHidden();
        await page.getByRole('button', {name: /^Check /}).click();
        if (renamed) {
            await expect(drawer).toContainText('replacement at /db/sales');
            response.databases = [replacement];
            await page.clock.fastForward(15000);
        }
        await expect(drawer).toContainText('replacement at /db/orders');
        expect(requests).toEqual(
            renamed ? ['/db/orders', '/db/sales', '/db/orders'] : ['/db/orders', '/db/orders'],
        );
    });
}

test('My databases prefers the confirmed CP database when its Viewer ID is reused', async ({
    page,
}) => {
    const response: MetaTenants = {databases: [metaOrders]};
    const drawer = await openPollingHealthcheck(page, response);
    const refresh = async (databases: TTenant[], address: string) => {
        response.databases = databases;
        const request = page.waitForRequest('**/viewer/json/healthcheck?*');
        await page.clock.fastForward(15000);
        expect(new URL((await request).url()).searchParams.get('database')).toBe(address);
        await expect(drawer).toContainText('/db/orders');
    };
    await refresh([viewerOrders], '/db/orders');
    const old = {...viewerOrders, Name: '/db/other'};
    await refresh([old, metaOrders], 'cp-orders');

    // The CP record now explicitly binds to a new Viewer ID.
    response.databases = [{...metaOrders, KnownIds: ['new-viewer']}];
    await page.clock.fastForward(15000);
    await expect(page.getByText('other', {exact: true})).toHaveCount(0);
    await refresh([old, {...viewerOrders, Id: 'new-viewer'}], '/db/orders');
});

const competingDatabase: TTenant = {
    ...metaOrders,
    Name: '/db/shared',
    Id: 'cp-shared',
    ControlPlane: {id: 'cp-shared'},
    Type: 'Shared',
};

for (const {scenario, before, after} of [
    {
        scenario: 'hidden owner before CP loss',
        before: [metaOrders, competingDatabase],
        after: [viewerOrders],
    },
    {
        scenario: 'hidden owner during CP loss',
        before: [metaOrders],
        after: [viewerOrders, competingDatabase],
    },
    {
        scenario: 'hidden owner during CP recovery',
        before: [viewerOrders],
        after: [metaOrders, competingDatabase],
    },
    {
        scenario: 'Viewer ID reused at a different path',
        before: [viewerOrders],
        after: [metaOrders, {...viewerOrders, Name: '/db/other'}],
    },
    {
        scenario: 'duplicate CP ID during recovery',
        before: [viewerOrders],
        after: [metaOrders, {...metaOrders, Name: '/db/other', KnownIds: ['another-id']}],
    },
]) {
    test(`My databases rejects an ambiguous healthcheck without sending a request (${scenario})`, async ({
        page,
    }) => {
        const response: MetaTenants = {databases: before};
        const requests: string[] = [];
        const drawer = await openPollingHealthcheck(page, response, (route) => {
            requests.push(route.request().url());
            return route.fulfill({json: {}});
        });
        await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
        response.databases = after;
        await page.clock.fastForward(15000);
        await expect(drawer).toBeHidden();
        await expect(page.getByRole('link', {name: 'shared', exact: true})).toHaveCount(0);
        expect(requests).toHaveLength(1);
    });
}

test('My databases clears a pending issue filter on a manual category change', async ({page}) => {
    const drawer = await openPollingHealthcheck(page, {databases: [metaOrders]});
    const search = drawer.getByPlaceholder('Search issue...');
    await drawer.getByRole('radio', {name: /Compute/}).check();
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 500));
    await search.fill('unfinished');
    await drawer.getByRole('radio', {name: /Storage/}).check();
    await page.clock.runFor(350);
    await expect(search).toHaveValue('');
    await expect(page).toHaveURL(
        (url) =>
            url.searchParams.get('view') === 'storage' && !url.searchParams.get('issuesFilter'),
    );
});

test('My databases ignores a late alias claimed by another database', async ({page}) => {
    const sales = {
        ...metaOrders,
        Id: 'cp-sales',
        ControlPlane: {id: 'cp-sales'},
        Name: '/db/sales',
        KnownIds: ['viewer-sales'],
    };
    const response: MetaTenants = {databases: [viewerOrders, sales]};
    const requests: (string | null)[] = [];
    const drawer = await openPollingHealthcheck(page, response, (route) => {
        requests.push(new URL(route.request().url()).searchParams.get('database'));
        return route.fulfill({json: {}});
    });
    await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
    response.databases = [{...sales, KnownIds: [viewerOrders.Id]}];
    await page.clock.fastForward(15000);
    await expect(drawer).toBeHidden();
    expect(requests).toEqual(['/db/orders']);
});

test('My databases preserves an uncommitted issue filter while the report reloads', async ({
    page,
}) => {
    const response: MetaTenants = {databases: [metaOrders]};
    const nextReport = Promise.withResolvers<void>();
    const drawer = await openPollingHealthcheck(page, response, async (route) => {
        if (new URL(route.request().url()).searchParams.get('database') === '/db/orders') {
            await nextReport.promise;
        }
        await route.fulfill({json: {}});
    });
    const search = drawer.getByPlaceholder('Search issue...');
    await search.fill('old');
    await expect(page).toHaveURL(/issuesFilter=old/);
    const update = Promise.withResolvers<void>();
    await page.route('**/meta/databases?*', async (route) => {
        await update.promise;
        await route.fulfill({json: {databases: [viewerOrders]}});
    });
    try {
        const polling = page.waitForRequest('**/meta/databases?*');
        await page.clock.fastForward(15000);
        await polling;
        await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 500));
        await search.fill('draft');
        await expect(page).toHaveURL(/issuesFilter=old/);
        const updated = page.waitForResponse('**/meta/databases?*');
        update.resolve();
        await updated;
        await page.clock.runFor(80);
        await expect(search).toBeHidden();
        await page.clock.runFor(250);
    } finally {
        update.resolve();
        nextReport.resolve();
        await page.clock.resume();
    }
    await expect(search).toHaveValue('draft');
    await expect(page).toHaveURL(/issuesFilter=draft/);
});

test('My databases keeps a confirmed ID when Meta stops returning the Viewer alias', async ({
    page,
}) => {
    const response: MetaTenants = {databases: [viewerOrders]};
    const drawer = await openPollingHealthcheck(page, response);
    const search = drawer.getByPlaceholder('Search issue...');
    await search.fill('warning');
    await expect(page).toHaveURL(/issuesFilter=warning/);

    response.databases = [metaOrders];
    const request = page.waitForRequest('**/viewer/json/healthcheck?*database=cp-orders*');
    await page.clock.fastForward(15000);
    await request;
    await expect(search).toHaveValue('warning');

    response.databases = [{...metaOrders, KnownIds: undefined, Name: '/db/renamed'}];
    await page.clock.fastForward(15000);
    await expect(drawer).toContainText('/db/renamed');
    await expect(search).toHaveValue('warning');
    await expect(page).toHaveURL(/issuesFilter=warning/);
});

const multiEnvironmentUrl = healthcheckListUrl + '&multipleEnvironments&env=';

test('My databases exits fullscreen on history navigation between environments', async ({page}) => {
    await mockDatabases(page, [ordersDatabase]);
    await page.goto(multiEnvironmentUrl + 'env-a');
    const list = page.locator('section[aria-label="Database list"] output');
    await expect(list).toHaveText('env-a: 1 of 1');
    await page.evaluate(
        (url) => window.controlPlaneTest.navigate(url),
        multiEnvironmentUrl + 'env-b',
    );
    await expect(list).toHaveText('env-b: 1 of 1');
    const check = page.getByRole('button', {name: 'Check /db/orders'});
    const drawer = page.getByTestId('database-list-healthcheck-details');
    await check.click();
    await drawer.getByRole('button', {name: 'Fullscreen'}).click();
    const fullscreen = page.locator('.ydb-fullscreen_fullscreen');
    await expect(fullscreen.getByPlaceholder('Search issue...')).toBeVisible();

    await page.goBack();
    await expect(list).toHaveText('env-a: 1 of 1');
    await expect(drawer).toBeHidden();
    await check.click();
    await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
    await expect(fullscreen).toHaveCount(0);
});

test('My databases uses the selected environment inside a prefixed monitoring mount', async ({
    page,
    context,
}) => {
    await mockDatabases(page, [ordersDatabase]);
    await page.goto('/env-a/monitoring' + multiEnvironmentUrl + 'env-b');
    await expect(page.locator('section[aria-label="Database list"] output')).toHaveText(
        'env-b: 1 of 1',
    );

    // The popup has its own router and must resolve the same environment as the drawer.
    await context.route('**/mock-meta/**', (route) => route.fulfill({json: {}}));
    const whoami = context.waitForEvent('request', {
        predicate: (request) => new URL(request.url()).pathname.endsWith('/viewer/json/whoami'),
    });
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', {name: '/db/orders', exact: true}).click();
    const database = await popup;
    const target = new URL((await whoami).url());
    await database.close();
    const healthcheck = page.waitForRequest('**/viewer/json/healthcheck?*');
    await page.getByRole('button', {name: 'Check /db/orders'}).click();
    const proxy = '/env-b/mock-meta/proxy/cluster/alpha/viewer/json/';
    expect(new URL((await healthcheck).url()).pathname).toBe(proxy + 'healthcheck');
    expect(target.pathname).toBe(proxy + 'whoami');
});

for (const prefixed of [true, false]) {
    test(`My databases scopes links and healthcheck by environment (prefix: ${prefixed})`, async ({
        page,
    }) => {
        await mockDatabases(page, [ordersDatabase]);
        const environments = prefixed ? ['env-a', 'env-b'] : ['local-a', 'local-b'];
        const requests: string[] = [];
        await page.route('**/viewer/json/healthcheck?*', (route) => {
            requests.push(new URL(route.request().url()).pathname);
            return route.fulfill({
                json: {
                    self_check_result: 'DEGRADED',
                    issue_log: [
                        {
                            id: 'storage',
                            type: 'STORAGE',
                            status: 'ORANGE',
                            message: 'Storage issue ' + requests.length,
                            location: {
                                node: {id: 42},
                                compute: {tablet: {id: ['123']}},
                                storage: {
                                    node: {id: 7},
                                    pool: {group: {vdisk: {id: ['vd1'], pdisk: [{id: '7-5'}]}}},
                                },
                            },
                        },
                    ],
                },
            });
        });
        await page.goto(multiEnvironmentUrl + environments[0]);
        for (const [index, env] of environments.entries()) {
            if (index > 0) {
                await page.getByRole('radio', {name: env, exact: true}).check();
            }
            await expect(page.locator('section[aria-label="Database list"] output')).toHaveText(
                env + ': 1 of 1',
            );
            const prefix = prefixed ? '/' + env : '';
            const popup = page.waitForEvent('popup');
            await page.getByRole('button', {name: '/db/orders', exact: true}).click();
            const database = await popup;
            await expect(database).toHaveURL((url) => url.pathname === prefix + '/database');
            await database.close();

            await page.getByRole('button', {name: 'Check /db/orders'}).click();
            const drawer = page.getByTestId('database-list-healthcheck-details');
            await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
            expect(requests).toHaveLength(index + 1);
            expect(requests.at(-1)).toBe(
                prefix + '/mock-meta/proxy/cluster/alpha/viewer/json/healthcheck',
            );
            await drawer.getByRole('button', {name: 'Storage issue ' + (index + 1)}).click();
            for (const [name, path] of [
                ['42', '/node/42'],
                ['123', '/tablet/123'],
                ['vd1', '/vDisk'],
                ['7-5', '/pDisk'],
            ]) {
                const href = await drawer
                    .getByRole('link', {name, exact: true})
                    .getAttribute('href');
                const url = new URL(href ?? '', page.url());
                expect(url.pathname).toBe(prefix + path);
                expect(url.searchParams.get('clusterName')).toBe('alpha');
                expect(url.searchParams.get('database')).toBe('/db/orders');
            }
            await drawer
                .getByRole('dialog')
                .getByRole('button', {name: 'Close', exact: true})
                .click();
            await expect(drawer).toBeHidden();
        }
    });
}

test('My databases does not switch healthcheck to a row with a shared alias', async ({page}) => {
    const orders = {...viewerOrders, KnownIds: ['shared']};
    const sales = {...orders, Id: 'sales', Name: '/db/sales', KnownIds: ['shared', orders.Id]};
    const response = {databases: [orders, sales]};
    const drawer = await openPollingHealthcheck(page, response);

    // A partial response must not make previously shared identifiers trustworthy.
    response.databases = [orders];
    await page.clock.fastForward(15000);
    await expect(page.getByText('sales', {exact: true})).toHaveCount(0);
    await expect(drawer).toContainText('/db/orders');

    response.databases = [sales];
    await page.clock.fastForward(15000);
    await expect(drawer).toBeHidden();
    await expect(transitionRow(page, 'sales')).toBeVisible();
});

test('My databases keeps a unique Viewer ID even when another alias is shared', async ({page}) => {
    const orders = {...metaOrders, KnownIds: [viewerOrders.Id, 'shared']};
    const sales = {...viewerOrders, Id: 'sales', Name: '/db/sales', KnownIds: ['shared']};
    const response: MetaTenants = {databases: [orders, sales]};
    const drawer = await openPollingHealthcheck(page, response);
    const search = drawer.getByPlaceholder('Search issue...');
    await search.fill('warning');
    await expect(page).toHaveURL(/issuesFilter=warning/);

    response.databases = [viewerOrders, sales];
    const request = page.waitForRequest('**/viewer/json/healthcheck?*', {timeout: 5000});
    await page.clock.fastForward(15000);
    expect(new URL((await request).url()).searchParams.get('database')).toBe('/db/orders');
    await expect(drawer).toContainText('/db/orders');
    await expect(search).toHaveValue('warning');
});

test('My databases leaves fullscreen when the selected healthcheck database disappears', async ({
    page,
}) => {
    const sales = {...viewerOrders, Name: '/db/sales', Id: 'sales'};
    const response = {databases: [viewerOrders, sales]};
    const drawer = await openPollingHealthcheck(page, response);
    await drawer.getByRole('button', {name: 'Fullscreen'}).click();
    const fullscreen = page.locator('.ydb-fullscreen_fullscreen');
    await expect(fullscreen.getByPlaceholder('Search issue...')).toBeVisible();

    response.databases = [sales];
    await page.clock.fastForward(15000);
    await expect(drawer).toBeHidden();
    await transitionRow(page, 'sales').getByText('Good', {exact: true}).click();
    await expect(drawer).toContainText('/db/sales');
    await expect(fullscreen).toHaveCount(0);
    await expect(drawer.getByPlaceholder('Search issue...')).toBeVisible();
});

for (const scenario of [
    'removed',
    'serverless',
    'other cluster',
    'renamed',
    'recreated',
    'ambiguous',
] as const) {
    test(`My databases revalidates the open healthcheck after refresh (${scenario})`, async ({
        page,
    }) => {
        const updated: TTenant = {
            ...ordersDatabase,
            ...(scenario === 'serverless' && {Type: 'Serverless'}),
            ...(scenario === 'other cluster' && {Cluster: 'beta'}),
            ...(scenario === 'renamed' && {Name: '/db/archive'}),
            ...(scenario === 'recreated' && {Id: 'new-id'}),
            ...(scenario === 'ambiguous' && {Id: 'first', KnownIds: ['db-id-1']}),
        };
        await mockDatabases(page, [ordersDatabase]);
        await page.goto(healthcheckListUrl + '&search=orders');
        const check = page.getByRole('button', {name: 'Check /db/orders'});
        const drawer = page.getByTestId('database-list-healthcheck-details');
        await expect(check).toBeVisible();

        // Start a refetch and open the drawer while the original row is still available.
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
            release = resolve;
        });
        await page.route('**/meta/databases?*', async (route) => {
            await pending;
            const databases = scenario === 'removed' ? [] : [updated];
            if (scenario === 'ambiguous') {
                databases.push({
                    ...updated,
                    Id: 'second',
                    Name: '/db/another',
                    KnownIds: ['db-id-1', 'first'],
                });
            }
            await route.fulfill({json: {databases}});
        });
        try {
            const request = page.waitForRequest('**/meta/databases?*');
            await page.getByRole('button', {name: 'Refresh', exact: true}).click();
            await request;
            await check.click();
            await expect(drawer).toContainText('/db/orders');
        } finally {
            release();
        }

        if (scenario === 'renamed') {
            // The refreshed row no longer matches the search but retains the same identity.
            await expect(page.locator('section[aria-label="Database list"] output')).toHaveText(
                'env-a: 0 of 1',
            );
            await expect(drawer).toContainText('/db/archive');
            await expect(drawer).toBeVisible();
        } else {
            await expect(drawer).toBeHidden();
            await expect(check).toHaveCount(
                scenario === 'removed' || scenario === 'serverless' ? 0 : 1,
            );
        }

        if (scenario === 'ambiguous') {
            // The old alias is ambiguous, but each current database still has a unique ID.
            await page.getByPlaceholder('Database name').fill('');
            for (const name of ['/db/orders', '/db/another']) {
                await page.getByRole('button', {name: 'Check ' + name}).click();
                await expect(drawer).toContainText(name);
                await drawer
                    .getByRole('dialog')
                    .getByRole('button', {name: 'Close', exact: true})
                    .click();
                await expect(drawer).toBeHidden();
            }
        }
    });
}

for (const initial of ['id', 'path'] as const) {
    test(`My databases never restores a denied healthcheck after returning to the original ${initial}`, async ({
        page,
    }) => {
        const first = initial === 'id' ? metaOrders : viewerOrders;
        const other = initial === 'id' ? viewerOrders : metaOrders;
        const response: MetaTenants = {databases: [first]};
        const requests: (string | null)[] = [];
        const drawer = await openPollingHealthcheck(page, response, (route) => {
            requests.push(new URL(route.request().url()).searchParams.get('database'));
            if (requests.length === 1) {
                return route.fulfill({
                    json: {
                        self_check_result: 'DEGRADED',
                        issue_log: [
                            {id: 'issue', type: 'STORAGE', status: 'ORANGE', message: 'Old report'},
                        ],
                    },
                });
            }
            return route.fulfill({status: 403, json: {message: 'Denied ' + requests.length}});
        });
        const download = drawer.getByRole('button', {name: 'Download healthcheck data'});
        await expect(drawer).toContainText('Old report');
        await expect(download).toBeEnabled();

        for (const [index, database] of [other, first].entries()) {
            response.databases = [database];
            await page.clock.fastForward(15000);
            await expect(drawer).toContainText('Denied ' + (index + 2));
            await expect(drawer).not.toContainText('Old report');
            await expect(download).toBeDisabled();
        }
        expect(requests).toEqual(
            initial === 'id'
                ? ['cp-orders', '/db/orders', 'cp-orders']
                : ['/db/orders', 'cp-orders', '/db/orders'],
        );
    });
}

for (const lateStatus of [200, 503]) {
    test(`My databases ignores a pending refresh that returns ${lateStatus} after access was denied`, async ({
        page,
    }) => {
        const first = lateStatus === 200 ? metaOrders : viewerOrders;
        const other = lateStatus === 200 ? viewerOrders : metaOrders;
        const response: MetaTenants = {databases: [first]};
        const finishRefresh = Promise.withResolvers<void>();
        const pending = Promise.withResolvers<void>();
        const addresses: (string | null)[] = [];
        const drawer = await openPollingHealthcheck(page, response, async (route) => {
            addresses.push(new URL(route.request().url()).searchParams.get('database'));
            const n = addresses.length;
            if (n === 2) {
                pending.resolve();
                await finishRefresh.promise;
            }
            if (n > 2) {
                return route.fulfill({status: 403, json: {message: 'Access denied ' + n}});
            }
            return route.fulfill({
                status: n === 1 ? 200 : lateStatus,
                json: {
                    self_check_result: 'DEGRADED',
                    issue_log: [
                        {
                            id: 'one',
                            type: 'STORAGE',
                            status: 'ORANGE',
                            message: 'Private report ' + n,
                        },
                    ],
                },
            });
        });
        const download = drawer.getByRole('button', {name: 'Download healthcheck data'});
        await expect(drawer).toContainText('Private report 1');
        await expect(download).toBeEnabled();
        try {
            await drawer.getByRole('button', {name: 'Refresh', exact: true}).click();
            await pending.promise;
            for (const [index, row] of [other, first].entries()) {
                response.databases = [row];
                await page.clock.fastForward(15000);
                await expect(drawer).toContainText('Access denied ' + (index + 3));
                await expect(download).toBeDisabled();
            }
            const late = page.waitForResponse('**/viewer/json/healthcheck?*');
            finishRefresh.resolve();
            expect((await late).status()).toBe(lateStatus);
            await page.clock.runFor(100);
            await expect(drawer).toContainText('Access denied 4');
            await expect(download).toBeDisabled();
            await expect(drawer).not.toContainText('Private report');
            expect(addresses).toEqual(
                [first, first, other, first].map((row) =>
                    row === metaOrders ? 'cp-orders' : '/db/orders',
                ),
            );
        } finally {
            finishRefresh.resolve();
        }
    });
}

test('My databases discards a cached report when Viewer denies healthcheck access', async ({
    page,
}) => {
    await mockDatabases(page, [ordersDatabase]);
    let status = 200;
    let message = 'Previous report';
    await page.route('**/viewer/json/healthcheck?*', (route) =>
        route.fulfill({
            status,
            json:
                status === 200
                    ? {
                          self_check_result: 'DEGRADED',
                          issue_log: [{id: 'issue', type: 'STORAGE', status: 'ORANGE', message}],
                      }
                    : {message: 'Healthcheck denied'},
        }),
    );
    await page.goto(healthcheckListUrl);
    const check = page.getByRole('button', {name: 'Check /db/orders'});
    const drawer = page.getByTestId('database-list-healthcheck-details');
    const download = drawer.getByRole('button', {name: 'Download healthcheck data'});
    await check.click();
    await expect(drawer).toContainText('Previous report');
    await expect(download).toBeEnabled();

    status = 403;
    await drawer.getByRole('button', {name: 'Refresh', exact: true}).click();
    await expect(drawer).toContainText('Healthcheck denied');
    await expect(download).toBeDisabled();
    await expect(drawer).not.toContainText('Previous report');
    await expect(drawer).not.toContainText('Some issues, but still working');

    await drawer.getByRole('dialog').getByRole('button', {name: 'Close', exact: true}).click();
    await expect(drawer).toBeHidden();
    status = 200;
    message = 'Current report';
    await check.click();
    await expect(drawer).toContainText('Current report');
    await expect(download).toBeEnabled();
});

test('My databases closes healthcheck and hides cached rows after an access denial', async ({
    page,
}) => {
    await mockApi(page, {});
    const databases = [
        {Name: '/db/orders', Cluster: 'alpha', Type: 'Dedicated'},
        {Name: '/db/shared-compute', Cluster: 'beta', Type: 'Serverless'},
    ];
    let deny!: () => void;
    const pending = new Promise<void>((resolve) => {
        deny = resolve;
    });
    let status = 200;
    await page.route('**/meta/databases?*', async (route) => {
        if (status === 403) {
            await pending;
            return route.fulfill({status, json: {message: 'List access denied'}});
        }
        if (status === 503) {
            return route.fulfill({status, json: {message: 'List temporarily unavailable'}});
        }
        return route.fulfill({json: {databases}});
    });
    await page.goto(healthcheckListUrl);
    const view = page.getByRole('region', {name: 'Database list'});
    const items = view.getByRole('listitem');
    const refresh = page.getByRole('button', {name: 'Refresh', exact: true});
    const drawer = page.getByTestId('database-list-healthcheck-details');
    await expect(items).toHaveCount(2);
    await expect(view.getByRole('button', {name: /^Check /})).toHaveCount(1);

    status = 503;
    await refresh.click();
    await expect(view).toContainText('List temporarily unavailable');
    await expect(items).toHaveCount(2);
    // The drawer can open while the next refetch is in flight.
    status = 403;
    const request = page.waitForRequest('**/meta/databases?*');
    await refresh.click();
    await request;
    await view.getByRole('button', {name: 'Check /db/orders'}).click();
    await expect(drawer).toBeVisible();

    deny();
    await expect(view).toContainText('List access denied');
    await expect(items).toHaveCount(0);
    await expect(view.getByRole('status')).toHaveCount(0);
    await expect(drawer).toBeHidden();

    status = 503;
    await refresh.click();
    await expect(view).toContainText('List temporarily unavailable');
    await expect(items).toHaveCount(0);
    await expect(view.getByRole('status')).toHaveCount(0);

    status = 200;
    await page.getByRole('radio', {name: 'All Clusters'}).click();
    await expect(view).toBeHidden();
    await page.getByRole('radio', {name: 'Databases', exact: true}).click();
    await expect(items).toHaveCount(2);
    await expect(drawer).toBeHidden();
});

test('My databases keeps a pending search when switching home tabs before debounce', async ({
    page,
}) => {
    await page.clock.install();
    await mockDatabases(page, [
        {Name: '/db/orders', Type: 'Dedicated'},
        {Name: '/db/analytics', Type: 'Dedicated'},
    ]);
    await page.goto(databasesUrl);
    const search = page.getByPlaceholder('Database name');
    await expect(page.getByRole('link', {name: 'analytics', exact: true})).toBeVisible();
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
    await search.fill('orders');
    await page.getByRole('radio', {name: 'All Clusters'}).click();
    await page.clock.resume();
    await expect(page.getByPlaceholder('Cluster name, version, domain, host...')).toHaveValue('');
    await page.getByRole('radio', {name: 'Databases', exact: true}).click();
    await expect(search).toHaveValue('orders');
    await expect(page).toHaveURL((url) => url.searchParams.get('search') === 'orders');
    await expect(page.getByRole('link', {name: 'orders', exact: true})).toBeVisible();
    await expect(page.getByRole('link', {name: 'analytics', exact: true})).toHaveCount(0);
});

test('My databases filters by cluster and opens the matching database from the keyboard', async ({
    page,
}) => {
    await mockDatabases(page, [
        {Name: '/db/first', Type: 'Dedicated', Cluster: 'alpha'},
        {
            Name: '/db/second',
            Type: 'Serverless',
            Cluster: 'beta',
            ControlPlane: {cloud_id: 'cloud-a'},
        },
        {Name: '/db/shared', Type: 'Shared', Cluster: 'hidden'},
        {Name: '/db/domain', Type: 'Domain', Cluster: 'hidden'},
        {Name: '/db/unknown-type', Type: 'UnknownTenantType', Cluster: 'hidden'},
        {Name: '/db/untyped', Cluster: 'hidden'},
    ]);
    await page.goto(databasesUrl + '&cloudId=obsolete&groupBy=cpu');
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
    await expect(page.getByRole('combobox', {name: /Group by/})).toHaveCount(0);
    await expect(page.locator('.data-table__sticky_footer')).toHaveCount(0);
    const cluster = page.getByRole('combobox', {name: 'Cluster', exact: true});
    await cluster.click();
    await expect(page.getByRole('option')).toHaveText(['alpha', 'beta']);
    await page.getByRole('option', {name: 'beta', exact: true}).click();
    await expect(first).toHaveCount(0);
    await expect(second).toBeVisible();
    await expect(page).toHaveURL(/[?&]cluster=beta(?:&|$)/);
    await page.reload();
    await expect(cluster).toContainText('beta');
    await expect(second).toBeVisible();
    await expect(first).toHaveCount(0);
    const search = page.getByPlaceholder('Database name');
    await search.fill('second');
    await expect(page).toHaveURL((url) => url.searchParams.get('search') === 'second');
    await search.press('ArrowDown');
    const opened = page.waitForEvent('popup');
    await search.press('Enter');
    const database = await opened;
    await expect(database).toHaveURL(
        (url) =>
            url.searchParams.get('database') === '/db/second' &&
            url.searchParams.get('clusterName') === 'beta',
    );
    await database.close();
});

test('My databases filters by type, restores the selection and clears it', async ({page}) => {
    await mockDatabases(page, [
        {Name: '/db/orders-one', Type: 'Serverless'},
        {Name: '/db/orders-two', Type: 'Dedicated'},
        {Name: '/db/analytics', Type: 'Dedicated'},
    ]);
    await page.goto(databasesUrl + '&search=orders&databaseType=Shared');
    const type = page.getByRole('combobox', {name: 'Type', exact: true});
    await expect(type).toContainText('All');
    await type.click();
    await expect(page.getByRole('option')).toHaveText(['Serverless', 'Dedicated']);
    await page.getByRole('option', {name: 'Serverless', exact: true}).click();
    await expect(page).toHaveURL(/[?&]databaseType=Serverless(?:&|$)/);
    await page.reload();
    await expect(type).toContainText('Serverless');
    await expect(page.getByRole('link', {name: 'orders-one', exact: true})).toBeVisible();
    await expect(page.getByText('Databases: 1 of 3', {exact: true})).toBeVisible();
    await type.click();
    await page.getByRole('option', {name: 'Dedicated', exact: true}).click();
    await expect(page.getByRole('link', {name: 'orders-two', exact: true})).toBeVisible();
    await page.getByTestId('select-clear').click();
    await expect(type).toContainText('All');
    await expect(page).not.toHaveURL(/[?&]databaseType=/);
    await expect(page.getByText('Databases: 2 of 3', {exact: true})).toBeVisible();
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

test('My databases overlays confirmed deletion and shows provisioning databases without links', async ({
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
                ControlPlane: {...deleting.ControlPlane, status: 'RUNNING'},
            },
        ],
        transitioning_databases: [creatingDatabase, deleting],
    });
    await page.goto(databasesUrl);
    const existing = transitionRow(page, 'Live database');
    await expect(existing).toHaveCount(1);
    await expect(existing.getByRole('link', {name: 'Live database'})).toBeVisible();
    await expect(existing.getByText('Deleting', {exact: true})).toBeVisible();
    const creating = transitionRow(page, 'Pending database');
    await expect(creating.getByText('Provisioning', {exact: true})).toBeVisible();
    await expect(creating.getByRole('link')).toHaveCount(0);
    await expect(creating.getByRole('button')).toHaveCount(0);
    await expect(creating.getByText('—', {exact: true}).first()).toBeVisible();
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

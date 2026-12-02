import {expect, test} from '@playwright/test';
import type {Page, Route} from '@playwright/test';

import {EFlag} from '../../../src/types/api/enums';
import type {MetaBaseClusterInfo, MetaExtendedClusterInfo} from '../../../src/types/api/meta';
import {PageModel} from '../../models/PageModel';

const baseClusters: MetaBaseClusterInfo[] = [
    {name: 'first', title: 'First cluster', service: 'ydb', status: 'PRESTABLE'},
    {name: 'second', title: 'Second cluster', service: 'ydb', status: 'PRODUCTION'},
];

const fullClusters: MetaExtendedClusterInfo[] = baseClusters.map((cluster) => ({
    ...cluster,
    cluster: {Overall: EFlag.Green, Versions: ['25.1.1'], Hosts: '7', Tenants: '3'},
    versions: [{version: '25.1.1', count: 8, role: 'storage', version_base_color_index: 0}],
}));

interface OpenClustersParams {
    baseResponse?: (route: Route) => Promise<void>;
    fullResponse?: (route: Route) => Promise<void>;
}

/** Opens clusters list and holds the full list response until the returned function is called */
async function openClusters(
    page: Page,
    {
        baseResponse = (route) => route.fulfill({json: {clusters: baseClusters}}),
        fullResponse = (route) => route.fulfill({json: {clusters: fullClusters}}),
    }: OpenClustersParams = {},
) {
    let releaseFullList = () => {};
    const fullListHold = new Promise<void>((resolve) => {
        releaseFullList = resolve;
    });

    await page.addInitScript(() => {
        Object.defineProperty(window, 'meta_backend', {get: () => '/meta', set: () => {}});
        Object.defineProperty(window, 'web_version', {get: () => 'true', set: () => {}});
    });
    await page.route('**/meta/**', async (route) => {
        const {pathname} = new URL(route.request().url());

        if (pathname.endsWith('/meta/db_clusters')) {
            await baseResponse(route);
        } else if (pathname.endsWith('/meta/clusters')) {
            await fullListHold;
            await fullResponse(route);
        } else {
            await route.fulfill({json: {}});
        }
    });
    await page.route('**/viewer/json/nodelist*', (route) => route.fulfill({json: []}));
    await new PageModel(page).goto();

    return releaseFullList;
}

test('shows clusters from meta database until the full list is loaded', async ({page}) => {
    const releaseFullList = await openClusters(page);
    const list = page.locator('.ydb-clusters');
    const rows = list.locator('tbody tr');
    const cellSkeletons = list.getByTestId('clusters-cell-skeleton');
    const statusSkeletons = list.getByTestId('clusters-status-skeleton');

    await expect(list.getByRole('link', {name: 'First cluster', exact: true})).toBeVisible();
    await expect(list.getByRole('link', {name: 'Second cluster', exact: true})).toBeVisible();
    await expect(rows).toHaveCount(2);
    await expect(list.getByText('2 clusters found', {exact: true})).toBeVisible();
    await expect(list.getByText('PRESTABLE', {exact: true})).toBeVisible();
    await expect(statusSkeletons).toHaveCount(2);
    await expect(cellSkeletons.first()).toBeVisible();
    await expect(rows.first().getByText('7', {exact: true})).toHaveCount(0);

    releaseFullList();

    await expect(cellSkeletons).toHaveCount(0);
    await expect(statusSkeletons).toHaveCount(0);
    await expect(rows).toHaveCount(2);
    await expect(rows.first().getByText('7', {exact: true})).toBeVisible();
    await expect(list.getByRole('link', {name: 'First cluster', exact: true})).toBeVisible();
});

test('keeps clusters from meta database when the full list fails', async ({page}) => {
    const releaseFullList = await openClusters(page, {
        fullResponse: (route) => route.fulfill({status: 504, body: 'Gateway Timeout'}),
    });
    const list = page.locator('.ydb-clusters');

    await expect(list.getByRole('link', {name: 'First cluster', exact: true})).toBeVisible();

    releaseFullList();

    await expect(list.getByTestId('clusters-cell-skeleton')).toHaveCount(0);
    await expect(list.getByTestId('clusters-status-skeleton')).toHaveCount(0);
    await expect(list.getByRole('link', {name: 'First cluster', exact: true})).toBeVisible();
    await expect(list.locator('tbody tr')).toHaveCount(2);
});

test('waits for the full list when meta database list is not available', async ({page}) => {
    const baseListResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith('/meta/db_clusters'),
    );
    const releaseFullList = await openClusters(page, {
        baseResponse: (route) => route.fulfill({status: 404, body: 'Not Found'}),
    });
    const list = page.locator('.ydb-clusters');

    expect((await baseListResponse).status()).toBe(404);
    // The table loader must stay while the full list is the only source of data
    await expect(list.locator('.table-skeleton__wrapper')).toBeVisible();
    await expect(list.locator('tbody tr')).toHaveCount(0);
    await expect(list.getByTestId('clusters-cell-skeleton')).toHaveCount(0);

    releaseFullList();

    await expect(list.locator('.table-skeleton__wrapper')).toHaveCount(0);

    await expect(list.getByRole('link', {name: 'First cluster', exact: true})).toBeVisible();
    await expect(list.locator('tbody tr')).toHaveCount(2);
});

test('keeps the cluster link the same before and after the full list is loaded', async ({page}) => {
    const atlas = {name: 'atlas', title: 'Atlas'};
    const settings = {auth_service: 'preprod'};
    // Meta database stores settings as a JSON string, the full list returns them as an object
    const releaseFullList = await openClusters(page, {
        baseResponse: (route) =>
            route.fulfill({json: {clusters: [{...atlas, settings: JSON.stringify(settings)}]}}),
        fullResponse: (route) =>
            route.fulfill({
                json: {clusters: [{...atlas, settings, cluster: {Overall: EFlag.Green}}]},
            }),
    });
    const list = page.locator('.ydb-clusters');
    const link = list.getByRole('link', {name: 'Atlas', exact: true});

    await expect(list.getByTestId('clusters-status-skeleton')).toHaveCount(1);
    const earlyHref = await link.getAttribute('href');
    expect(earlyHref).toContain('/preprod/cluster');
    expect(earlyHref).toContain('clusterName=atlas');

    releaseFullList();

    await expect(list.getByTestId('clusters-status-skeleton')).toHaveCount(0);
    await expect(link).toHaveAttribute('href', earlyHref ?? '');
});

test('keeps all clusters available when one of them has empty auth_service', async ({page}) => {
    const fullListResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith('/meta/clusters'),
    );
    const releaseFullList = await openClusters(page, {
        baseResponse: (route) =>
            route.fulfill({
                json: {
                    clusters: [
                        {...baseClusters[0], settings: JSON.stringify({auth_service: ''})},
                        baseClusters[1],
                    ],
                },
            }),
        fullResponse: (route) => route.fulfill({status: 504, body: 'Gateway Timeout'}),
    });
    const list = page.locator('.ydb-clusters');
    const firstLink = list.getByRole('link', {name: 'First cluster', exact: true});
    const secondLink = list.getByRole('link', {name: 'Second cluster', exact: true});

    await expect(list.locator('tbody tr')).toHaveCount(2);
    await expect(firstLink).toHaveAttribute('href', /\/cluster\?.*clusterName=first/);
    await expect(secondLink).toHaveAttribute('href', /\/cluster\?.*clusterName=second/);

    releaseFullList();
    expect((await fullListResponse).status()).toBe(504);

    await expect(list.getByTestId('clusters-status-skeleton')).toHaveCount(0);
    await expect(list.locator('tbody tr')).toHaveCount(2);
    await expect(firstLink).toHaveAttribute('href', /\/cluster\?.*clusterName=first/);
    await expect(secondLink).toHaveAttribute('href', /\/cluster\?.*clusterName=second/);
});

test('keeps the table loader when the full list fails before meta database responds', async ({
    page,
}) => {
    let releaseBaseList = () => {};
    const baseListHold = new Promise<void>((resolve) => {
        releaseBaseList = resolve;
    });
    const fullListResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname.endsWith('/meta/clusters'),
    );
    const releaseFullList = await openClusters(page, {
        baseResponse: async (route) => {
            await baseListHold;
            await route.fulfill({json: {clusters: baseClusters}});
        },
        fullResponse: (route) => route.fulfill({status: 504, body: 'Gateway Timeout'}),
    });
    const list = page.locator('.ydb-clusters');

    releaseFullList();
    expect((await fullListResponse).status()).toBe(504);

    await expect(list.locator('.table-skeleton__wrapper')).toBeVisible();
    await expect(list.getByText('No data', {exact: true})).toHaveCount(0);
    await expect(list.getByText(/clusters? found/)).toHaveCount(0);

    releaseBaseList();

    await expect(list.locator('.table-skeleton__wrapper')).toHaveCount(0);
    await expect(list.locator('tbody tr')).toHaveCount(2);
    await expect(list.getByText('2 clusters found', {exact: true})).toBeVisible();
});

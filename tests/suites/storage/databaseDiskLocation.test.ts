import {expect, test} from '@playwright/test';

import {EMPTY_DATA_PLACEHOLDER} from '../../../src/utils/emptyDataPlaceholder';
import {PageModel} from '../../models/PageModel';
import {databasePage} from '../../utils/constants';

import {StoragePage} from './StoragePage';
import {setupDatacenterDiskMocks} from './datacenterMocks';
import {createMockStorageNodesResponse} from './mockStorageGroups';
import {DATABASE, GROUP_ID, NODE_ID, PDISK_ID, VDISK_ID, VDISK_PAGE_PATH} from './vdiskPageMocks';

const databaseStorage = {
    database: DATABASE,
    schema: DATABASE,
    databasePage: 'database',
    diagnosticsTab: 'storage',
    type: 'groups',
    visible: 'all',
};
const locationFields = /^(Datacenter|Rack|FQDN)$/;
const dcModes = {storageExpertMode: 1, vdisksGroupBy: 'DC', pdisksGroupBy: 'DC'};

test.beforeEach(async ({page}) => {
    await page.setViewportSize({width: 1800, height: 1000});
    await setupDatacenterDiskMocks(page, 'light');
    await page.route('**/viewer/json/tenantinfo*', (route) =>
        route.fulfill({
            json: {TenantInfo: [{Name: DATABASE, Type: 'Dedicated', Overall: 'Green'}]},
        }),
    );
    await page.route('**/viewer/json/describe*', (route) =>
        route.fulfill({
            json: {
                Path: DATABASE,
                PathDescription: {Self: {Name: 'local', PathType: 'EPathTypeSubDomain'}},
            },
        }),
    );
});

test('database Storage normalizes DC independently and keeps the cluster preferences', async ({
    page,
}) => {
    const nodeRequests: string[] = [];
    page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/viewer/json/nodes')) {
            nodeRequests.push(request.url());
        }
    });
    const cluster = new StoragePage(page);
    await cluster.goto({type: 'groups', storageExpertMode: 1});
    const vDisks = page.getByRole('radiogroup', {name: 'VDisks:'});
    const pDisks = page.getByRole('radiogroup', {name: 'PDisks:'});
    await vDisks.getByRole('radio', {name: 'DC'}).check();
    await pDisks.getByRole('radio', {name: 'DC'}).check();

    const storage = new PageModel(page, databasePage, databaseStorage);
    await storage.goto({...dcModes, pdisksGroupBy: 'Space'});
    await expect(vDisks.getByRole('radio', {name: 'All', exact: true})).toBeChecked();
    await expect(pDisks.getByRole('radio', {name: 'Space', exact: true})).toBeChecked();
    await expect(page.getByRole('radio', {name: 'DC', exact: true})).toHaveCount(0);
    await expect(page.getByTestId(/^[vp]disk-datacenter-legend$/)).toHaveCount(0);
    await expect(page).toHaveURL(/[?&]vdisksGroupBy=All(?:&|$)/);
    await expect(page).toHaveURL(/[?&]pdisksGroupBy=Space(?:&|$)/);

    await storage.goto({vdisksGroupBy: undefined, pdisksGroupBy: undefined});
    await expect(vDisks.getByRole('radio', {name: 'All', exact: true})).toBeChecked();
    await expect(pDisks.getByRole('radio', {name: 'All', exact: true})).toBeChecked();
    await expect(cluster.getGroupRow(GROUP_ID)).toBeVisible();
    expect(nodeRequests).toHaveLength(0);

    await cluster.goto();
    await expect(vDisks.getByRole('radio', {name: 'DC', exact: true})).toBeChecked();
    await expect(pDisks.getByRole('radio', {name: 'DC', exact: true})).toBeChecked();
    await expect(page.getByTestId(/^[vp]disk-datacenter-legend$/)).toHaveCount(2);
});

test('database Storage Groups shows available location in both disk panels', async ({page}) => {
    await new PageModel(page, databasePage, databaseStorage).goto();
    await new StoragePage(page)
        .getGroupVDiskItems(GROUP_ID)
        .getByRole('link', {name: new RegExp(VDISK_ID)})
        .hover();
    const panels = page.locator('.ydb-disk-popup_combined .ydb-disk-popup__panel');
    await expect(panels).toHaveCount(2);
    await expect(panels.getByText('Node ID', {exact: true})).toHaveCount(2);
    for (const value of ['dc-node', 'rack-a', 'DC-A', 'pile-a']) {
        await expect(panels.getByText(value, {exact: true})).toHaveCount(2);
    }
});

test('cluster Storage keeps placeholders when the node is missing from nodelist', async ({
    page,
}) => {
    await page.route('**/viewer/json/nodelist?*', (route) => route.fulfill({json: []}));
    const storage = new StoragePage(page);
    await storage.goto({type: 'groups'});
    await storage
        .getGroupVDiskItems(GROUP_ID)
        .getByRole('link', {name: new RegExp(VDISK_ID)})
        .hover();
    const panels = page.locator('.ydb-disk-popup_combined .ydb-disk-popup__panel');
    await expect(panels).toHaveCount(2);
    for (const field of ['FQDN', 'Rack', 'Datacenter']) {
        const rows = panels
            .locator('.g-definition-list__item')
            .filter({has: page.getByText(field, {exact: true})});
        await expect(rows.locator('.g-definition-list__definition')).toHaveText([
            EMPTY_DATA_PLACEHOLDER,
            EMPTY_DATA_PLACEHOLDER,
        ]);
    }
});

const scopedStoragePaths = {
    'the group page': `/storageGroup?groupId=${GROUP_ID}&database=${DATABASE}`,
    'the VDisk page': VDISK_PAGE_PATH,
    'Node → Storage': `/node/${NODE_ID}/storage?database=${DATABASE}`,
    'PDisk → Storage': `/pDisk?nodeId=${NODE_ID}&pDiskId=${PDISK_ID}&database=${DATABASE}&activeTab=storage`,
};

for (const [title, path] of Object.entries(scopedStoragePaths)) {
    test(`hides missing location fields and DC mode on ${title}`, async ({page}) => {
        await page.route('**/viewer/json/nodelist?*', (route) => route.fulfill({json: []}));
        const url = new URL(path, 'http://localhost');
        url.searchParams.set('type', 'groups');
        for (const [key, value] of Object.entries(dcModes)) {
            url.searchParams.set(key, String(value));
        }
        await page.goto(`${url.pathname}${url.search}`);
        await expect(page).toHaveURL(
            (currentUrl) =>
                currentUrl.pathname === url.pathname &&
                currentUrl.searchParams.get('database') === DATABASE &&
                currentUrl.searchParams.get('vdisksGroupBy') === 'All' &&
                currentUrl.searchParams.get('pdisksGroupBy') === 'All',
        );
        const row = new StoragePage(page).getGroupRow(GROUP_ID);
        await expect(
            page.getByRole('radio', {name: 'All', exact: true, checked: true}),
        ).toHaveCount(2);
        await expect(page.getByRole('radio', {name: 'DC', exact: true})).toHaveCount(0);
        await expect(page.getByTestId(/^[vp]disk-datacenter-legend$/)).toHaveCount(0);
        for (const [kind, id] of [
            ['VDisk', VDISK_ID],
            ['PDisk', `${NODE_ID}-${PDISK_ID}`],
        ] as const) {
            await row
                .getByRole('link', {name: new RegExp(`^${kind} ${id}\\. Health`)})
                .first()
                .hover();
            const panel = page.locator('.ydb-disk-popup__panel').filter({hasText: id});
            await expect(panel.getByText('Node ID', {exact: true})).toBeVisible();
            await expect(panel.getByText(locationFields)).toHaveCount(0);
            await page.mouse.move(0, 0);
            await expect(panel).toBeHidden();
        }
    });
}

test('database Storage Nodes shows only populated location fields in disk popovers', async ({
    page,
}) => {
    await page.route('**/viewer/json/nodes?*', (route) =>
        route.fulfill({json: createMockStorageNodesResponse()}),
    );
    await page.route('**/viewer/json/nodelist?*', (route) =>
        route.fulfill({
            json: [{Id: 7000, Host: 'storage-node', Location: {Rack: ''}}],
        }),
    );
    await new PageModel(page, databasePage, databaseStorage).goto({
        type: 'nodes',
        storageExpertMode: 1,
    });
    for (const [kind, id] of [
        ['PDisk', '7000-100'],
        ['VDisk', '9000000000-1-0-0-1'],
    ] as const) {
        await page.getByRole('link', {name: new RegExp(`^${kind} ${id}\\.`)}).hover();
        const panel = page.locator('.ydb-disk-popup__panel').filter({hasText: id});
        await expect(panel.getByText('Node ID', {exact: true})).toBeVisible();
        await expect(panel.getByText('FQDN', {exact: true})).toBeVisible();
        await expect(panel.getByText('storage-node', {exact: true})).toBeVisible();
        await expect(panel.getByText(/^(Datacenter|Rack)$/)).toHaveCount(0);
        await page.mouse.move(0, 0);
        await expect(panel).toBeHidden();
    }
});

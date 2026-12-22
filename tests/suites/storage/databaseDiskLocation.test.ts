import {expect, test} from '@playwright/test';
import type {Locator, Page} from '@playwright/test';

import {EMPTY_DATA_PLACEHOLDER} from '../../../src/utils/emptyDataPlaceholder';
import {PageModel} from '../../models/PageModel';
import {databasePage} from '../../utils/constants';

import {StoragePage, expectDiskPopupLocation} from './StoragePage';
import type {DiskLocation} from './StoragePage';
import {setupDatacenterDiskMocks} from './datacenterMocks';
import {createMockStorageNodesResponse} from './mockStorageGroups';
import {DATABASE, GROUP_ID, NODE_ID, PDISK_ID, VDISK_ID} from './vdiskPageMocks';

const databaseStorage = {
    database: DATABASE,
    schema: DATABASE,
    databasePage: 'database',
    diagnosticsTab: 'storage',
    type: 'groups',
    visible: 'all',
};
const dcModes = {storageExpertMode: 1, vdisksGroupBy: 'DC', pdisksGroupBy: 'DC'};

test.use({viewport: {width: 1800, height: 1000}});

test.beforeEach(async ({page}) => {
    const tenant = {Name: DATABASE, Type: 'Dedicated', Overall: 'Green'};
    const describe = {
        Path: DATABASE,
        PathDescription: {Self: {Name: 'local', PathType: 'EPathTypeSubDomain'}},
    };
    await page.route('**/viewer/json/tenantinfo*', (route) =>
        route.fulfill({json: {TenantInfo: [tenant]}}),
    );
    await page.route('**/viewer/json/describe*', (route) => route.fulfill({json: describe}));
});

function diskMode(page: Page, disk: 'VDisks' | 'PDisks', name: string) {
    return page.getByRole('radiogroup', {name: `${disk}:`}).getByRole('radio', {name, exact: true});
}

async function expectDatabaseModes(page: Page, path: string, pdiskMode = 'All') {
    await expect(diskMode(page, 'VDisks', 'All')).toBeChecked();
    await expect(diskMode(page, 'PDisks', pdiskMode)).toBeChecked();
    await expect(page.getByRole('radio', {name: 'DC', exact: true})).toHaveCount(0);
    await expect(page.getByTestId(/^[vp]disk-datacenter-legend$/)).toHaveCount(0);
    await expect(page).toHaveURL(
        ({pathname, searchParams}) =>
            pathname === path &&
            searchParams.get('database') === DATABASE &&
            searchParams.get('vdisksGroupBy') === 'All' &&
            searchParams.get('pdisksGroupBy') === pdiskMode,
    );
}

test('database Storage normalizes DC independently and keeps the cluster preferences', async ({
    page,
}) => {
    await setupDatacenterDiskMocks(page, 'light');
    const nodeRequests: string[] = [];
    page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/viewer/json/nodes')) {
            nodeRequests.push(request.url());
        }
    });
    const cluster = new StoragePage(page);
    await cluster.goto({type: 'groups', storageExpertMode: 1});
    await diskMode(page, 'VDisks', 'DC').check();
    await diskMode(page, 'PDisks', 'DC').check();

    const storage = new PageModel(page, databasePage, databaseStorage);
    await storage.goto({...dcModes, pdisksGroupBy: 'Space'});
    await expectDatabaseModes(page, `/${databasePage}`, 'Space');
    await storage.goto({vdisksGroupBy: undefined, pdisksGroupBy: undefined});
    await expectDatabaseModes(page, `/${databasePage}`);
    await expect(cluster.getGroupRow(GROUP_ID)).toBeVisible();
    expect(nodeRequests).toHaveLength(0);

    await cluster.goto();
    await expect(diskMode(page, 'VDisks', 'DC')).toBeChecked();
    await expect(diskMode(page, 'PDisks', 'DC')).toBeChecked();
    await expect(page.getByTestId(/^[vp]disk-datacenter-legend$/)).toHaveCount(2);
});

async function openGroupPopup(page: Page) {
    await new StoragePage(page)
        .getGroupVDiskItems(GROUP_ID)
        .getByRole('link', {name: new RegExp(VDISK_ID)})
        .hover();
    return page.locator('.ydb-disk-popup_combined .ydb-disk-popup__panel');
}

test('database Storage Groups shows available location in both disk panels', async ({page}) => {
    await setupDatacenterDiskMocks(page, 'light');
    await new PageModel(page, databasePage, databaseStorage).goto();
    const panels = await openGroupPopup(page);
    await expectDiskPopupLocation(panels, {FQDN: 'dc-node', Rack: 'rack-a', Datacenter: 'DC-A'}, 2);
    await expect(panels.getByText('pile-a', {exact: true})).toHaveCount(2);
});

test('cluster Storage keeps placeholders when the node is missing from nodelist', async ({
    page,
}) => {
    await setupDatacenterDiskMocks(page, 'light', {nodes: []});
    await new StoragePage(page).goto({type: 'groups'});
    const panels = await openGroupPopup(page);
    const empty = EMPTY_DATA_PLACEHOLDER;
    await expectDiskPopupLocation(panels, {FQDN: empty, Rack: empty, Datacenter: empty}, 2);
});

async function expectDiskPopups(
    container: Locator,
    disks: {VDisk: string; PDisk: string},
    location: DiskLocation,
) {
    const page = container.page();
    for (const [kind, id] of Object.entries(disks)) {
        const disk = container.getByRole('link', {name: new RegExp(`^${kind} ${id}\\. Health`)});
        await disk.first().hover();
        const panel = page.locator('.ydb-disk-popup__panel').filter({hasText: id});
        await expectDiskPopupLocation(panel, location);
        await page.mouse.move(0, 0);
        await expect(panel).toBeHidden();
    }
}

for (const [title, path, params] of [
    ['the group page', '/storageGroup', {groupId: GROUP_ID}],
    ['the VDisk page', '/vDisk', {nodeId: NODE_ID, vDiskId: VDISK_ID, activeTab: 'storage'}],
    ['Node → Storage', `/node/${NODE_ID}/storage`, {}],
    ['PDisk → Storage', '/pDisk', {nodeId: NODE_ID, pDiskId: PDISK_ID, activeTab: 'storage'}],
] as const) {
    test(`hides missing location fields and DC mode on ${title}`, async ({page}) => {
        await setupDatacenterDiskMocks(page, 'light', {nodes: []});
        const storage = new PageModel(page, path, {database: DATABASE, type: 'groups'});
        await storage.goto({...params, ...dcModes});
        await expectDatabaseModes(page, path);
        const row = new StoragePage(page).getGroupRow(GROUP_ID);
        await expectDiskPopups(row, {VDisk: VDISK_ID, PDisk: `${NODE_ID}-${PDISK_ID}`}, {});
    });
}

test('database Storage Nodes shows only populated location fields in disk popovers', async ({
    page,
}) => {
    await setupDatacenterDiskMocks(page, 'light', {
        nodes: [{Id: 7000, Host: 'storage-node', Location: {Rack: ''}}],
    });
    await page.route('**/viewer/json/nodes?*', (route) =>
        route.fulfill({json: createMockStorageNodesResponse()}),
    );
    await new PageModel(page, databasePage, databaseStorage).goto({
        type: 'nodes',
        storageExpertMode: 1,
    });
    const disks = {PDisk: '7000-100', VDisk: '9000000000-1-0-0-1'};
    await expectDiskPopups(new StoragePage(page).table, disks, {FQDN: 'storage-node'});
});

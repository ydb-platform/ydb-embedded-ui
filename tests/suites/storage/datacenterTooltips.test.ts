import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import {StoragePage, expectDiskPopupLocation} from './StoragePage';
import {VDiskPage} from './VDiskPage';
import {setupDatacenterDiskMocks} from './datacenterMocks';
import {
    CLUSTER_VDISK_PAGE_PATH,
    DATABASE,
    DONOR_VDISK_ID,
    GROUP_ID,
    NODE_ID,
    PDISK_ID,
    VDISK_ID,
    setupPDiskInfoMock,
    setupVDiskBlobIndexStatMock,
} from './vdiskPageMocks';

test.use({viewport: {width: 1500, height: 1000}});

for (const theme of ['light', 'dark']) {
    test(`colors the donor tooltip from sysinfo without nodelist metadata in ${theme} theme`, async ({
        page,
    }) => {
        const {nodeListRequests} = await setupDatacenterDiskMocks(page, theme, {nodes: []});
        await setupPDiskInfoMock(page, {withSlotOnlyDonor: true});
        await page.goto(`/pDisk?nodeId=${NODE_ID}&pDiskId=${PDISK_ID}`);
        await page.locator('.ydb-pdisk-space-distribution__slot-wrapper a').first().hover();
        const popup = page
            .locator('.ydb-pdisk-space-distribution__vdisk-popup')
            .filter({visible: true});
        const label = popup.locator('.ydb-datacenter-label');
        await expect(label).toHaveText('DC-A');
        await expect(label).toHaveClass(/ydb-datacenter-color_color_turquoise/);
        await expect(label).not.toHaveClass(/ydb-datacenter-color_color_neutral/);
        expect(nodeListRequests).toHaveLength(1);
    });

    test(`uses datacenter labels in both disk tooltips in ${theme} theme`, async ({page}) => {
        const {nodeListRequests} = await setupDatacenterDiskMocks(page, theme);
        await page.goto(CLUSTER_VDISK_PAGE_PATH);

        for (const [kind, title] of [
            ['vdisk', 'VDisk'],
            ['pdisk', 'PDisk'],
        ] as const) {
            const disk = page
                .locator(`.ydb-storage-disks__${kind}-item .storage-disk-progress-bar`)
                .first();
            await disk.hover();
            const popup = page
                .locator('.ydb-disk-popup')
                .filter({has: page.getByRole('link', {name: `Go to ${title}`, exact: true})})
                .filter({visible: true})
                .last();
            const panel = popup
                .locator('.ydb-disk-popup__panel')
                .filter({has: page.getByText(title, {exact: true})});
            const label = panel.locator('.ydb-datacenter-label');
            await expect(label).toHaveText('DC-A');
            await expect(label).toHaveClass(/ydb-datacenter-color_color_turquoise/);
            await expect(label).toHaveCSS('height', '18px');
            await expect(panel.getByText('pile-a', {exact: true})).toBeVisible();
            await page.mouse.move(0, 0);
            await expect(popup).toBeHidden();
        }
        expect(nodeListRequests).toHaveLength(1);
    });
}

const donorNodeId = Number(NODE_ID) + 1;
const donor = {Id: donorNodeId, Host: '', Location: {DataCenter: 'dc-donor', Rack: 'donor-rack'}};

async function waitForDatabaseNodes(page: Page) {
    const response = await page.waitForResponse('**/viewer/json/nodelist?*');
    const params = new URL(response.url()).searchParams;
    expect(response.ok()).toBe(true);
    expect(params.get('database')).toBe(DATABASE);
    expect(params.has('include_storage')).toBe(false);
    await response.finished();
}

const recipientPage = {nodeId: NODE_ID, vDiskId: VDISK_ID};
const donorPage = {nodeId: donorNodeId, vDiskId: DONOR_VDISK_ID};
const missingLocation = (role: string) =>
    `hides ${role} location when the database nodelist has no storage nodes`;
const partialLocation = 'shows the donor rack and datacenter when its FQDN is empty';

for (const [title, current, peerId, nodes] of [
    [missingLocation('Donors'), recipientPage, DONOR_VDISK_ID, []],
    [missingLocation('Recipient'), donorPage, VDISK_ID, []],
    [partialLocation, recipientPage, DONOR_VDISK_ID, [donor]],
] as const) {
    test(title, async ({page}) => {
        await setupDatacenterDiskMocks(page, 'light', {nodes, donorNodeId});
        await setupVDiskBlobIndexStatMock(page);
        const [tablets] = await Promise.all([
            page.waitForResponse('**/vdisk/blobindexstat?*'),
            waitForDatabaseNodes(page),
            new VDiskPage(page).goto({...current, activeTab: 'tablets'}),
        ]);
        await tablets.finished();
        await expect(page.getByRole('tab', {name: 'Tablets', selected: true})).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const peer = page.getByTestId('vdisk-page-info').locator(`a[href*="vDiskId=${peerId}"]`);
        await peer.scrollIntoViewIfNeeded();
        await expect(peer).toBeInViewport();
        await page.mouse.move(0, 0);
        await peer.hover();
        const panels = page.locator('.ydb-disk-popup_combined .ydb-disk-popup__panel');
        const location = nodes.length ? {Rack: 'donor-rack', Datacenter: 'DC-DONOR'} : {};
        await expectDiskPopupLocation(panels, location, 2);
    });
}

const sysinfo = {Host: 'sysinfo-node', Location: {DataCenter: 'dc-sysinfo'}};
const fullSysinfo = {...sysinfo, Location: {...sysinfo.Location, Rack: 'sysinfo-rack'}};
const fromSysinfo = {FQDN: 'sysinfo-node', Datacenter: 'DC-SYSINFO'};
const fromNodelist = {FQDN: 'dc-node', Datacenter: 'DC-A', Rack: 'rack-a'};

for (const [title, mocks, expected] of [
    ['prefers Rack from sysinfo', {sysinfo: fullSysinfo}, {...fromSysinfo, Rack: 'sysinfo-rack'}],
    ['fills a missing Rack from nodelist', {sysinfo}, {...fromSysinfo, Rack: 'rack-a'}],
    ['hides Rack when both sources lack it', {sysinfo, nodes: []}, fromSysinfo],
    ['uses nodelist when sysinfo is unavailable', {sysinfo: null}, fromNodelist],
] as const) {
    test(`Space Distribution with a database URL ${title}`, async ({page}) => {
        await setupDatacenterDiskMocks(page, 'light', mocks);
        // Keep the cluster capability cached while navigating to the database PDisk.
        const storage = new StoragePage(page);
        await storage.goto({type: 'groups'});
        await expect(storage.getGroupRow(GROUP_ID)).toBeVisible();
        const nodesList = waitForDatabaseNodes(page);
        await page.evaluate(
            (url) => {
                window.history.pushState(null, '', url);
                window.dispatchEvent(new PopStateEvent('popstate'));
            },
            `/pDisk?nodeId=${NODE_ID}&pDiskId=${PDISK_ID}&database=${encodeURIComponent(DATABASE)}`,
        );
        await nodesList;
        await page.evaluate(() => document.fonts.ready);
        await page
            .locator(`.ydb-pdisk-space-distribution__slot-wrapper a[href*="vDiskId=${VDISK_ID}"]`)
            .hover();
        const popup = page
            .locator('.ydb-pdisk-space-distribution__vdisk-popup')
            .filter({visible: true});
        await expectDiskPopupLocation(popup, expected);
    });
}

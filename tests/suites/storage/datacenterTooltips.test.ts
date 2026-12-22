import {expect, test} from '@playwright/test';

import {StoragePage} from './StoragePage';
import {setupDatacenterDiskMocks} from './datacenterMocks';
import {
    CLUSTER_VDISK_PAGE_PATH,
    DATABASE,
    DONOR_VDISK_ID,
    GROUP_ID,
    NODE_ID,
    PDISK_ID,
    VDISK_ID,
    VDISK_PAGE_PATH,
    setupPDiskInfoMock,
    setupVDiskBlobIndexStatMock,
} from './vdiskPageMocks';

for (const theme of ['light', 'dark']) {
    test(`colors the donor tooltip from sysinfo without nodelist metadata in ${theme} theme`, async ({
        page,
    }) => {
        await page.setViewportSize({width: 1500, height: 1000});
        const {nodeListRequests} = await setupDatacenterDiskMocks(page, theme, false);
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
        await page.setViewportSize({width: 1500, height: 1000});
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

const recipientNodeId = Number(NODE_ID);
const donorNodeId = recipientNodeId + 1;

for (const {title, currentId, currentNodeId, peerId, donorAvailable} of [
    {
        title: 'hides Donors location when the database nodelist has no storage nodes',
        currentId: VDISK_ID,
        currentNodeId: recipientNodeId,
        peerId: DONOR_VDISK_ID,
    },
    {
        title: 'hides Recipient location when the database nodelist has no storage nodes',
        currentId: DONOR_VDISK_ID,
        currentNodeId: donorNodeId,
        peerId: VDISK_ID,
    },
    {
        title: 'shows the donor rack and datacenter when its FQDN is empty',
        currentId: VDISK_ID,
        currentNodeId: recipientNodeId,
        peerId: DONOR_VDISK_ID,
        donorAvailable: true,
    },
]) {
    test(title, async ({page}) => {
        await page.setViewportSize({width: 1500, height: 1000});
        await setupDatacenterDiskMocks(page, 'light', false);
        if (donorAvailable) {
            await page.route('**/viewer/json/nodelist?*', (route) =>
                route.fulfill({
                    json: [
                        {
                            Id: donorNodeId,
                            Host: '',
                            Location: {DataCenter: 'dc-donor', Rack: 'donor-rack'},
                        },
                    ],
                }),
            );
        }
        await setupVDiskBlobIndexStatMock(page);
        await page.route('**/storage/groups?*', (route) =>
            route.fulfill({
                json: {
                    StorageGroups: [
                        {
                            GroupId: GROUP_ID,
                            VDisks: [
                                {
                                    VDiskId: VDISK_ID,
                                    NodeId: recipientNodeId,
                                    Replicated: false,
                                    PDisk: {PDiskId: `${recipientNodeId}-${PDISK_ID}`},
                                    Donors: [
                                        {
                                            VDiskId: DONOR_VDISK_ID,
                                            NodeId: donorNodeId,
                                            DonorMode: true,
                                            PDisk: {PDiskId: `${donorNodeId}-${PDISK_ID}`},
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                },
            }),
        );
        const url = new URL(VDISK_PAGE_PATH, 'http://localhost');
        url.searchParams.set('activeTab', 'tablets');
        url.searchParams.set('nodeId', String(currentNodeId));
        url.searchParams.set('vDiskId', currentId);
        const nodesList = page.waitForResponse((response) =>
            response.url().includes('/viewer/json/nodelist?'),
        );
        const tablets = page.waitForResponse((response) =>
            response.url().includes('/vdisk/blobindexstat?'),
        );
        await page.goto(`${url.pathname}${url.search}`);
        const [nodesListResponse, tabletsResponse] = await Promise.all([nodesList, tablets]);
        const nodesListParams = new URL(nodesListResponse.url()).searchParams;
        expect(nodesListParams.get('database')).toBe(DATABASE);
        expect(nodesListParams.has('include_storage')).toBe(false);
        await Promise.all([nodesListResponse.finished(), tabletsResponse.finished()]);
        await expect(page.getByRole('tab', {name: 'Tablets', selected: true})).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const peer = page.getByTestId('vdisk-page-info').locator(`a[href*="vDiskId=${peerId}"]`);
        await peer.scrollIntoViewIfNeeded();
        await expect(peer).toBeInViewport();
        await page.mouse.move(0, 0);
        await peer.hover();
        const panels = page.locator('.ydb-disk-popup_combined .ydb-disk-popup__panel');
        await expect(panels).toHaveCount(2);
        await expect(panels.getByText('Node ID', {exact: true})).toHaveCount(2);
        await expect(panels.getByText('FQDN', {exact: true})).toHaveCount(0);
        if (donorAvailable) {
            await expect(panels.getByText('donor-rack', {exact: true})).toHaveCount(2);
            await expect(panels.getByText('DC-DONOR', {exact: true})).toHaveCount(2);
        } else {
            await expect(panels.getByText(/^(Datacenter|Rack)$/)).toHaveCount(0);
        }
    });
}

for (const {title, sysinfo, withNodeList, host, datacenter, rack} of [
    {
        title: 'prefers Rack from sysinfo',
        sysinfo: {Host: 'sysinfo-node', Location: {DataCenter: 'dc-sysinfo', Rack: 'sysinfo-rack'}},
        host: 'sysinfo-node',
        datacenter: 'DC-SYSINFO',
        rack: 'sysinfo-rack',
    },
    {
        title: 'fills a missing Rack from nodelist',
        sysinfo: {Host: 'sysinfo-node', Location: {DataCenter: 'dc-sysinfo'}},
        host: 'sysinfo-node',
        datacenter: 'DC-SYSINFO',
        rack: 'rack-a',
    },
    {
        title: 'hides Rack when both sources lack it',
        sysinfo: {Host: 'sysinfo-node', Location: {DataCenter: 'dc-sysinfo'}},
        withNodeList: false,
        host: 'sysinfo-node',
        datacenter: 'DC-SYSINFO',
        rack: undefined,
    },
    {
        title: 'uses nodelist when sysinfo is unavailable',
        sysinfo: undefined,
        host: 'dc-node',
        datacenter: 'DC-A',
        rack: 'rack-a',
    },
]) {
    test(`Space Distribution with a database URL ${title}`, async ({page}) => {
        await page.setViewportSize({width: 1500, height: 1000});
        await setupDatacenterDiskMocks(page, 'light', withNodeList);
        await page.route('**/viewer/json/sysinfo?*', (route) =>
            route.fulfill({
                json: sysinfo
                    ? {SystemStateInfo: [{NodeId: Number(NODE_ID), ...sysinfo}]}
                    : {Error: 'Undelivered'},
            }),
        );

        // The PDisk page reads the cluster-level capability to choose the API that returns slots.
        const storage = new StoragePage(page);
        await storage.goto({type: 'groups'});
        await expect(storage.getGroupRow(GROUP_ID)).toBeVisible();

        const nodesList = page.waitForResponse((response) => {
            const url = new URL(response.url());
            return (
                url.pathname.endsWith('/viewer/json/nodelist') &&
                url.searchParams.get('database') === DATABASE &&
                response.ok()
            );
        });
        await page.evaluate(
            (url) => {
                window.history.pushState(null, '', url);
                window.dispatchEvent(new PopStateEvent('popstate'));
            },
            `/pDisk?nodeId=${NODE_ID}&pDiskId=${PDISK_ID}&database=${encodeURIComponent(DATABASE)}`,
        );
        await (await nodesList).finished();
        await page.evaluate(() => document.fonts.ready);
        const slot = page.locator(
            `.ydb-pdisk-space-distribution__slot-wrapper a[href*="vDiskId=${VDISK_ID}"]`,
        );
        await slot.hover();
        const location = page
            .locator('.ydb-pdisk-space-distribution__vdisk-popup')
            .filter({visible: true})
            .locator('.ydb-disk-popup__location');
        await expect(location.getByText('FQDN', {exact: true})).toBeVisible();
        await expect(location.getByText(host, {exact: true})).toBeVisible();
        await expect(location.getByText('Datacenter', {exact: true})).toBeVisible();
        await expect(location.getByText(datacenter, {exact: true})).toBeVisible();
        const rackItem = location
            .locator('.g-definition-list__item')
            .filter({has: page.getByText('Rack', {exact: true})});
        if (rack === undefined) {
            await expect(rackItem).toHaveCount(0);
        } else {
            await expect(rackItem.locator('.g-definition-list__definition')).toHaveText(rack);
        }
    });
}

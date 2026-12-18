import {expect, test} from '@playwright/test';

import {EMPTY_DATA_PLACEHOLDER} from '../../../src/utils/emptyDataPlaceholder';

import {StoragePage} from './StoragePage';
import {setupDatacenterDiskMocks} from './datacenterMocks';
import {
    CLUSTER_VDISK_PAGE_PATH,
    DATABASE,
    GROUP_ID,
    NODE_ID,
    PDISK_ID,
    VDISK_ID,
    setupPDiskInfoMock,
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

for (const rack of ['sysinfo-rack', undefined]) {
    test(`Space Distribution in a database URL shows sysinfo location ${rack ? 'with Rack' : 'with a placeholder for missing Rack'}`, async ({
        page,
    }) => {
        await page.setViewportSize({width: 1500, height: 1000});
        await setupDatacenterDiskMocks(page, 'light');
        await page.route('**/viewer/json/sysinfo?*', (route) =>
            route.fulfill({
                json: {
                    SystemStateInfo: [
                        {
                            NodeId: Number(NODE_ID),
                            Host: 'sysinfo-node',
                            Location: {DataCenter: 'dc-sysinfo', Rack: rack},
                        },
                    ],
                },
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
        await expect(location.getByText('sysinfo-node', {exact: true})).toBeVisible();
        await expect(location.getByText('Datacenter', {exact: true})).toBeVisible();
        await expect(location.getByText('DC-SYSINFO', {exact: true})).toBeVisible();
        const rackItem = location
            .locator('.g-definition-list__item')
            .filter({has: page.getByText('Rack', {exact: true})});
        await expect(rackItem.locator('.g-definition-list__definition')).toHaveText(
            rack ?? EMPTY_DATA_PLACEHOLDER,
        );
        await expect(location.getByText('rack-a', {exact: true})).toHaveCount(0);
    });
}

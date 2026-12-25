import type {Page} from '@playwright/test';

import type {TSystemStateInfo} from '../../../src/types/api/nodes';
import type {TEvNodesInfo} from '../../../src/types/api/nodesList';

import {NODE_ID, setupPDiskInfoMock, setupVDiskPageMocks} from './vdiskPageMocks';

interface DatacenterMocks {
    nodes?: Readonly<TEvNodesInfo>;
    sysinfo?: TSystemStateInfo | null;
    donorNodeId?: number;
}

export async function setupDatacenterDiskMocks(
    page: Page,
    theme: string,
    {nodes, sysinfo, donorNodeId}: DatacenterMocks = {},
) {
    await page.addInitScript((value) => {
        localStorage.setItem('theme', value);
        localStorage.setItem('enableNewStorageView', 'true');
        localStorage.setItem(
            'storageGroupsSelectedColumns',
            JSON.stringify([
                {id: 'GroupId', selected: true},
                {id: 'VDisks', selected: true},
                {id: 'VDisksPDisks', selected: true},
                // Default columns missing from saved settings are treated as new and shown
                {id: 'PoolName', selected: false},
                {id: 'Erasure', selected: false},
                {id: 'Used', selected: false},
            ]),
        );
    }, theme);
    await setupVDiskPageMocks(page, {withDonors: donorNodeId !== undefined, donorNodeId});
    await setupPDiskInfoMock(page);
    const location = {DataCenter: 'dc-a', BridgePileName: 'pile-a', Rack: 'rack-a'};
    const node = {Host: 'dc-node', Location: location};
    const nodeListRequests: string[] = [];
    await page.route('**/viewer/json/nodelist?*', (route) => {
        nodeListRequests.push(route.request().url());
        return route.fulfill({json: nodes ?? [{Id: Number(NODE_ID), ...node}]});
    });
    const systemState = {NodeId: Number(NODE_ID), Roles: ['Storage'], ...(sysinfo ?? node)};
    const json = sysinfo === null ? {Error: 'Undelivered'} : {SystemStateInfo: [systemState]};
    await page.route('**/viewer/json/sysinfo?*', (route) => route.fulfill({json}));
    return {nodeListRequests};
}

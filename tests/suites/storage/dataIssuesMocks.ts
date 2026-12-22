import type {Page} from '@playwright/test';

import type {TNodesInfo} from '../../../src/types/api/nodes';
import type {StorageGroupsResponse} from '../../../src/types/api/storage';

export const DATA_ISSUES_GROUP_ID = '2181038080';

type GroupsResponseFactory = (url: URL) => StorageGroupsResponse;
type NodesResponseFactory = (url: URL) => Partial<TNodesInfo>;

interface DataIssuesMocks {
    groups?: GroupsResponseFactory;
    showGroupDisks?: boolean;
    nodes?: NodesResponseFactory;
    /** Version of the /viewer/nodes handler in the capabilities */
    nodesHandlerVersion?: number;
}

export function createGroupsResponse(
    extra: Partial<StorageGroupsResponse> = {},
): StorageGroupsResponse {
    return {
        TotalGroups: 1,
        FoundGroups: 1,
        StorageGroups: [{GroupId: DATA_ISSUES_GROUP_ID, PoolName: 'pool-ssd'}],
        ...extra,
    };
}

export const LONG_LIST_GROUPS_COUNT = 400;

export function getLongListGroupId(index: number) {
    return String(Number(DATA_ISSUES_GROUP_ID) + index);
}

/**
 * A page of a long list of groups. The table loads such a list in chunks, each chunk
 * (or several neighbouring ones) by a request of its own, so `getProblems` decides
 * by the rows the request asks for.
 */
export function createLongGroupsResponse(
    url: URL,
    getProblems: (rows: {from: number; to: number}) => string[],
): StorageGroupsResponse {
    const offset = Number(url.searchParams.get('offset')) || 0;
    const limit = Number(url.searchParams.get('limit')) || LONG_LIST_GROUPS_COUNT;
    const to = Math.min(offset + limit, LONG_LIST_GROUPS_COUNT);
    const problems = getProblems({from: offset, to});

    return {
        TotalGroups: LONG_LIST_GROUPS_COUNT,
        FoundGroups: LONG_LIST_GROUPS_COUNT,
        StorageGroups: Array.from({length: Math.max(to - offset, 0)}, (_, index) => ({
            GroupId: getLongListGroupId(offset + index),
            PoolName: 'pool-ssd',
        })),
        ...(problems.length > 0 ? {Problems: problems} : {}),
    };
}

export function createNodesResponse(extra: Partial<TNodesInfo> = {}): Partial<TNodesInfo> {
    return {
        TotalNodes: '2',
        FoundNodes: '2',
        Nodes: [
            {NodeId: 1, SystemState: {Host: 'storage-node-1', SystemState: 'Green'}},
            {NodeId: 2, SystemState: {Host: 'storage-node-2'}},
        ] as TNodesInfo['Nodes'],
        ...extra,
    };
}

/** Mocks everything the Storage and Nodes pages request, so the specs do not depend on cluster data */
export async function setupDataIssuesMocks(
    page: Page,
    {
        groups = () => createGroupsResponse(),
        showGroupDisks = false,
        nodes = () => createNodesResponse(),
        nodesHandlerVersion = 20,
    }: DataIssuesMocks,
) {
    const requests: URL[] = [];

    await page.addInitScript((showDisks) => {
        localStorage.setItem(
            'storageGroupsSelectedColumns',
            JSON.stringify([
                {id: 'GroupId', selected: true},
                {id: 'PoolName', selected: !showDisks},
                // Default columns missing from saved settings are treated as new and shown
                {id: 'Erasure', selected: false},
                {id: 'Used', selected: false},
                {id: 'VDisks', selected: showDisks},
            ]),
        );
        for (const key of ['nodesTableSelectedColumns', 'storageNodesSelectedColumns']) {
            localStorage.setItem(key, JSON.stringify(['NodeId', 'Host']));
        }
    }, showGroupDisks);

    await page.route('**/storage/groups?*', async (route) => {
        const url = new URL(route.request().url());
        requests.push(url);
        await route.fulfill({json: groups(url)});
    });

    await page.route('**/viewer/**', async (route) => {
        const url = new URL(route.request().url());
        let json: unknown = {};
        if (url.pathname.endsWith('/whoami')) {
            json = {UserSID: 'data-issues-test', IsMonitoringAllowed: true, IsViewerAllowed: true};
        } else if (url.pathname.endsWith('/capabilities')) {
            json = {Capabilities: {'/viewer/nodes': nodesHandlerVersion, '/storage/groups': 10}};
        } else if (url.pathname.endsWith('/nodelist')) {
            json = [
                {Id: 1, Host: 'storage-node-1'},
                {Id: 2, Host: 'storage-node-2'},
            ];
        } else if (url.pathname.endsWith('/tenantinfo')) {
            const database = url.searchParams.get('database') || '/local';
            json = {TenantInfo: [{Name: database, Type: 'Dedicated', Overall: 'Green'}]};
        } else if (url.pathname.endsWith('/describe')) {
            const path = url.searchParams.get('path') || '/local';
            json = {
                Path: path,
                PathDescription: {
                    Self: {Name: path.split('/').pop(), PathType: 'EPathTypeSubDomain'},
                },
            };
        } else if (url.pathname.endsWith('/nodes')) {
            requests.push(url);
            json = nodes(url);
        }
        await route.fulfill({json});
    });

    return requests;
}

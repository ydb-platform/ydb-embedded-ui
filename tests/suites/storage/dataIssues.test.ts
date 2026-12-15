import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

import {DataIssuesAlert} from '../../models/DataIssuesAlert';
import {DataIssuesToast} from '../../models/DataIssuesToast';
import {PageModel} from '../../models/PageModel';
import {getClipboardContent} from '../../utils/clipboard';
import {PaginatedTable} from '../paginatedTable/paginatedTable';

import {StoragePage} from './StoragePage';
import {
    DATA_ISSUES_GROUP_ID,
    LONG_LIST_GROUPS_COUNT,
    createGroupsResponse,
    createLongGroupsResponse,
    createNodesResponse,
    getLongListGroupId,
    setupDataIssuesMocks,
} from './dataIssuesMocks';

type StorageQuery = {type: 'groups' | 'nodes'} & Record<string, string>;

function waitForTableResponse(page: Page, type: StorageQuery['type']) {
    const path = type === 'nodes' ? '/viewer/json/nodes?' : '/storage/groups?';

    return page.waitForResponse((response) => response.url().includes(path) && response.ok());
}

/** Opens the Storage page and waits for the response the table is built from */
async function openStoragePage(page: Page, query: StorageQuery) {
    const storagePage = new StoragePage(page);
    const tableResponse = waitForTableResponse(page, query.type);
    await storagePage.goto(query);
    await tableResponse;

    return storagePage;
}

test.describe('Storage groups data issues', () => {
    test('shows no warning when the handler reports no problems', async ({page}) => {
        await setupDataIssuesMocks(page, {});
        const storagePage = await openStoragePage(page, {type: 'groups'});

        await expect(storagePage.getGroupRow(DATA_ISSUES_GROUP_ID)).toBeVisible();
        await expect(new DataIssuesToast(page).selector).toHaveCount(0);
    });

    test('warns that the list may be incomplete and names the problems', async ({page}) => {
        await setupDataIssuesMocks(page, {
            groups: () =>
                createGroupsResponse({
                    Problems: ['bsc-timeout', 'wb-incomplete-groups', 'bsc-pdisks-no-data'],
                }),
        });
        const storagePage = await openStoragePage(page, {type: 'groups'});

        // The rows the handler could collect are still shown
        await expect(storagePage.getGroupRow(DATA_ISSUES_GROUP_ID)).toBeVisible();

        const toast = new DataIssuesToast(page);
        await expect(toast.selector).toBeVisible();
        await expect(toast.selector.getByRole('heading')).toHaveText('Data warnings');
        await expect(toast.selector).toContainText('Some rows may be missing');
        await expect(toast.details).toHaveAttribute('aria-expanded', 'false');
        await expect(toast.codes).toBeHidden();

        const codes = 'bsc-pdisks-no-data\nbsc-timeout\nwb-incomplete-groups';
        await toast.details.click();
        await expect(toast.details).toHaveAttribute('aria-expanded', 'true');
        await expect(toast.codes).toHaveText(codes);
        await toast.copy.click();
        await expect.poll(() => getClipboardContent(page)).toBe(codes);

        await toast.details.click();
        await expect(toast.codes).toBeHidden();
        await toast.close.click();
        await expect(toast.selector).toHaveCount(0);
    });

    test('recreates a warning only when polling changes the set of problem codes', async ({
        page,
    }) => {
        await page.addInitScript(() => localStorage.setItem('auto-refresh-interval', '1000'));
        const response = {
            TotalGroups: 1,
            FoundGroups: 1,
            StorageGroupGroups: [{GroupName: 'ssd', GroupCount: '1'}],
            Problems: ['bsc-timeout', 'wb-incomplete-groups'],
        };
        await setupDataIssuesMocks(page, {groups: () => response});
        await openStoragePage(page, {type: 'groups', storageGroupsGroupBy: 'MediaType'});
        const toast = new DataIssuesToast(page);
        await toast.close.click();
        await expect(toast.selector).toHaveCount(0);

        // Wait for the table to render the next poll before checking that the toast stayed closed.
        response.Problems.reverse();
        response.StorageGroupGroups = [{GroupName: 'hdd', GroupCount: '1'}];
        await expect(page.getByText('hdd', {exact: true})).toBeVisible();
        await expect(toast.selector).toHaveCount(0);

        // A new code with the same summary must still bring the warning back.
        response.Problems = ['wb-incomplete-groups', 'bsc-error'];
        await toast.details.click();
        await expect(toast.codes).toHaveText('bsc-error\nwb-incomplete-groups');

        // Even when the summary is unchanged, new codes should trigger a fresh toast.
        response.Problems = ['bsc-timeout'];
        response.StorageGroupGroups = [{GroupName: 'ssd', GroupCount: '1'}];
        await expect(page.getByText('ssd', {exact: true})).toBeVisible();
        await expect(toast.codes).toHaveCount(0);
        await expect(toast.details).toHaveAttribute('aria-expanded', 'false');
        await toast.details.click();
        await expect(toast.codes).toHaveText('bsc-timeout');
    });

    test('shows the same warning again when switching to a cached database', async ({page}) => {
        const requests = await setupDataIssuesMocks(page, {
            groups: (url) => ({
                TotalGroups: 1,
                FoundGroups: 1,
                StorageGroupGroups: [
                    {
                        GroupName: url.searchParams.get('database') === '/dbA' ? 'ssd' : 'hdd',
                        GroupCount: '1',
                    },
                ],
                Problems: ['no-database-info'],
            }),
        });
        const switchDatabase = (database: string) =>
            page.evaluate((path) => {
                const url = new URL(window.location.href);
                url.searchParams.set('database', path);
                url.searchParams.set('schema', path);
                window.history.pushState(null, '', url);
                window.dispatchEvent(new PopStateEvent('popstate'));
            }, database);

        await new PageModel(page, 'database').goto({
            database: '/dbB',
            schema: '/dbB',
            databasePage: 'database',
            diagnosticsTab: 'storage',
            type: 'groups',
            storageGroupsGroupBy: 'MediaType',
        });
        const toast = new DataIssuesToast(page);
        await expect(page.getByText('hdd', {exact: true})).toBeVisible();
        await expect(toast.selector).toContainText('Filters were not applied');
        await toast.close.click();
        await expect(toast.selector).toHaveCount(0);

        await switchDatabase('/dbA');
        await expect(page.getByText('ssd', {exact: true})).toBeVisible();
        await toast.close.click();
        await expect(toast.selector).toHaveCount(0);

        await switchDatabase('/dbB');
        await expect(page.getByText('hdd', {exact: true})).toBeVisible();
        await expect(toast.selector).toContainText('Filters were not applied');
        await toast.details.click();
        await expect(toast.codes).toHaveText('no-database-info');

        await switchDatabase('/dbA');
        await expect(page.getByText('ssd', {exact: true})).toBeVisible();
        await expect(toast.codes).toHaveCount(0);
        await expect(toast.details).toHaveAttribute('aria-expanded', 'false');
        const groupRequests = requests.filter((url) => url.pathname.endsWith('/storage/groups'));
        expect(groupRequests.map((url) => url.searchParams.get('database'))).toEqual([
            '/dbB',
            '/dbA',
        ]);
    });

    test('removes the warning when the next response has no problems', async ({page}) => {
        let broken = true;
        await setupDataIssuesMocks(page, {
            groups: () => createGroupsResponse(broken ? {Problems: ['bsc-timeout']} : {}),
        });
        const storagePage = await openStoragePage(page, {type: 'groups'});

        const toast = new DataIssuesToast(page);
        await expect(toast.selector).toBeVisible();

        broken = false;
        const tableResponse = waitForTableResponse(page, 'groups');
        await page.reload();
        await tableResponse;

        await expect(storagePage.getGroupRow(DATA_ISSUES_GROUP_ID)).toBeVisible();
        await expect(toast.selector).toHaveCount(0);
    });

    test('shows the reason in place of the groups when grouping was not applied', async ({
        page,
    }) => {
        await setupDataIssuesMocks(page, {
            // Without BS controller the handler returns a plain list instead of groups
            groups: () =>
                createGroupsResponse({
                    Problems: ['bsc-timeout', 'bsc-storage-pools-no-data'],
                    NeedGroup: true,
                }),
        });
        await openStoragePage(page, {
            type: 'groups',
            storageGroupsGroupBy: 'MediaType',
        });

        // There are no groups to show, so the reason takes their place
        const alert = new DataIssuesAlert(page);
        await expect(alert.item('group-not-applied')).toBeVisible();
        await expect(alert.item('list-incomplete')).toBeVisible();
        const toast = new DataIssuesToast(page);
        await expect(toast.selector).toContainText('Some rows may be missing');
        await expect(toast.selector).toContainText('Grouping was not applied');
    });
});

test.describe('Storage groups data issues of a long list', () => {
    const BSC_TIMEOUT = ['bsc-timeout'];
    const CHUNK_SIZE = 20;
    const ROW_HEIGHT = 41;

    /** Where the table starts in the scrolled content: changes only if something above it does */
    function getTableContentOffset(page: Page) {
        return page.evaluate(() => {
            const container = document.querySelector('.ydb-cluster');
            const table = document.querySelector('.ydb-paginated-table__table');
            if (!container || !table) {
                return undefined;
            }

            return Math.round(
                table.getBoundingClientRect().top -
                    container.getBoundingClientRect().top +
                    container.scrollTop,
            );
        });
    }

    for (const expertMode of [false, true]) {
        test(`shows a middle chunk warning at the right scroll limit with expert mode ${expertMode ? 'on' : 'off'}`, async ({
            page,
        }) => {
            await page.setViewportSize({width: 900, height: 720});
            // Only the requests for the rows of the middle of the list report a problem
            const from = LONG_LIST_GROUPS_COUNT / 2 - 40;
            const to = LONG_LIST_GROUPS_COUNT / 2 + 40;
            await setupDataIssuesMocks(page, {
                showGroupDisks: true,
                groups: (url) =>
                    createLongGroupsResponse(url, (rows) =>
                        rows.from < to && rows.to > from ? BSC_TIMEOUT : [],
                    ),
            });
            const storagePage = await openStoragePage(page, {
                type: 'groups',
                storageExpertMode: expertMode ? '1' : '0',
                vdisksGroupBy: 'DriveType',
                pdisksGroupBy: 'DriveType',
            });
            const toast = new DataIssuesToast(page);

            // The first rows were loaded without problems
            await expect(storagePage.getGroupRow(getLongListGroupId(0))).toBeVisible();
            await expect(page.locator('.ydb-storage-expert-mode-panel')).toHaveCount(
                expertMode ? 1 : 0,
            );
            await expect(toast.selector).toHaveCount(0);
            // WebKit can scroll back to the auto-focused search field as the first rows load.
            await page.getByRole('textbox', {name: 'Group ID, Pool name'}).blur();
            const tableOffset = await getTableContentOffset(page);
            const container = page.locator('.ydb-cluster');
            const rightLimit = await container.evaluate((element) => {
                element.scrollTo({left: element.scrollWidth, behavior: 'instant'});
                return element.scrollWidth - element.clientWidth;
            });
            expect(rightLimit).toBeGreaterThan(0);
            await expect
                .poll(() => container.evaluate((element) => element.scrollLeft))
                .toBe(rightLimit);

            await new PaginatedTable(page).scrollToMiddle();
            await expect(
                storagePage.getGroupRow(getLongListGroupId(LONG_LIST_GROUPS_COUNT / 2)),
            ).toBeVisible();

            // A warning that appears during scrolling stays in the viewport.
            await expect(toast.selector).toBeInViewport({ratio: 1});
            await expect(toast.selector).toContainText('Some rows may be missing');
            await toast.details.click();
            await expect(toast.codes).toHaveText('bsc-timeout');
            expect(
                await container.evaluate((element) => element.scrollWidth - element.clientWidth),
            ).toBe(rightLimit);
            expect(await container.evaluate((element) => element.scrollLeft)).toBe(rightLimit);
            // Nothing was inserted above the table, so its rows did not move
            expect(await getTableContentOffset(page)).toBe(tableOffset);
        });
    }

    test('keeps the warning of the first chunk while its rows are rendered', async ({page}) => {
        // Only the request that starts the list reports a problem, the following ones are clean
        let cleanChunkRequested = false;
        await setupDataIssuesMocks(page, {
            groups: (url) =>
                createLongGroupsResponse(url, (rows) => {
                    if (rows.from === 0) {
                        return BSC_TIMEOUT;
                    }
                    cleanChunkRequested = true;
                    return [];
                }),
        });
        const storagePage = await openStoragePage(page, {type: 'groups'});
        const toast = new DataIssuesToast(page);
        const table = new PaginatedTable(page);

        await expect(storagePage.getGroupRow(getLongListGroupId(0))).toBeVisible();
        await expect(toast.selector).toBeVisible();
        await page.getByRole('textbox', {name: 'Group ID, Pool name'}).blur();
        const tableOffset = await getTableContentOffset(page);

        // Clean neighbouring chunks arrive after the first one and do not erase its warning
        await table.scrollToPosition(600);
        await expect.poll(() => cleanChunkRequested).toBe(true);
        await expect(storagePage.getGroupRow(getLongListGroupId(25))).toBeVisible();
        await expect(toast.selector).toBeVisible();

        // A few chunks further the first chunk is still kept loaded, but its rows are not in the table:
        // the warning is about the rendered rows only
        await table.scrollToPosition(ROW_HEIGHT * 5 * CHUNK_SIZE);
        await expect(storagePage.getGroupRow(getLongListGroupId(5 * CHUNK_SIZE))).toBeVisible();
        await expect(storagePage.getGroupRow(getLongListGroupId(0))).toHaveCount(0);
        await expect(toast.selector).toHaveCount(0);
        expect(await getTableContentOffset(page)).toBe(tableOffset);

        // Far away the first chunk is not even mounted
        await table.scrollToBottom();
        await expect(
            storagePage.getGroupRow(getLongListGroupId(LONG_LIST_GROUPS_COUNT - 1)),
        ).toBeVisible();
        await expect(toast.selector).toHaveCount(0);
        expect(await getTableContentOffset(page)).toBe(tableOffset);

        // Back at the rows that were loaded with the problem
        await table.scrollToPosition(0);
        await expect(storagePage.getGroupRow(getLongListGroupId(0))).toBeVisible();
        await expect(toast.selector).toBeVisible();
        expect(await getTableContentOffset(page)).toBe(tableOffset);
    });
});

test.describe('Storage nodes data issues', () => {
    test('warns about disks of unavailable nodes and nodes that did not answer in time', async ({
        page,
    }) => {
        await setupDataIssuesMocks(page, {
            nodes: () =>
                createNodesResponse({
                    Problems: ['bsc-timeout', 'bsc-pdisks-no-data', 'wb-incomplete'],
                }),
        });
        const storagePage = await openStoragePage(page, {type: 'nodes'});

        await expect(storagePage.table.getByText('storage-node-1', {exact: true})).toBeVisible();

        const toast = new DataIssuesToast(page);
        await expect(toast.selector).toBeVisible();
        await expect(toast.selector).toContainText('Some nodes did not respond in time');
        await toast.details.click();
        await expect(toast.codes).toHaveText('bsc-pdisks-no-data\nbsc-timeout\nwb-incomplete');
        await storagePage.selectEntityType('Groups');
        await expect(storagePage.getGroupRow(DATA_ISSUES_GROUP_ID)).toBeVisible();
        await expect(toast.selector).toHaveCount(0);
    });
});

import {readFile} from 'node:fs/promises';

import {expect, test} from '@playwright/test';
import type {Download, Page, Route} from '@playwright/test';
import {colord} from 'colord';

import {backend, database} from '../../../utils/constants';
import {pressTabHotkey} from '../../../utils/queryHotkeys';
import {toggleEditorSetting} from '../../../utils/toggleExperiment';
import {Sidebar} from '../../sidebar/Sidebar';
import {QueryEditorMode, TenantPage} from '../TenantPage';

import {ButtonNames} from './models/QueryEditor';
import type {QueryEditor} from './models/QueryEditor';

const queryUrl = `${backend}/viewer/json/query?*`;
const plan = {
    meta: {version: '0.2', type: 'query'},
    Plan: {'Node Type': 'Query', Plans: [{'Node Type': 'ResultSet', PlanNodeId: 1}]},
    SimplifiedPlan: {
        'Node Type': 'Query',
        Plans: [
            {
                'Node Type': 'Scan',
                Operators: [{Name: 'Scan', 'A-Rows': 0, 'E-Rows': 2, 'E-Cost': null, 'E-Size': ''}],
                Plans: [{'Node Type': 'Filter', Operators: [{Name: 'Filter', 'A-Cpu': 0}]}],
            },
        ],
    },
};
const makeResponse = () => ({
    plan,
    ast: '(return (Int32 1))',
    result: [{columns: [{name: 'value', type: 'Int32'}], rows: [[1]], truncated: false}],
    stats: {DurationUs: '500000', Executions: [{DurationUs: '500000'}]},
});
const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="100"><text x="10" y="50">Current plan</text></svg>';

async function readDownload(download: Download) {
    const path = await download.path();
    if (!path) {
        throw new Error('Expected a downloaded file');
    }
    return readFile(path, 'utf8');
}

function mainViews(page: Page) {
    return page.locator('.ydb-query-result__controls-left .g-segmented-radio-group');
}
function planViews(page: Page) {
    return page.locator('.ydb-query-plan__switcher');
}
async function selectView(page: Page, name: string) {
    await mainViews(page).getByRole('radio', {name, exact: true}).check();
}
async function trackSvgUrls(page: Page) {
    return page.evaluateHandle(() => {
        const urls = {created: [] as string[], revoked: [] as string[], failNextViewer: false};
        const create = URL.createObjectURL.bind(URL);
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = (blob) => {
            if (urls.failNextViewer && blob instanceof Blob && blob.type === 'text/html') {
                urls.failNextViewer = false;
                throw new Error('Failed to create viewer URL');
            }
            const url = create(blob);
            if (blob instanceof Blob && ['image/svg+xml', 'text/html'].includes(blob.type)) {
                urls.created.push(url);
            }
            return url;
        };
        URL.revokeObjectURL = (url) => {
            if (urls.created.includes(url)) {
                urls.revoked.push(url);
            }
            revoke(url);
        };
        return urls;
    });
}
async function openEditor(page: Page) {
    const tenant = new TenantPage(page);
    await tenant.gotoQueryEditor({schema: database, database});
    return tenant.queryEditor;
}
async function analyze(editor: QueryEditor) {
    await editor.explainAnalyze('SELECT 1;', 'query');
    await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
}

test.describe('Query editor regressions @query-editor-redesign', () => {
    test('New query stays beside Run on desktop and usable in a narrow pane', async ({page}) => {
        await page.setViewportSize({width: 1440, height: 900});
        const editor = await openEditor(page);
        const run = editor.getQueryActionButton(ButtonNames.Run);
        const newQuery = page.getByTestId('new-sql-dropdown-switcher');
        await expect
            .poll(() =>
                run.or(newQuery).evaluateAll((buttons) => {
                    const [first, second] = buttons.map((button) => button.getBoundingClientRect());
                    return (
                        buttons.length === 2 &&
                        first.top < second.bottom &&
                        second.top < first.bottom
                    );
                }),
            )
            .toBe(true);

        await page.setViewportSize({width: 560, height: 800});
        await expect(newQuery).toBeInViewport({ratio: 1});
        await newQuery.click();
        await expect(page.getByRole('menuitem', {name: 'Tables', exact: true})).toBeVisible();
    });

    test('resizes columns locally and resets widths for another view or result', async ({page}) => {
        const editor = await openEditor(page);
        await page.route(queryUrl, (route) => route.fulfill({json: makeResponse()}));
        await editor.explain('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        const headers = page.locator('.ydb-query-simplified-plan th');
        const cells = page.locator('.ydb-query-simplified-plan tbody tr').first().locator('td');
        await expect(cells.nth(2)).toHaveText('0');
        await expect(cells.nth(3)).toHaveText('');
        await expect(headers.first()).toHaveCSS('font-weight', '500');
        await expect(headers.first()).toHaveCSS('height', '40px');
        await expect(cells.first()).toHaveCSS('height', '30px');
        const widths = () =>
            headers.evaluateAll((elements) =>
                elements.map((element) => element.getBoundingClientRect().width),
            );
        await page.setViewportSize({width: 1440, height: 900});
        const before = await widths();
        await page.setViewportSize({width: 1640, height: 900});
        await expect.poll(async () => (await widths())[0]).toBeGreaterThan(before[0]);
        expect((await widths()).slice(1)).toEqual([89, 89, 89, 89, 85]);
        const resizeMetric = async () => {
            const handle = headers.nth(1).locator('.gt-resize-handle');
            await handle.hover();
            const box = await handle.boundingBox();
            if (!box) {
                throw new Error('Missing column resize handle');
            }
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, {steps: 4});
            await expect.poll(async () => (await widths())[1]).toBe(129);
            await page.mouse.up();
        };
        await resizeMetric();
        const manual = await widths();
        await page.setViewportSize({width: 1000, height: 800});
        expect(await widths()).toEqual(manual);
        expect(
            await page
                .locator('.ydb-query-simplified-plan')
                .evaluate((element) => element.scrollWidth > element.clientWidth),
        ).toBe(true);
        await editor.explain('SELECT 2;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        expect((await widths()).slice(1)).toEqual([89, 89, 89, 89, 85]);
        await resizeMetric();
        await headers.nth(1).locator('.gt-resize-handle').dblclick();
        expect((await widths())[1]).toBe(89);
        await resizeMetric();
        await selectView(page, 'AST');
        await selectView(page, 'Query Plan');
        expect((await widths()).slice(1)).toEqual([89, 89, 89, 89, 85]);
    });

    test('SVG stage clicks preserve keyboard scrolling and editor tab shortcuts', async ({
        page,
    }) => {
        const tenant = new TenantPage(page);
        await tenant.gotoQueryEditor({schema: database, database, mode: QueryEditorMode.MultiTab});
        await page.route(queryUrl, (route) => route.fulfill({json: makeResponse()}));
        await page.route('**/plan2svg?*', (route) =>
            route.fulfill({
                contentType: 'image/svg+xml',
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="1600"><rect class="stage" width="100" height="40"/></svg>',
            }),
        );
        await analyze(tenant.queryEditor);
        await selectView(page, 'Execution Plan');
        const stage = page
            .getByTitle('Execution Plan', {exact: true})
            .contentFrame()
            .frameLocator('iframe')
            .locator('rect.stage');

        await stage.click();
        await page.keyboard.press('PageDown');
        await expect.poll(() => stage.evaluate(() => window.scrollY)).toBeGreaterThan(0);
        await pressTabHotkey(page, 'saveQueryAs');
        await expect(tenant.saveQueryDialog.isVisible()).resolves.toBe(true);
        await tenant.saveQueryDialog.clickCancel();

        await stage.click();
        await pressTabHotkey(page, 'newTab');
        const {editorTabs} = tenant.queryEditor;
        await expect.poll(() => editorTabs.getTabCount()).toBe(2);
        await expect(editorTabs.getActiveTabTitle()).resolves.toBe('New Query 1');
    });

    test('fullscreen SVG restores clamped offsets until the user scrolls each axis', async ({
        page,
    }) => {
        await page.setViewportSize({width: 1000, height: 720});
        const editor = await openEditor(page);
        await page.route(queryUrl, (route) => route.fulfill({json: makeResponse()}));
        await page.route('**/plan2svg?*', (route) =>
            route.fulfill({
                contentType: 'image/svg+xml',
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>',
            }),
        );
        await analyze(editor);
        await selectView(page, 'Execution Plan');
        const root = page
            .getByTitle('Execution Plan', {exact: true})
            .contentFrame()
            .frameLocator('iframe')
            .locator('svg');
        const readPosition = () => root.evaluate(() => [window.scrollX, window.scrollY]);
        const enter = page.getByRole('button', {name: 'Fullscreen', exact: true});
        const close = page.locator('.ydb-fullscreen__close-button');
        await root.evaluate(() => window.scrollTo(560, 500));
        await expect.poll(readPosition).toEqual([560, 500]);
        await enter.click();
        await expect
            .poll(async () => {
                const [x, y] = await readPosition();
                return x > 0 && x < 560 && y > 0 && y < 500;
            })
            .toBe(true);
        await close.click();
        await expect.poll(readPosition).toEqual([560, 500]);

        await enter.click();
        await expect(close).toBeVisible();
        await root.evaluate(() => window.scrollTo(100, window.scrollY));
        await expect.poll(async () => (await readPosition())[0]).toBe(100);
        await close.click();
        await expect.poll(readPosition).toEqual([100, 500]);
    });

    test('SVG viewing and download preserve theme, isolation and fullscreen controls', async ({
        page,
    }) => {
        await page.addInitScript(() => localStorage.setItem('theme', 'light'));
        const editor = await openEditor(page);
        const urls = await trackSvgUrls(page);
        const actions: string[] = [];
        let conversions = 0;
        let externalRequests = 0;
        await page.context().route('https://example.invalid/**', (route) => {
            externalRequests++;
            return route.abort();
        });
        const documentSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1600">
            <text x="10" y="50" fill="var(--stage-text, #111)"><title>Stage details</title>Current plan</text>
            <style>
                g.selected rect.stage, rect.stage.selected { fill: #33FFFF; }
                path.conn.selected { fill: #33FFFF; stroke: #33FFFF; }
            </style>
            <g><rect class="stage" width="100" height="24" fill="gray" onmouseover="this.setAttribute('fill', 'orange')"/></g>
            <path class="conn selected" d="M110 10h10v10z"/>
            <script>
                document.documentElement.setAttribute("data-controls-ready", "true");
                window.addEventListener("click", (event) => {
                    event.target.parentElement.classList.toggle("selected");
                    document.documentElement.classList.toggle("folded");
                });
            </script>
            <image href="https://example.invalid/blocked" width="1" height="1" onerror="document.documentElement.setAttribute('data-network-blocked', 'true')"/>
        </svg>`;
        await page.route(queryUrl, (route) => {
            actions.push(route.request().postDataJSON().action);
            return route.fulfill({json: makeResponse()});
        });
        await page.route('**/plan2svg?*', (route) => {
            conversions++;
            return route.fulfill({contentType: 'image/svg+xml', body: documentSvg});
        });
        await editor.explain('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        await selectView(page, 'Execution Plan');
        const viewer = page.getByTitle('Execution Plan', {exact: true});
        const open = page.getByRole('link', {name: 'Open in new tab', exact: true});
        await expect(viewer).toBeVisible();
        const frame = viewer.contentFrame().locator('iframe');
        const embeddedSvg = frame.contentFrame().locator('svg');
        const stage = embeddedSvg.locator('rect.stage');
        const connection = embeddedSvg.locator('path.conn');
        const themeColor = async (token: string) =>
            colord(
                await viewer.evaluate(
                    (el, name) => getComputedStyle(el).getPropertyValue(name).trim(),
                    token,
                ),
            ).toRgbString();
        const checkSelection = async () => {
            const selection = await themeColor('--g-color-base-selection');
            await stage.hover();
            await expect(stage).toHaveAttribute('fill', 'orange');
            await stage.click();
            await expect(stage).toHaveCSS('fill', selection);
            await expect(connection).toHaveCSS('fill', selection);
            await expect(connection).toHaveCSS('stroke', await themeColor('--g-color-line-brand'));
        };
        await checkSelection();
        const lightSource = await viewer.getAttribute('src');
        expect((await urls.jsonValue()).created).toHaveLength(2);
        const sidebar = new Sidebar(page);
        const enterFullscreen = page.getByRole('button', {name: 'Fullscreen', exact: true});
        const fullscreen = page.locator('.ydb-fullscreen_fullscreen');
        await enterFullscreen.click();
        await expect(fullscreen).toBeVisible();
        await sidebar.clickSettings();
        await page.getByRole('radio', {name: 'Dark', exact: true}).check();
        await sidebar.closeDrawer();
        await expect(fullscreen).toBeVisible();
        await fullscreen.locator('.ydb-fullscreen__close-button').click();
        await expect(viewer).not.toHaveAttribute('src', lightSource || '');
        await expect.poll(async () => (await urls.jsonValue()).revoked).toContain(lightSource);
        expect((await urls.jsonValue()).created).toHaveLength(4);
        await checkSelection();
        await expect(embeddedSvg).toHaveAttribute('data-network-blocked', 'true');
        const source = await frame.getAttribute('src');
        const expectedDownload = await embeddedSvg
            .locator('style#ydb-query-plan-palette')
            .evaluate((palette, fixture) => {
                const expected = new DOMParser().parseFromString(fixture, 'image/svg+xml');
                expected.documentElement.prepend(expected.importNode(palette, true));
                return new XMLSerializer().serializeToString(expected);
            }, documentSvg);
        const background = await themeColor('--g-color-base-background');
        await expect(embeddedSvg).toHaveCSS('background-color', background);
        const popupPromise = page.context().waitForEvent('page');
        await open.click();
        const popup = await popupPromise;
        const darkViewer = popup.url();
        try {
            const nativeSvg = popup.frameLocator('iframe').locator('svg');
            await expect(nativeSvg.locator('title')).toHaveText('Stage details');
            await expect(nativeSvg).toHaveAttribute('data-controls-ready', 'true');
            await expect(nativeSvg).toHaveAttribute('data-network-blocked', 'true');
            await expect(nativeSvg).toHaveCSS('background-color', background);
            expect(await popup.evaluate(() => window.opener === null)).toBe(true);
            expect(
                await nativeSvg.evaluate(() => {
                    try {
                        return window.localStorage.length;
                    } catch {
                        return 'isolated';
                    }
                }),
            ).toBe('isolated');
            expect(externalRequests).toBe(0);
            expect(await popup.locator('iframe').getAttribute('src')).toBe(source);
        } finally {
            await popup.close();
            await page.bringToFront();
        }
        await expect(open).toHaveAttribute('href', darkViewer);
        await expect(open).toHaveAttribute('target', '_blank');
        await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
        for (const method of ['keyboard', 'middle-click']) {
            const reopenedPromise = page.context().waitForEvent('page');
            if (method === 'keyboard') {
                await open.press('Enter');
            } else {
                await open.click({button: 'middle'});
            }
            const reopened = await reopenedPromise;
            try {
                const nativeSvg = reopened.frameLocator('iframe').locator('svg');
                await expect(nativeSvg).toHaveAttribute('data-controls-ready', 'true');
                await expect(nativeSvg).toHaveAttribute('data-network-blocked', 'true');
                expect(await reopened.evaluate(() => window.opener === null)).toBe(true);
                expect(reopened.url()).toBe(darkViewer);
            } finally {
                await reopened.close();
                await page.bringToFront();
            }
        }
        expect(externalRequests).toBe(0);
        expect((await urls.jsonValue()).created).toHaveLength(4);
        await page.setViewportSize({width: 1000, height: 720});
        const scrollPosition = () => embeddedSvg.evaluate(() => [window.scrollX, window.scrollY]);
        await embeddedSvg.evaluate(() => window.scrollTo(120, 130));
        await expect.poll(scrollPosition).toEqual([120, 130]);
        await enterFullscreen.click();
        await expect(fullscreen).toBeVisible();
        await expect(embeddedSvg).toHaveClass('folded');
        await expect(stage).toHaveCSS('fill', await themeColor('--g-color-base-selection'));
        await expect.poll(scrollPosition).toEqual([120, 130]);
        await embeddedSvg.evaluate(() => window.scrollTo(0, 0));
        await stage.click();
        await expect(stage).toHaveCSS('fill', 'rgb(255, 165, 0)');
        const close = fullscreen.locator('.ydb-fullscreen__close-button');
        const download = page.getByRole('button', {name: 'Download .SVG', exact: true});
        const downloadBounds = await download.boundingBox();
        const closeBounds = await close.boundingBox();
        if (!downloadBounds || !closeBounds) {
            throw new Error('Missing fullscreen controls');
        }
        expect(downloadBounds.x + downloadBounds.width).toBeLessThanOrEqual(closeBounds.x);
        const downloadPromise = page.waitForEvent('download');
        await download.click();
        const file = await downloadPromise;
        expect(file.suggestedFilename()).toBe('query-plan.svg');
        expect(await readDownload(file)).toBe(expectedDownload);
        await expect(fullscreen).toBeVisible();
        await stage.click();
        await expect(embeddedSvg).toHaveClass('folded');
        await embeddedSvg.evaluate(() => window.scrollTo(100, 110));
        await page.keyboard.press('Escape');
        await expect(fullscreen).toHaveCount(0);
        await expect(embeddedSvg).toHaveClass('folded');
        await expect.poll(scrollPosition).toEqual([100, 110]);
        // A shorter plan fits in fullscreen, then regains its scroll position on exit.
        await embeddedSvg.evaluate((root) => root.setAttribute('height', '550'));
        await enterFullscreen.click();
        await expect.poll(scrollPosition).toEqual([100, 0]);
        await close.click();
        await expect(fullscreen).toHaveCount(0);
        await expect.poll(scrollPosition).toEqual([100, 110]);
        const {created} = await urls.jsonValue();
        await selectView(page, 'Query Plan');
        await expect
            .poll(async () => (await urls.jsonValue()).revoked)
            .toEqual(expect.arrayContaining(created));
        await selectView(page, 'Execution Plan');
        await expect(viewer).toBeVisible();
        expect(actions).toEqual(['explain-query']);
        expect(conversions).toBe(1);
    });

    test('Plan-only fallback preserves explicit choices until the next execution', async ({
        page,
    }) => {
        await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
        const editor = await openEditor(page);
        let hasTable = false;
        await page.route(queryUrl, (route) =>
            route.fulfill({
                json: hasTable
                    ? makeResponse()
                    : {...makeResponse(), plan: {meta: plan.meta, Plan: plan.Plan}},
            }),
        );
        await editor.explain('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        const views = planViews(page);
        await expect(views.getByRole('radio', {name: 'Graph', exact: true})).toBeChecked();
        await expect(
            page.locator('.ydb-gravity-graph__block-content').filter({hasText: 'ResultSet'}),
        ).toBeVisible();
        await views.getByRole('radio', {name: 'Table', exact: true}).check();
        await expect(
            page.getByText('There is no Query Plan for the request', {exact: true}),
        ).toBeVisible();
        await selectView(page, 'AST');
        await selectView(page, 'Query Plan');
        await expect(views.getByRole('radio', {name: 'Table', exact: true})).toBeChecked();
        await views.getByRole('radio', {name: 'JSON', exact: true}).check();
        const json = page.locator('.ydb-query-json-viewer');
        await expect(json.locator('.g-ru-cell__key').first()).toHaveCSS(
            'color',
            'rgb(156, 220, 254)',
        );
        await expect(json.locator('.g-ru-cell__value_type_string').first()).toHaveCSS(
            'color',
            'rgb(206, 145, 120)',
        );
        await expect(json.locator('.unipika').first()).toHaveCSS('color', 'rgb(128, 128, 128)');
        await selectView(page, 'AST');
        await selectView(page, 'Query Plan');
        await expect(views.getByRole('radio', {name: 'JSON', exact: true})).toBeChecked();
        await editor.clickExplainButton();
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        await expect(views.getByRole('radio', {name: 'Graph', exact: true})).toBeChecked();
        hasTable = true;
        await editor.clickExplainButton();
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        await expect(views.getByRole('radio', {name: 'Table', exact: true})).toBeChecked();
        await expect(page.locator('.ydb-query-simplified-plan th')).toHaveCount(6);
    });

    test('disabled plan opens settings without rerunning the query', async ({page}) => {
        const editor = await openEditor(page);
        await toggleEditorSetting(page, 'off', 'Query Streaming');
        await editor.clickGearButton();
        await editor.settingsDialog.changeStatsLevel('basic');
        await editor.settingsDialog.clickButton(ButtonNames.Apply);
        let requests = 0;
        let conversions = 0;
        await page.route(queryUrl, (route) => {
            if (!route.request().postDataJSON().query?.includes('SELECT 1;')) {
                return route.continue();
            }
            requests++;
            return route.fulfill({json: {result: makeResponse().result}});
        });
        await page.route('**/plan2svg?*', (route) => {
            conversions++;
            return route.abort();
        });
        await editor.run('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        const placeholder = page.locator('.ydb-query-data-not-enabled');
        for (const section of ['Query Plan', 'Execution Plan']) {
            await selectView(page, section);
            await expect(
                placeholder.getByText('Query plan not enabled', {exact: true}),
            ).toBeVisible();
            await expect(planViews(page)).toHaveCount(0);
        }
        const description = placeholder.locator('.ydb-query-data-not-enabled__description');
        await expect(description).toContainText('Select Full mode');
        await expect(description).toHaveCSS('font-size', '13px');
        await expect(description).toHaveCSS('line-height', '18px');
        await expect(description).toHaveCSS('font-weight', '400');
        await placeholder
            .getByRole('button', {name: 'Open query settings', exact: true})
            .press('Enter');
        await expect(page.locator('.ydb-query-settings-dialog')).toBeVisible();
        expect(requests).toBe(1);
        expect(conversions).toBe(0);
        await editor.settingsDialog.changeStatsLevel('full');
        await editor.settingsDialog.clickButton(ButtonNames.Apply);
        await expect(placeholder.getByText('Query plan not enabled', {exact: true})).toBeVisible();
        expect(requests).toBe(1);
        await editor.run('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        await selectView(page, 'Query Plan');
        await expect(placeholder).toHaveCount(0);
        await expect(
            page.getByText('There is no Query Plan for the request', {exact: true}),
        ).toBeVisible();
        expect(requests).toBe(2);
    });

    test('Analyze keeps parsed result sets, truncation and diagnostics', async ({page}) => {
        const editor = await openEditor(page);
        const response = makeResponse();
        await page.route(queryUrl, (route) => route.fulfill({json: response}));
        await analyze(editor);
        await selectView(page, 'Result 1');
        await expect(editor.resultTable.getCellValue(1, 2)).resolves.toBe('1');
        await expect(page.getByText('2 result rows/s', {exact: true})).toBeVisible();
        response.result[0].truncated = true;
        await analyze(editor);
        await selectView(page, 'Result 1');
        await expect(page.getByText('Truncated', {exact: true})).toBeVisible();
        await expect(page.getByText(/rows\/s/)).toHaveCount(0);
        response.result[0].truncated = false;
        response.result.push({
            columns: [{name: 'value', type: 'Int32'}],
            rows: [[2]],
            truncated: false,
        });
        await analyze(editor);
        await selectView(page, 'Result 2');
        await expect(page.getByText(/rows\/s/)).toHaveCount(0);
        await page.getByRole('tab', {name: /Result #2/}).click();
        await expect(editor.resultTable.getCellValue(1, 2)).resolves.toBe('2');
        const download = page.waitForEvent('download');
        await page.getByRole('button', {name: 'Diagnostics .JSON', exact: true}).click();
        expect(JSON.parse(await readDownload(await download))).toEqual({
            database,
            queryText: 'SELECT 1;',
            ast: response.ast,
            stats: response.stats,
            plan,
        });
        const error = {error: {message: 'Query failed in diagnostics test'}, issues: []};
        await page.route(queryUrl, (route) => route.fulfill({json: error}));
        await toggleEditorSetting(page, 'off', 'Query Streaming');
        await editor.run('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Failed')).resolves.toBe(true);
        const failedDownload = page.waitForEvent('download');
        await page.getByRole('button', {name: 'Diagnostics .JSON', exact: true}).click();
        expect(JSON.parse(await readDownload(await failedDownload))).toEqual({
            database,
            queryText: 'SELECT 1;',
            error,
        });
    });

    test('mocked SVG failure retries and a late response cannot replace the next execution', async ({
        page,
    }) => {
        const editor = await openEditor(page);
        const urls = await trackSvgUrls(page);
        // The second database is synthetic; bootstrap reads reuse the existing test database.
        await page.route(`${backend}/viewer/json/**`, (route) => {
            const url = new URL(route.request().url());
            for (const key of ['database', 'path']) {
                if (url.searchParams.get(key) === '/other') {
                    url.searchParams.set(key, database);
                }
            }
            return route.continue({url: url.toString()});
        });
        let queryNumber = 0;
        await page.route(queryUrl, (route) =>
            route.fulfill({
                json: {...makeResponse(), plan: {...plan, tables: [{name: String(++queryNumber)}]}},
            }),
        );
        let held: Route | undefined;
        let conversion = 0;
        const conversionDatabases: Array<string | null> = [];
        await page.route('**/plan2svg?*', async (route) => {
            conversion += 1;
            conversionDatabases.push(new URL(route.request().url()).searchParams.get('database'));
            if (conversion === 1) {
                await route.fulfill({status: 400, body: 'Conversion failed'});
            } else if (conversion === 2) {
                await route.fulfill({contentType: 'image/svg+xml', body: '<svg><broken></svg>'});
            } else if (conversion === 3) {
                held = route;
            } else {
                await route.fulfill({contentType: 'image/svg+xml', body: svg});
            }
        });
        await analyze(editor);
        await selectView(page, 'Execution Plan');
        await expect(page.locator('.ydb-execution-plan__error').getByRole('alert')).toBeVisible();
        await page.getByRole('button', {name: 'Retry', exact: true}).click();
        await expect(
            page.getByText('The execution plan could not be displayed', {exact: true}),
        ).toBeVisible();
        expect((await urls.jsonValue()).created).toHaveLength(0);
        await page.getByRole('button', {name: 'Retry', exact: true}).click();
        await expect.poll(() => Boolean(held)).toBe(true);
        await selectView(page, 'Query Plan');
        await page.evaluate(() => {
            const url = new URL(location.href);
            url.searchParams.set('database', '/other');
            history.pushState({}, '', url);
            dispatchEvent(new PopStateEvent('popstate'));
        });
        await editor.waitForEditorReady();
        await analyze(editor);
        await selectView(page, 'Execution Plan');
        const viewer = page.getByTitle('Execution Plan', {exact: true});
        await expect(viewer).toBeVisible();
        const currentSource = await viewer.getAttribute('src');
        if (!held || !currentSource) {
            throw new Error('Expected the delayed conversion and the current SVG');
        }
        await held.fulfill({
            contentType: 'image/svg+xml',
            body: svg.replace('Current plan', 'OLD PLAN'),
        });
        await expect(viewer).toHaveAttribute('src', currentSource);
        const text = viewer.contentFrame().frameLocator('iframe').locator('text');
        await expect(text).toHaveText('Current plan');
        await selectView(page, 'Query Plan');
        await urls.evaluate((state) => {
            Object.assign(state, {failNextViewer: true});
        });
        await selectView(page, 'Execution Plan');
        await expect(
            page.getByText('The execution plan could not be displayed', {exact: true}),
        ).toBeVisible();
        const {created, revoked} = await urls.jsonValue();
        expect(revoked).toEqual(expect.arrayContaining(created));
        expect(conversionDatabases).toEqual([database, database, database, '/other']);
        await page.getByRole('button', {name: 'Retry', exact: true}).click();
        await expect(text).toHaveText('Current plan');
        await expect(viewer).not.toHaveAttribute('src', currentSource);
        expect(conversion).toBe(5);
    });

    test('AST tooltip closes after mouse leave and stays available to keyboard', async ({page}) => {
        const editor = await openEditor(page);
        await page.route(queryUrl, (route) => route.fulfill({json: makeResponse()}));
        await editor.explain('SELECT 1;', 'query');
        await expect(editor.waitForStatus('Completed')).resolves.toBe(true);
        await mainViews(page).getByRole('radio', {name: 'AST', exact: true}).click();
        await expect(page.getByText(/AST \(Abstract Syntax Tree\)/)).toBeVisible();
        await page.mouse.move(0, 0);
        await expect(page.getByText(/AST \(Abstract Syntax Tree\)/)).toBeHidden();
        await selectView(page, 'Query Plan');
        await mainViews(page).getByRole('radio', {name: 'Query Plan', exact: true}).focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await expect(mainViews(page).getByRole('radio', {name: 'AST', exact: true})).toBeFocused();
        await expect(page.getByText(/AST \(Abstract Syntax Tree\)/)).toBeVisible();
        await page.keyboard.press('Tab');
        await expect(mainViews(page).getByText('AST', {exact: true})).not.toBeFocused();
        await mainViews(page).getByRole('radio', {name: 'AST', exact: true}).hover();
        await expect(page.getByText(/AST \(Abstract Syntax Tree\)/)).toBeVisible();
    });
});

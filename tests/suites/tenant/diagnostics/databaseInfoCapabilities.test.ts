import {expect} from '@playwright/test';

import {test} from '../../../fixtures/multiCluster';

test('updates additional database fields after Meta capabilities recover', async ({
    page,
    multiClusterUrl,
}) => {
    const database = '/Root/test-db';
    let metaAvailable = false;
    await page.addInitScript(() => localStorage.setItem('enableTenantNavigationV2', 'true'));
    await page.route('**/meta-api/capabilities', async (route) => {
        if (!metaAvailable) {
            await route.fulfill({status: 503, json: {message: 'Unavailable'}});
            return;
        }
        await route.fulfill({json: {Capabilities: {'/meta/test_database_info': 1}}});
    });
    const responses: Record<string, unknown> = {
        capabilities: {Capabilities: {}},
        whoami: {UserSID: 'test-user', IsDatabaseAllowed: true, IsViewerAllowed: true},
        db_clusters: {clusters: [{name: 'test'}]},
        databases: {databases: [{Name: database, Type: 'Dedicated', Overall: 'Green'}]},
        describe: {
            Status: 'StatusSuccess',
            Path: database,
            PathDescription: {Self: {Name: 'test-db', PathType: 'EPathTypeSubDomain'}},
        },
        nodelist: [],
    };
    await page.route(/\/meta-api\/(?:proxy\/cluster\/test|meta)\//, (route) => {
        const endpoint = new URL(route.request().url()).pathname.split('/').pop() ?? '';
        return route.fulfill({json: responses[endpoint] ?? {}});
    });

    const query = new URLSearchParams({
        clusterName: 'test',
        database,
        schema: database,
        databasePage: 'diagnostics',
        diagnosticsTab: 'overview',
        testDatabaseInfo: '1',
    });
    await page.goto(`${multiClusterUrl}/database?${query}`);

    const details = page.getByTestId('schema-object-info');
    await expect(details.getByText('Datacenters', {exact: true})).toBeVisible();
    await expect(details.getByText('Additional details', {exact: true})).toHaveCount(0);
    metaAvailable = true;
    const recovered = page.waitForResponse(
        (response) => response.url().endsWith('/meta-api/capabilities') && response.ok(),
    );
    await page.getByRole('button', {name: 'Retry Meta capabilities'}).click();
    await recovered;

    await expect(details.getByText('Additional details', {exact: true})).toBeVisible();
    await expect(details.getByText('Available', {exact: true})).toBeVisible();
});

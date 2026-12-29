import {getDatabaseRedirect, getLegacyClusterTenantsRedirect} from './legacyRedirects';

describe('legacyRedirects', () => {
    describe('getLegacyClusterTenantsRedirect', () => {
        test('redirects legacy cluster tenants tab to databases and preserves URL parts', () => {
            expect(
                getLegacyClusterTenantsRedirect({
                    pathname: '/cluster/tenants',
                    search: '?clusterName=my-cluster&backend=http%3A%2F%2Flocalhost%3A8765',
                    hash: '#health',
                }),
            ).toEqual({
                pathname: '/cluster/databases',
                search: '?clusterName=my-cluster&backend=http%3A%2F%2Flocalhost%3A8765',
                hash: '#health',
            });
        });

        test('keeps the environment prefix when redirecting cluster tenants tab', () => {
            expect(
                getLegacyClusterTenantsRedirect({
                    pathname: '/cloud-prod/cluster/tenants',
                    search: '?clusterName=my-cluster',
                    hash: '',
                }),
            ).toEqual({
                pathname: '/cloud-prod/cluster/databases',
                search: '?clusterName=my-cluster',
                hash: '',
            });
        });
    });

    describe('getDatabaseRedirect', () => {
        function redirect(search: string, pathname = '/database', initialPage = 'query') {
            return getDatabaseRedirect({pathname, search, hash: '#queries'}, initialPage);
        }

        test('normalizes the path and old parameters without losing the database scope or fragment', () => {
            const result = redirect(
                '?name=%2Flocal&schema=%2Flocal&tenantPage=diagnostics&diagnosticsTab=monitoring&backend=http%3A%2F%2Fhost&clusterName=c&databaseId=42&from=1&to=2',
                '/cloud-prod/tenant/',
            );
            expect(result?.pathname).toBe('/cloud-prod/database/');
            expect(result?.hash).toBe('#queries');
            expect(Object.fromEntries(new URLSearchParams(result?.search))).toEqual({
                database: '/local',
                schema: '/local',
                databasePage: 'database',
                diagnosticsTab: 'monitoring',
                backend: 'http://host',
                clusterName: 'c',
                databaseId: '42',
                from: '1',
                to: '2',
            });
            expect(redirect(result?.search ?? '', result?.pathname)).toBeUndefined();
        });

        test.each([
            'database',
            'monitoring',
            'topQueries',
            'storage',
            'network',
            'configs',
            'operations',
            'backups',
            'replications',
        ])('opens the moved %s tab on the database page', (tab) => {
            for (const prefix of ['tenantPage=diagnostics&', 'databasePage=diagnostics&', '']) {
                const result = redirect('?' + prefix + 'diagnosticsTab=' + tab);
                const params = new URLSearchParams(result?.search);
                expect(params.get('databasePage')).toBe('database');
                expect(params.get('diagnosticsTab')).toBe(tab);
                expect(params.has('tenantPage')).toBe(false);
            }
        });

        test.each([
            'overview',
            'topShards',
            'nodes',
            'tablets',
            'describe',
            'access',
            'storageUsage',
            'topicMonitoring',
            'streamingQueryMonitoring',
        ])('keeps %s in Diagnostics', (tab) => {
            const result = redirect('?tenantPage=diagnostics&diagnosticsTab=' + tab, '/tenant');
            expect(result?.pathname).toBe('/database');
            const params = new URLSearchParams(result?.search);
            expect(params.get('databasePage')).toBe('diagnostics');
            expect(params.get('diagnosticsTab')).toBe(tab);
        });

        test('distinguishes Network for a schema object from Network for the database', () => {
            const link = '?name=/db&tenantPage=diagnostics&diagnosticsTab=network&schema=';
            expect(redirect(link + '/db')?.search).toContain('databasePage=database');
            expect(redirect(link + '/db/store')?.search).toContain('databasePage=diagnostics');
            for (const page of ['database', 'query', 'diagnostics']) {
                expect(
                    redirect(
                        `?database=/db&schema=/db/store&databasePage=${page}&diagnosticsTab=network`,
                    ),
                ).toBeUndefined();
            }
        });

        test('keeps canonical pages and unrelated routes unchanged', () => {
            expect(
                redirect('?databasePage=diagnostics&diagnosticsTab=overview&metricsTab=storage'),
            ).toBeUndefined();
            expect(redirect('?databasePage=database&diagnosticsTab=nodes')).toBeUndefined();
            expect(redirect('?databasePage=query&diagnosticsTab=storage')).toBeUndefined();
            expect(redirect('?name=foo&tenantPage=schema', '/cluster/databases')).toBeUndefined();
        });

        test('honors explicit query and database values over legacy parameters', () => {
            const result = redirect(
                '?database=/db&name=/other&databasePage=query&tenantPage=diagnostics&diagnosticsTab=storage',
            );
            const params = new URLSearchParams(result?.search);
            expect(params.get('database')).toBe('/db');
            expect(params.get('databasePage')).toBe('query');
            expect(params.has('tenantPage')).toBe(false);
        });

        test('restores the schema section and falls back to the saved page only for missing or invalid values', () => {
            expect(redirect('?tenantPage=schema&diagnosticsTab=describe')?.search).toContain(
                'databasePage=diagnostics',
            );
            expect(redirect('?database=/db', '/tenant', 'diagnostics')?.search).toContain(
                'databasePage=diagnostics',
            );
            expect(redirect('?databasePage=invalid', '/database', 'database')?.search).toBe(
                '?databasePage=database',
            );
            expect(redirect('?databasePage=invalid', '/database', 'invalid')?.search).toBe(
                '?databasePage=query',
            );
        });
    });
});

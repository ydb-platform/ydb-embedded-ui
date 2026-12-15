jest.mock('../../../store', () => ({
    basename: '',
    clusterName: undefined,
    environment: undefined,
    backend: undefined,
    webVersion: false,
}));

import type {PreparedTenant} from '../../../store/reducers/tenants/types';
import {getTenantLink} from '../utils';

test('storage groups link preserves the resolved database, cluster and backend', () => {
    const tenant: PreparedTenant = {
        Name: '/Root/bridge',
        Cluster: 'example',
        NodeIds: [123, 456],
        controlPlaneName: 'bridge',
        sharedTenantName: undefined,
        sharedNodeIds: undefined,
        cpu: undefined,
        memory: undefined,
        storage: undefined,
        nodesCount: 2,
        groupsCount: 0,
    };
    const prepareTenantBackend = jest.fn(() => 'https://viewer.example.test:8765');
    const link = getTenantLink({tenant, additionalTenantsProps: {prepareTenantBackend}});
    const params = new URL(link.href, 'https://ui.example.test').searchParams;
    const query = {databasePage: 'database', diagnosticsTab: 'storage', type: 'groups'} as const;
    const storageParams = new URL(link.getHref(query), 'https://ui.example.test').searchParams;
    expect(params.get('database')).toBe(tenant.Name);
    expect(params.get('clusterName')).toBe(tenant.Cluster);
    expect(params.get('backend')).toBe('https://viewer.example.test:8765');
    expect(Object.fromEntries(storageParams)).toEqual({...Object.fromEntries(params), ...query});
    expect(prepareTenantBackend).toHaveBeenCalledTimes(1);
});

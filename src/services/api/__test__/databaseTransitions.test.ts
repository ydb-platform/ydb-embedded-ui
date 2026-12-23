jest.mock('../../../store', () => ({
    backend: '/runtime',
    metaBackend: '/meta-backend',
    environment: 'env-a',
}));

import {configureStore} from '@reduxjs/toolkit';
import type {AxiosAdapter, InternalAxiosRequestConfig} from 'axios';

import type {YdbEmbeddedAPI} from '..';
import {filterTenantsBySearch} from '../../../store/reducers/tenants/filters';
import {tenantsApi} from '../../../store/reducers/tenants/tenants';
import {MetaAPI} from '../meta';

test.each([
    {isMetaDatabasesAvailable: true, path: '/meta-backend/meta/databases'},
    {isMetaDatabasesAvailable: false, path: '/meta-backend/meta/cp_databases'},
])(
    'adds Control Plane transitions only to the opted-in database list at $path',
    async ({isMetaDatabasesAvailable, path}) => {
        const running = {
            Id: 'viewer-id',
            Name: '/local/database',
            Cluster: 'cluster-a',
            State: 'RUNNING',
            CoresUsed: 2,
        };
        const requests: InternalAxiosRequestConfig[] = [];
        const adapter: AxiosAdapter = async (config) => {
            requests.push(config);
            return {
                data: {
                    databases: [running, {...running, Cluster: 'cluster-b'}],
                    transitioning_databases: [
                        {
                            Id: 'deleting-id',
                            Cluster: 'cluster-a',
                            ViewerName: '/local/database',
                            ControlPlane: {id: 'deleting-id', status: 'DELETING'},
                        },
                        {
                            Id: 'missing-overlay-id',
                            Cluster: 'cluster-a',
                            ViewerName: '/local/absent-from-viewer-list',
                            ControlPlane: {id: 'missing-overlay-id', status: 'DELETING'},
                        },
                        {
                            Id: 'provisioning-id',
                            Cluster: 'cluster-b',
                            Type: 'Serverless',
                            ControlPlane: {
                                id: 'provisioning-id',
                                name: 'New database',
                                status: 'PROVISIONING',
                            },
                        },
                        {
                            Id: 'standalone-deletion',
                            Cluster: 'cluster-a',
                            ControlPlane: {id: 'standalone-deletion', status: 'DELETING'},
                        },
                    ],
                },
                status: 200,
                statusText: 'OK',
                headers: {},
                config,
            };
        };
        const meta = new MetaAPI(
            {config: {adapter}},
            {
                singleClusterMode: false,
                proxyMeta: false,
                useRelativePath: false,
                csrfTokenGetter: () => 'test-csrf',
            },
        );
        const store = configureStore({
            reducer: {[tenantsApi.reducerPath]: tenantsApi.reducer},
            middleware: (getDefaultMiddleware) =>
                getDefaultMiddleware().concat(tenantsApi.middleware),
        });
        const originalApi = window.api;
        window.api = {meta} as YdbEmbeddedAPI;
        try {
            const endpoint = tenantsApi.endpoints.getTenantsInfo;
            const args = {environmentName: 'env-a', isMetaDatabasesAvailable};
            const standard = await store.dispatch(endpoint.initiate(args, {subscribe: false}));
            const table = await store.dispatch(
                endpoint.initiate({...args, includeTransitions: true}, {subscribe: false}),
            );

            expect(requests.map(({url}) => url)).toEqual([path, path]);
            expect(requests[0].params.include_transitions).toBeUndefined();
            expect(requests[1].params.include_transitions).toBe(1);
            expect(standard.data).toHaveLength(2);
            expect(standard.data?.[0].transitionStatus).toBeUndefined();
            expect(table.data).toMatchObject([
                {...running, transitionStatus: 'DELETING'},
                {...running, Cluster: 'cluster-b'},
                {
                    Id: 'provisioning-id',
                    Cluster: 'cluster-b',
                    Type: 'Serverless',
                    controlPlaneName: 'New database',
                    transitionStatus: 'PROVISIONING',
                    isControlPlaneOnly: true,
                },
                {
                    Id: 'standalone-deletion',
                    controlPlaneName: 'standalone-deletion',
                    transitionStatus: 'DELETING',
                    isControlPlaneOnly: true,
                },
            ]);
            expect(table.data?.[0].isControlPlaneOnly).toBeUndefined();
            expect(table.data?.[1].transitionStatus).toBeUndefined();
            expect(table.data?.[2].Name).toBeUndefined();
            expect(table.data?.[2].CoresUsed).toBeUndefined();
            expect(filterTenantsBySearch(table.data ?? [], 'new database')).toEqual([
                table.data?.[2],
            ]);
        } finally {
            store.dispatch(tenantsApi.util.resetApiState());
            window.api = originalApi;
        }
    },
);

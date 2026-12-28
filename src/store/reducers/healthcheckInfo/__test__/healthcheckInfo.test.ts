import {configureStore} from '@reduxjs/toolkit';

import type {YdbEmbeddedAPI} from '../../../../services/api';
import {api} from '../../api';
import {healthcheckApi} from '../healthcheckInfo';

function createTestStore() {
    return configureStore({
        reducer: {[api.reducerPath]: api.reducer},
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
    });
}

describe('healthcheckInfoApi', () => {
    const originalApi = window.api;

    afterEach(() => {
        window.api = originalApi;
    });

    test.each([401, 403])(
        'clears a revoked Viewer report until a successful response after %i',
        async (status) => {
            const previous = {
                self_check_result: 'DEGRADED',
                issue_log: [{id: 'previous', type: 'STORAGE'}],
            };
            const current = {self_check_result: 'GOOD'};
            const getHealthcheckInfo = jest
                .fn()
                .mockResolvedValueOnce(previous)
                .mockRejectedValueOnce({status: 503})
                .mockRejectedValueOnce({status})
                .mockRejectedValueOnce({status: 503})
                .mockResolvedValueOnce(current);
            window.api = {viewer: {getHealthcheckInfo}} as unknown as YdbEmbeddedAPI;
            const store = createTestStore();
            const args = {
                database: '/db/orders',
                clusterName: 'alpha',
                environmentName: 'env-a',
                reportKey: 'orders',
            };
            const endpoint = healthcheckApi.endpoints.getHealthcheckInfo;
            const request = store.dispatch(endpoint.initiate(args));
            const report = () => endpoint.select(args)(store.getState()).data;
            try {
                await request;
                expect(report()).toEqual(previous);
                await request.refetch();
                expect(report()).toEqual(previous);
                await request.refetch();
                expect(report()).toBeNull();
                await request.refetch();
                expect(report()).toBeNull();
                await request.refetch();
                expect(report()).toEqual(current);
            } finally {
                request.unsubscribe();
                store.dispatch(api.util.resetApiState());
            }
        },
    );

    test('reuses an ordinary report after leaving and returning to Overview', async () => {
        jest.useFakeTimers();
        const getHealthcheckInfo = jest.fn().mockResolvedValue({self_check_result: 'GOOD'});
        window.api = {viewer: {getHealthcheckInfo}} as unknown as YdbEmbeddedAPI;
        const store = createTestStore();
        const endpoint = healthcheckApi.endpoints.getHealthcheckInfo;
        const args = {database: '/db/orders', clusterName: 'alpha'};
        try {
            const first = store.dispatch(endpoint.initiate(args));
            await first;
            first.unsubscribe();
            jest.advanceTimersByTime(1000);
            const second = store.dispatch(endpoint.initiate(args));
            await second;
            expect(getHealthcheckInfo).toHaveBeenCalledTimes(1);
            second.unsubscribe();
        } finally {
            store.dispatch(api.util.resetApiState());
            jest.useRealTimers();
        }
    });

    test('forwards the selected cluster to ViewerAPI and keeps the report key local', async () => {
        const getHealthcheckInfo = jest.fn().mockResolvedValue({});
        window.api = {viewer: {getHealthcheckInfo}} as unknown as YdbEmbeddedAPI;
        const store = createTestStore();

        await store.dispatch(
            healthcheckApi.endpoints.getHealthcheckInfo.initiate(
                {
                    database: '/Root/database',
                    reportKey: 'id-1',
                    clusterName: 'selected-cluster',
                },
                {subscribe: false},
            ),
        );

        expect(getHealthcheckInfo).toHaveBeenCalledWith(
            {
                database: '/Root/database',
                maxLevel: undefined,
                clusterName: 'selected-cluster',
            },
            {signal: expect.any(AbortSignal)},
        );
    });
});

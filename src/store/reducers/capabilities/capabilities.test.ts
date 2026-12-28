import {configureStore} from '@reduxjs/toolkit';

import type {YdbEmbeddedAPI} from '../../../services/api';

import {capabilitiesApi} from './capabilities';

const originalApi = window.api;
afterEach(() => {
    window.api = originalApi;
});

test.each(['standalone', 'meta'])(
    'Refresh retries only failed Meta discovery in %s mode',
    async (mode) => {
        const getMetaCapabilities = jest
            .fn()
            .mockRejectedValueOnce({status: 503})
            .mockResolvedValue({Capabilities: {}});
        window.api = (mode === 'meta' ? {meta: {getMetaCapabilities}} : {}) as YdbEmbeddedAPI;
        const store = configureStore({
            reducer: {api: capabilitiesApi.reducer},
            middleware: (getDefault) => getDefault().concat(capabilitiesApi.middleware),
        });
        const endpoint = capabilitiesApi.endpoints.getMetaCapabilities;
        const subscription = store.dispatch(endpoint.initiate({}));
        const refresh = async () => {
            store.dispatch(capabilitiesApi.util.invalidateTags(['All']));
            await Promise.all(store.dispatch(capabilitiesApi.util.getRunningQueriesThunk()));
        };
        try {
            await subscription;
            const first = endpoint.select({})(store.getState());
            expect(first.isError).toBe(true);
            await refresh();
            const refreshed = endpoint.select({})(store.getState());
            if (mode === 'standalone') {
                expect(refreshed.requestId).toBe(first.requestId);
            } else {
                expect(refreshed.isSuccess).toBe(true);
                await refresh();
                expect(getMetaCapabilities).toHaveBeenCalledTimes(2);
            }
        } finally {
            subscription.unsubscribe();
            store.dispatch(capabilitiesApi.util.resetApiState());
        }
    },
);

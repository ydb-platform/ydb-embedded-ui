import {configureStore} from '@reduxjs/toolkit';

import type {YdbEmbeddedAPI} from '../../../services/api';
import {EPathType} from '../../../types/api/schema';
import {api} from '../api';
import {overviewApi} from '../overview/overview';
import {tableSchemaDataApi} from '../tableSchemaData';

function createTestStore() {
    return configureStore({
        reducer: {[api.reducerPath]: api.reducer},
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
    });
}

function getRetainedSubscriptions(store: ReturnType<typeof createTestStore>) {
    const selectors = store.dispatch(
        api.internalActions.internal_getRTKQSubscriptions(),
    ) as unknown as {
        getSubscriptions: () => Record<string, Record<string, unknown>>;
    };

    return Object.fromEntries(
        Object.entries(selectors.getSubscriptions()).filter(
            ([, subscriptions]) => Object.keys(subscriptions).length > 0,
        ),
    );
}

describe('tableSchemaDataApi', () => {
    const originalApi = window.api;

    afterEach(() => {
        window.api = originalApi;
    });

    test('does not retain an overview subscription after loading table schema', async () => {
        const description = {
            PathDescription: {
                Table: {
                    Columns: [{Name: 'system_column'}],
                },
            },
        };
        const pendingDescribe = Promise.withResolvers<typeof description>();
        const getDescribe = jest.fn().mockReturnValue(pendingDescribe.promise);
        window.api = {viewer: {getDescribe}} as unknown as YdbEmbeddedAPI;
        const store = createTestStore();

        const args = {path: '/local/.sys/view', database: '/local', databaseFullPath: '/local'};
        store.dispatch(overviewApi.endpoints.getOverview.initiate(args, {subscribe: false}));
        const schemaRequest = store.dispatch(
            tableSchemaDataApi.endpoints.getTableSchemaData.initiate(
                {...args, type: EPathType.EPathTypeSysView},
                {subscribe: false},
            ),
        );

        pendingDescribe.resolve(description);
        await expect(schemaRequest.unwrap()).resolves.toMatchObject({
            schemaData: [{name: 'system_column'}],
            isDocumentTable: false,
        });
        expect(getDescribe).toHaveBeenCalledTimes(1);
        expect(getRetainedSubscriptions(store)).toEqual({});
    });

    test('does not retain a view-schema subscription after loading view schema', async () => {
        const columns = [{name: 'view_column', type: 'Utf8'}];
        const sendQuery = jest.fn().mockResolvedValue({result: [{columns}]});
        window.api = {viewer: {sendQuery}} as unknown as YdbEmbeddedAPI;
        const store = createTestStore();

        const schemaRequest = store.dispatch(
            tableSchemaDataApi.endpoints.getTableSchemaData.initiate(
                {
                    path: '/local/view',
                    database: '/local',
                    databaseFullPath: '/local',
                    type: EPathType.EPathTypeView,
                },
                {subscribe: false},
            ),
        );

        await expect(schemaRequest.unwrap()).resolves.toMatchObject({
            schemaData: columns,
            isDocumentTable: false,
        });
        expect(sendQuery).toHaveBeenCalledTimes(1);
        expect(getRetainedSubscriptions(store)).toEqual({});
    });
});

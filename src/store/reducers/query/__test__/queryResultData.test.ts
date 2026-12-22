import {configureStore} from '@reduxjs/toolkit';

import type {YdbEmbeddedAPI} from '../../../../services/api';
import type {ExecuteResponse} from '../../../../types/api/query';
import {api} from '../../api';
import {queryApi} from '../api';
import queryReducer, {selectResult} from '../query';

const request = {
    startTime: 1,
    query: 'SELECT 1;',
    database: '/local',
    querySettings: {queryMode: 'query', statisticsMode: 'none', pragmas: 'PRAGMA OrderedColumns;'},
} as const;
const executedQueryText = 'PRAGMA OrderedColumns;\n\nSELECT 1;';

function createTestStore() {
    return configureStore({
        reducer: {query: queryReducer, [api.reducerPath]: api.reducer},
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
    });
}

describe('query result data', () => {
    const originalApi = window.api;
    const sendQuery = jest.fn();
    const streamQuery = jest.fn();
    let store: ReturnType<typeof createTestStore>;
    let tabId: string;

    beforeEach(() => {
        store = createTestStore();
        tabId = store.getState().query.tabsOrder[0];
        window.api = {viewer: {sendQuery}, streaming: {streamQuery}} as unknown as YdbEmbeddedAPI;
    });

    afterEach(() => {
        store.dispatch(api.util.resetApiState());
        jest.resetAllMocks();
        window.api = originalApi;
    });

    test.each(['execute', 'explain-analyze'] as const)(
        'preserves result sets through the %s endpoint and reducer',
        async (actionType) => {
            const response = {
                result: [
                    {columns: [{name: 'value', type: 'Int32'}], rows: [[1]], truncated: false},
                ],
            } satisfies ExecuteResponse;
            sendQuery.mockResolvedValue(response);
            await store
                .dispatch(
                    queryApi.endpoints.useSendQuery.initiate({
                        ...request,
                        tabId,
                        actionType,
                        queryId: 'query',
                    }),
                )
                .unwrap();
            const result = selectResult(store.getState());
            expect(result?.data?.resultSets).toEqual([
                {columns: [{name: 'value', type: 'Int32'}], result: [{value: 1}], truncated: false},
            ]);
            expect(result?.executedQueryText).toBe(executedQueryText);
            expect(sendQuery).toHaveBeenCalledWith(
                expect.objectContaining({
                    query: executedQueryText,
                    action: 'execute-query',
                    stats: actionType === 'explain-analyze' ? 'full' : 'none',
                }),
                expect.anything(),
            );
        },
    );

    test('keeps the executed query text on a failed run', async () => {
        const error = {error: {severity: 1, message: 'failed'}, issues: []};
        sendQuery.mockResolvedValue(error);
        await store.dispatch(
            queryApi.endpoints.useSendQuery.initiate({...request, tabId, queryId: 'query'}),
        );

        expect(selectResult(store.getState())).toMatchObject({
            isLoading: false,
            error,
            executedQueryText,
        });
    });

    test('keeps the executed query text on a failed streaming run', async () => {
        const error = {
            status: 400,
            data: {error: {severity: 1, message: 'failed'}, issues: []},
        };
        streamQuery.mockRejectedValue(error);
        await store.dispatch(queryApi.endpoints.useStreamQuery.initiate({...request, tabId}));

        expect(selectResult(store.getState())).toMatchObject({
            isLoading: false,
            error,
            executedQueryText,
        });
    });
});

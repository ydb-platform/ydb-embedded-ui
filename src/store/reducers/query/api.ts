import {v4 as uuidv4} from 'uuid';

import {TracingLevelNumber} from '../../../types/api/query';
import type {QueryAction, QueryRequestParams, QuerySettings} from '../../../types/store/query';
import type {StreamDataChunk} from '../../../types/store/streaming';
import {valueIsDefined} from '../../../utils';
import {QUERY_TECHNICAL_MARK} from '../../../utils/constants';
import {
    DEFAULT_QUERY_SETTINGS,
    MAX_QUERY_TIMEOUT_SECONDS,
    RESOURCE_POOL_NO_OVERRIDE_VALUE,
    isExecutionQueryAction,
    isQueryCancelledError,
    isQueryErrorResponse,
    parseQueryAPIResponse,
} from '../../../utils/query';
import {isNumeric} from '../../../utils/utils';
import type {RootState} from '../../defaultStore';
import {api} from '../api';

import {prepareQueryData} from './parsers/prepareQueryData';
import {
    addStreamingChunks,
    setQueryResult,
    setStreamQueryResponse,
    setStreamSession,
} from './slice';
import type {QuerySourcePosition, QueryStats} from './types';
import {
    getActionAndSyntaxFromQueryMode,
    getEffectiveQuerySettingsForAction,
    prepareQueryWithPragmasMetadata,
} from './utils';

function getTracingLevelParam(
    querySettings: Partial<QuerySettings>,
    enableTracingLevel: boolean | undefined,
): number | undefined {
    if (!enableTracingLevel) {
        return undefined;
    }

    const tracingLevel = querySettings.tracingLevel;
    return tracingLevel ? TracingLevelNumber[tracingLevel] : undefined;
}

function getLimitRowsParam(limitRows: unknown): number | undefined {
    return isNumeric(limitRows) ? Number(limitRows) : undefined;
}

function getTimeoutMsParam(timeoutSeconds: unknown): number | undefined {
    if (!isNumeric(timeoutSeconds)) {
        return undefined;
    }
    const seconds = Number(timeoutSeconds);
    if (seconds <= 0) {
        return undefined;
    }
    return Math.min(seconds, MAX_QUERY_TIMEOUT_SECONDS) * 1000;
}

function getTransactionModeParam(
    transactionMode: QuerySettings['transactionMode'] | undefined,
): QuerySettings['transactionMode'] | undefined {
    if (transactionMode === 'implicit') {
        return undefined;
    }
    return transactionMode;
}

function getResourcePoolParam(resourcePool: unknown): string | undefined {
    if (resourcePool === RESOURCE_POOL_NO_OVERRIDE_VALUE || !resourcePool) {
        return undefined;
    }
    return String(resourcePool);
}

function createExecuteQueryStats(
    data: ReturnType<typeof prepareQueryData>,
    timeStart: number,
    status?: QueryStats['status'],
): QueryStats {
    if (data.stats) {
        const {DurationUs, Executions: [{StartTimeMs}] = [{}]} = data.stats;
        return {
            startTime: valueIsDefined(StartTimeMs) ? Number(StartTimeMs) : timeStart,
            durationUs: DurationUs,
            status,
        };
    }

    const now = Date.now();
    return {startTime: timeStart, durationUs: (now - timeStart) * 1000, status};
}

const getResourcePoolsQueryText = () => {
    return `${QUERY_TECHNICAL_MARK}
SELECT
    Name
FROM \`.sys/resource_pools\`
ORDER BY Name
`;
};

interface SendQueryParams extends QueryRequestParams {
    tabId: string;
    actionType?: QueryAction;
    queryId: string;
    startTime: number;
    sourcePosition?: QuerySourcePosition;
    historyQueryId?: string;
    querySettings?: Partial<QuerySettings>;
    // flag whether to send new tracing header or not
    // default: not send
    enableTracingLevel?: boolean;
    base64?: boolean;
}

// Stream query receives queryId from session chunk.
type StreamQueryParams = Omit<SendQueryParams, 'queryId'>;

const DEFAULT_CONCURRENT_RESULTS = false;

export const queryApi = api.injectEndpoints({
    endpoints: (build) => ({
        useStreamQuery: build.mutation<
            {
                queryStats: QueryStats;
                queryId: string | undefined;
                operationId: string | undefined;
                historyQueryId?: string;
            },
            StreamQueryParams
        >({
            // eslint-disable-next-line complexity
            queryFn: async (
                {
                    tabId,
                    startTime,
                    query,
                    database,
                    querySettings = {},
                    enableTracingLevel,
                    base64,
                    historyQueryId,
                    sourcePosition,
                },
                {signal, dispatch, getState},
            ) => {
                const executionId = uuidv4();
                const limitRows = getLimitRowsParam(querySettings.limitRows);
                const {query: finalQuery, preparedQueryPrefixLineCount} =
                    prepareQueryWithPragmasMetadata(query, querySettings.pragmas);
                const resultSourcePosition = sourcePosition
                    ? {...sourcePosition, preparedQueryPrefixLineCount}
                    : undefined;

                dispatch(
                    setQueryResult({
                        tabId,
                        result: {
                            executionId,
                            type: 'execute',
                            executedQueryText: finalQuery,
                            statisticsMode: querySettings.statisticsMode,
                            limitRows: limitRows ?? DEFAULT_QUERY_SETTINGS.limitRows,
                            queryId: '',
                            isLoading: true,
                            startTime,
                            streamingStatus: 'preparing',
                            sourcePosition: resultSourcePosition,
                        },
                    }),
                );

                const {action, syntax} = getActionAndSyntaxFromQueryMode(
                    'execute',
                    querySettings?.queryMode,
                );

                let streamDataChunkBatch: StreamDataChunk[] = [];
                let batchTimeout: number | null = null;
                let isFinalized = false;

                const flushBatch = () => {
                    const chunks = streamDataChunkBatch;
                    streamDataChunkBatch = [];
                    batchTimeout = null;
                    if (!isFinalized && chunks.length > 0) {
                        dispatch(addStreamingChunks({tabId, executionId, chunks}));
                    }
                };

                const cancelPendingBatch = (discard: boolean) => {
                    if (batchTimeout !== null) {
                        window.cancelAnimationFrame(batchTimeout);
                        batchTimeout = null;
                    }
                    if (discard) {
                        streamDataChunkBatch = [];
                    } else {
                        flushBatch();
                    }
                };

                try {
                    await window.api.streaming.streamQuery(
                        {
                            query: finalQuery,
                            database,
                            action,
                            syntax,
                            stats: querySettings.statisticsMode,
                            tracingLevel: getTracingLevelParam(querySettings, enableTracingLevel),
                            limit_rows: limitRows,
                            transaction_mode: getTransactionModeParam(
                                querySettings.transactionMode,
                            ),
                            timeout: getTimeoutMsParam(querySettings.timeout),
                            output_chunk_max_size: isNumeric(querySettings.outputChunkMaxSize)
                                ? Number(querySettings.outputChunkMaxSize)
                                : undefined,
                            concurrent_results: DEFAULT_CONCURRENT_RESULTS || undefined,
                            base64,
                            resource_pool: getResourcePoolParam(querySettings.resourcePool),
                        },
                        {
                            signal,
                            // First chunk is session chunk
                            onSessionChunk: (chunk) => {
                                if (!isFinalized) {
                                    dispatch(setStreamSession({tabId, executionId, chunk}));
                                }
                            },
                            // Data chunks follow session chunk
                            onStreamDataChunk: (chunk) => {
                                if (isFinalized) {
                                    return;
                                }
                                streamDataChunkBatch.push(chunk);
                                if (batchTimeout === null) {
                                    batchTimeout = window.requestAnimationFrame(flushBatch);
                                }
                            },
                            // Last chunk is query response chunk
                            onQueryResponseChunk: (chunk) => {
                                if (!isFinalized) {
                                    cancelPendingBatch(false);
                                    dispatch(setStreamQueryResponse({tabId, executionId, chunk}));
                                }
                            },
                        },
                    );

                    const stateBeforeFlush = getState() as RootState;
                    const isCurrentBeforeFlush =
                        stateBeforeFlush.query.tabsById[tabId]?.result?.executionId === executionId;

                    // Flush valid remaining chunks, but discard a superseded execution's batch.
                    cancelPendingBatch(!isCurrentBeforeFlush);

                    const state = getState() as RootState;
                    const currentTabResult = state.query.tabsById[tabId]?.result;
                    const isCurrentExecution = currentTabResult?.executionId === executionId;

                    const queryStats: QueryStats = createExecuteQueryStats(
                        isCurrentExecution ? (currentTabResult.data ?? {}) : {},
                        startTime,
                        'completed',
                    );

                    return {
                        data: {
                            queryStats,
                            queryId: isCurrentExecution ? currentTabResult.queryId : undefined,
                            operationId: isCurrentExecution
                                ? currentTabResult.operationId
                                : undefined,
                            historyQueryId,
                        },
                    };
                } catch (error) {
                    const state = getState() as RootState;
                    const currentTabResult = state.query.tabsById[tabId]?.result;
                    const isCurrentExecution = currentTabResult?.executionId === executionId;
                    const status = isQueryCancelledError(error) ? 'stopped' : 'failed';

                    const queryStats: QueryStats = createExecuteQueryStats(
                        isCurrentExecution ? (currentTabResult.data ?? {}) : {},
                        startTime,
                        status,
                    );
                    const queryId = isCurrentExecution ? currentTabResult.queryId : '';

                    const err = {
                        error,
                        extra: {
                            queryStats,
                            queryId,
                            operationId: isCurrentExecution
                                ? currentTabResult.operationId
                                : undefined,
                            historyQueryId,
                        },
                    };

                    if (!isCurrentExecution) {
                        // This query is no longer current, don't update state
                        return {error: err};
                    }

                    dispatch(
                        setQueryResult({
                            tabId,
                            executionId,
                            result: {
                                ...currentTabResult,
                                executionId,
                                type: 'execute',
                                error,
                                isLoading: false,
                                startTime,
                                endTime: Date.now(),
                                queryId: currentTabResult?.queryId || '',
                                streamingStatus: undefined,
                            },
                        }),
                    );

                    return {error: err};
                } finally {
                    isFinalized = true;
                    cancelPendingBatch(true);
                }
            },
        }),
        useSendQuery: build.mutation<
            {queryStats: QueryStats; queryId: string; historyQueryId?: string},
            SendQueryParams
        >({
            queryFn: async (
                {
                    tabId,
                    actionType = 'execute',
                    startTime,
                    query,
                    database,
                    querySettings = {},
                    enableTracingLevel,
                    queryId,
                    base64,
                    historyQueryId,
                    sourcePosition,
                },
                {signal, dispatch, getState},
            ) => {
                const executionId = uuidv4();
                const effectiveQuerySettings = getEffectiveQuerySettingsForAction(
                    actionType,
                    querySettings,
                );
                const limitRows = getLimitRowsParam(effectiveQuerySettings.limitRows);
                const {query: finalQuery, preparedQueryPrefixLineCount} =
                    prepareQueryWithPragmasMetadata(query, effectiveQuerySettings.pragmas);
                const resultSourcePosition = sourcePosition
                    ? {...sourcePosition, preparedQueryPrefixLineCount}
                    : undefined;

                dispatch(
                    setQueryResult({
                        tabId,
                        result: {
                            executionId,
                            type: actionType,
                            executedQueryText: finalQuery,
                            statisticsMode: effectiveQuerySettings.statisticsMode,
                            queryId,
                            isLoading: true,
                            startTime,
                            sourcePosition: resultSourcePosition,
                        },
                    }),
                );

                const {action, syntax} = getActionAndSyntaxFromQueryMode(
                    actionType,
                    effectiveQuerySettings?.queryMode,
                );
                try {
                    const response = await window.api.viewer.sendQuery(
                        {
                            query: finalQuery,
                            database,
                            action,
                            syntax,
                            stats: effectiveQuerySettings.statisticsMode,
                            tracingLevel: getTracingLevelParam(
                                effectiveQuerySettings,
                                enableTracingLevel,
                            ),
                            limit_rows: limitRows,
                            transaction_mode: getTransactionModeParam(
                                effectiveQuerySettings.transactionMode,
                            ),
                            timeout: getTimeoutMsParam(effectiveQuerySettings.timeout),
                            query_id: queryId,
                            base64,
                            resource_pool: getResourcePoolParam(
                                effectiveQuerySettings.resourcePool,
                            ),
                        },
                        {signal},
                    );

                    if (isQueryErrorResponse(response)) {
                        const status = isQueryCancelledError(response) ? 'stopped' : 'failed';
                        const queryStats: QueryStats = isExecutionQueryAction(actionType)
                            ? createExecuteQueryStats({}, startTime, status)
                            : {};

                        dispatch(
                            setQueryResult({
                                tabId,
                                executionId,
                                result: {
                                    executionId,
                                    type: actionType,
                                    executedQueryText: finalQuery,
                                    statisticsMode: effectiveQuerySettings.statisticsMode,
                                    error: response,
                                    isLoading: false,
                                    queryId,
                                    startTime,
                                    endTime: Date.now(),
                                    sourcePosition: resultSourcePosition,
                                },
                            }),
                        );
                        return {
                            error: {
                                error: response,
                                extra: {
                                    queryStats,
                                    queryId,
                                    historyQueryId,
                                },
                            },
                        };
                    }

                    const data = prepareQueryData(response);
                    data.traceId = response?._meta?.traceId;

                    const queryStats: QueryStats = isExecutionQueryAction(actionType)
                        ? createExecuteQueryStats(data, startTime, 'completed')
                        : {};

                    dispatch(
                        setQueryResult({
                            tabId,
                            executionId,
                            result: {
                                executionId,
                                type: actionType,
                                executedQueryText: finalQuery,
                                statisticsMode: effectiveQuerySettings.statisticsMode,
                                limitRows: limitRows ?? DEFAULT_QUERY_SETTINGS.limitRows,
                                data,
                                isLoading: false,
                                queryId,
                                startTime,
                                endTime: Date.now(),
                                sourcePosition: resultSourcePosition,
                            },
                        }),
                    );
                    return {data: {queryStats, queryId, historyQueryId}};
                } catch (error) {
                    const state = getState() as RootState;
                    const currentTabResult = state.query.tabsById[tabId]?.result;
                    const isCurrentExecution = currentTabResult?.executionId === executionId;
                    const status = isQueryCancelledError(error) ? 'stopped' : 'failed';

                    const queryStats: QueryStats = isExecutionQueryAction(actionType)
                        ? createExecuteQueryStats(
                              isCurrentExecution ? (currentTabResult.data ?? {}) : {},
                              startTime,
                              status,
                          )
                        : {};

                    const err = {
                        error,
                        extra: {
                            queryStats,
                            queryId,
                            historyQueryId,
                        },
                    };

                    if (!isCurrentExecution) {
                        // This query is no longer current, don't update state
                        return {error: err};
                    }

                    dispatch(
                        setQueryResult({
                            tabId,
                            executionId,
                            result: {
                                ...currentTabResult,
                                executionId,
                                type: actionType,
                                error,
                                isLoading: false,
                                queryId,
                                startTime,
                                endTime: Date.now(),
                            },
                        }),
                    );
                    return {error: err};
                }
            },
        }),
        getResourcePools: build.query<string[], {database: string}>({
            queryFn: async ({database}, {signal}) => {
                try {
                    const response = await window.api.viewer.sendQuery(
                        {
                            query: getResourcePoolsQueryText(),
                            database,
                            action: 'execute-query',
                            internal_call: true,
                        },
                        {signal, withRetries: true},
                    );

                    if (isQueryErrorResponse(response)) {
                        return {error: response};
                    }

                    const data = parseQueryAPIResponse(response);
                    const rows = data.resultSets?.[0]?.result || [];
                    const pools = rows
                        .map((row) => row && row.Name)
                        .filter((name): name is string => Boolean(name));

                    return {data: pools};
                } catch (error) {
                    return {error};
                }
            },
        }),
    }),
    overrideExisting: 'throw',
});

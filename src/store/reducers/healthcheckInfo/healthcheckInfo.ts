import {createSelector, lruMemoize} from '@reduxjs/toolkit';

import type {HealthCheckAPIResponse, IssueLog, StatusFlag} from '../../../types/api/healthcheck';
import {isAccessError} from '../../../utils/response';
import type {RootState} from '../../defaultStore';
import {getRouteEnvironment} from '../../runtimeParams';
import {api} from '../api';

import {getLeavesFromTree, linkStateStorageSummaries} from './utils';

type DatabaseHealthcheckQuery = {
    database: string;
    /** Local scope of a list drawer request. Never sent to Viewer. */
    reportKey?: string;
    maxLevel?: number;
    environmentName?: string;
    clusterName?: string;
};

export const healthcheckApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getHealthcheckInfo: builder.query<HealthCheckAPIResponse | null, DatabaseHealthcheckQuery>({
            async onQueryStarted(_, {queryFulfilled, requestId, getCacheEntry, updateCachedData}) {
                try {
                    await queryFulfilled;
                } catch {
                    // A later transient error must not restore a report from before an access denial.
                    const entry = getCacheEntry();
                    if (entry.requestId === requestId && isAccessError(entry.error) && entry.data) {
                        updateCachedData(() => null);
                    }
                }
            },
            // RTK Query retains the last successful timestamp even after the report is cleared.
            forceRefetch: ({endpointState}) => endpointState?.data === null,
            queryFn: async ({database, maxLevel, clusterName, environmentName}, {signal}) => {
                try {
                    const data = await window.api.viewer.getHealthcheckInfo(
                        {
                            database,
                            maxLevel,
                            clusterName,
                            environment: getRouteEnvironment(environmentName),
                        },
                        {signal},
                    );
                    return {
                        data,
                    };
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All'],
        }),
        getClusterHealthcheckInfo: builder.query({
            queryFn: async ({clusterName}: {clusterName: string}, {signal}) => {
                try {
                    if (!window.api.meta) {
                        throw new Error('Meta API is not available');
                    }
                    const data = await window.api.meta.getClusterHealth({clusterName}, {signal});
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All'],
        }),
    }),
    overrideExisting: 'throw',
});

const mapStatusToPriority: Partial<Record<StatusFlag, number>> = {
    RED: 0,
    ORANGE: 1,
    YELLOW: 2,
    BLUE: 3,
    GREEN: 4,
};

const sortIssues = <T extends IssueLog>(data: T[]): T[] => {
    return data.sort((a, b) => {
        const aPriority = a.status ? mapStatusToPriority[a.status] || 0 : 0;
        const bPriority = b.status ? mapStatusToPriority[b.status] || 0 : 0;

        return aPriority - bPriority;
    });
};

const getRoots = (data: IssueLog[]): IssueLog[] => {
    return sortIssues(
        data.filter((item) => {
            return !data.find((issue) => issue.reason && issue.reason.indexOf(item.id) !== -1);
        }),
    );
};

// A list drawer gets a fresh report key on every address change. Do not retain
// its selector indefinitely after RTK Query has released the corresponding entry.
const createGetHealthcheckInfoSelector = lruMemoize(
    (database: string, clusterName?: string, environmentName?: string, reportKey?: string) =>
        healthcheckApi.endpoints.getHealthcheckInfo.select({
            database,
            clusterName,
            environmentName,
            reportKey,
        }),
    {maxSize: 4},
);

const selectHealthcheckQuery = createSelector(
    (state: RootState) => state,
    (
        _state: RootState,
        database: string,
        clusterName?: string,
        environmentName?: string,
        reportKey?: string,
    ) => createGetHealthcheckInfoSelector(database, clusterName, environmentName, reportKey),
    (state, selectQuery) => selectQuery(state),
);

export const selectAllHealthcheckInfo = createSelector(selectHealthcheckQuery, ({data, error}) =>
    isAccessError(error) ? undefined : (data ?? undefined),
);

export const selectCheckStatus = createSelector(selectHealthcheckQuery, ({data, error}) =>
    error ? undefined : data?.self_check_result,
);

const getIssuesLog = createSelector(selectAllHealthcheckInfo, (data) =>
    linkStateStorageSummaries(data?.issue_log || []),
);

const selectIssuesTreesRoots = createSelector(getIssuesLog, (issues = []) => getRoots(issues));

export const selectLeavesIssues = createSelector(
    [getIssuesLog, selectIssuesTreesRoots],
    (data = [], roots = []) => {
        return roots.map((root) => sortIssues(getLeavesFromTree(data, root))).flat();
    },
);

const createGetClusterHealthcheckInfoSelector = createSelector(
    (clusterName: string) => clusterName,
    (clusterName) => healthcheckApi.endpoints.getClusterHealthcheckInfo.select({clusterName}),
);

export const selectClusterCheckStatus = createSelector(
    (state: RootState) => state,
    (_state: RootState, clusterName: string) =>
        createGetClusterHealthcheckInfoSelector(clusterName),
    (state: RootState, selectGetPost) => selectGetPost(state).data?.self_check_result,
);

const getClusterIssuesLog = createSelector(
    (state: RootState) => state,
    (_state: RootState, clusterName: string) =>
        createGetClusterHealthcheckInfoSelector(clusterName),
    (state: RootState, selectGetPost) =>
        linkStateStorageSummaries(selectGetPost(state).data?.issue_log || []),
);

const selectClusterIssuesTreesRoots = createSelector(getClusterIssuesLog, (issues = []) =>
    getRoots(issues),
);

export const selectClusterLeavesIssues = createSelector(
    [getClusterIssuesLog, selectClusterIssuesTreesRoots],
    (data = [], roots = []) => {
        return roots.map((root) => sortIssues(getLeavesFromTree(data, root))).flat();
    },
);

export const selectAllClusterHealthcheckInfo = createSelector(
    (state: RootState) => state,
    (_state: RootState, clusterName: string) =>
        createGetClusterHealthcheckInfoSelector(clusterName),
    (state: RootState, selectGetPost) => selectGetPost(state).data,
);

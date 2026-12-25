import {createSelector} from '@reduxjs/toolkit';

import type {IssueLog, StatusFlag} from '../../../types/api/healthcheck';
import type {RootState} from '../../defaultStore';
import {getRouteEnvironment} from '../../runtimeParams';
import {api} from '../api';

import {getLeavesFromTree, linkStateStorageSummaries} from './utils';

type DatabaseHealthcheckQuery = {
    database: string;
    /** Cache discriminator for databases addressed by path. Never sent to Viewer. */
    databaseId?: string;
    maxLevel?: number;
    environmentName?: string;
    clusterName?: string;
};

export const healthcheckApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getHealthcheckInfo: builder.query({
            queryFn: async (
                {database, maxLevel, clusterName, environmentName}: DatabaseHealthcheckQuery,
                {signal},
            ) => {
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

const createGetHealthcheckInfoSelector = createSelector(
    (database: string) => database,
    (_database: string, clusterName?: string) => clusterName,
    (_database: string, _clusterName?: string, environmentName?: string) => environmentName,
    (_database: string, _clusterName?: string, _environmentName?: string, databaseId?: string) =>
        databaseId,
    (database, clusterName, environmentName, databaseId) =>
        healthcheckApi.endpoints.getHealthcheckInfo.select({
            database,
            clusterName,
            environmentName,
            databaseId,
        }),
);

export const selectAllHealthcheckInfo = createSelector(
    (state: RootState) => state,
    (
        _state: RootState,
        database: string,
        clusterName?: string,
        environmentName?: string,
        databaseId?: string,
    ) => createGetHealthcheckInfoSelector(database, clusterName, environmentName, databaseId),
    (state, selectQuery) => selectQuery(state).data,
);

export const selectCheckStatus = createSelector(
    selectAllHealthcheckInfo,
    (data) => data?.self_check_result,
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

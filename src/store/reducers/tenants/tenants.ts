import type {TTenantInfo} from '../../../types/api/tenant';
import {isAccessError} from '../../../utils/response';
import {api} from '../api';
import {DATABASE_DATA_LIST_TAG} from '../entityDataTags';

import type {PreparedTenant, SharedDatabaseTarget} from './types';
import {mergeTenantTransitions, prepareTenants} from './utils';

interface GetTenantsInfoArgs {
    clusterName?: string;
    environmentName?: string;
    isMetaDatabasesAvailable?: boolean;
    includeTransitions?: boolean;
}

export const tenantsApi = api.injectEndpoints({
    endpoints: (build) => ({
        getTenantsInfo: build.query<PreparedTenant[] | null, GetTenantsInfoArgs>({
            async onQueryStarted(_, {queryFulfilled, requestId, getCacheEntry, updateCachedData}) {
                try {
                    await queryFulfilled;
                } catch {
                    // A subsequent transient error must not bring back rows from before a denial.
                    const entry = getCacheEntry();
                    if (entry.requestId === requestId && isAccessError(entry.error) && entry.data) {
                        // null marks revoked data. An empty array is a successful, empty list.
                        updateCachedData(() => null);
                    }
                }
            },
            // A revoked list still has the timestamp of its last successful response.
            forceRefetch: ({endpointState}) => endpointState?.data === null,
            queryFn: async (
                {clusterName, environmentName, isMetaDatabasesAvailable, includeTransitions},
                {signal},
            ) => {
                try {
                    let response: TTenantInfo;
                    const {meta, viewer} = window.api;

                    if (meta && isMetaDatabasesAvailable) {
                        response = await meta.getTenantsV2(
                            {clusterName, environmentName, includeTransitions},
                            {signal},
                        );
                    } else if (meta) {
                        response = await meta.getTenants(
                            {clusterName, includeTransitions},
                            {signal},
                        );
                    } else {
                        response = await viewer.getTenants({clusterName}, {signal});
                    }
                    let data: PreparedTenant[];
                    if (Array.isArray(response.TenantInfo)) {
                        data = prepareTenants(response.TenantInfo, response.errors);
                    } else {
                        data = [];
                    }
                    const {transitioningDatabases} = response;
                    if (meta && includeTransitions && transitioningDatabases?.length) {
                        data = mergeTenantTransitions(
                            data,
                            transitioningDatabases,
                            response.errors,
                        );
                    }
                    if (!data.length && Object.keys(response.errors ?? {}).length) {
                        return {
                            error: {
                                code: 'EMPTY_TENANT_INFO',
                                metaErrors: response.errors,
                                message: Object.entries(response.errors ?? {})
                                    .map(([source, message]) => `${source}: ${message}`)
                                    .join('\n'),
                            },
                        };
                    }
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            serializeQueryArgs: ({queryArgs}) => {
                const {clusterName, environmentName, includeTransitions, isMetaDatabasesAvailable} =
                    queryArgs;
                return {
                    clusterName,
                    environmentName,
                    ...(includeTransitions
                        ? {
                              includeTransitions,
                              isMetaDatabasesAvailable: Boolean(isMetaDatabasesAvailable),
                          }
                        : {}),
                };
            },
            providesTags: ['All', DATABASE_DATA_LIST_TAG],
        }),
        getSharedDatabase: build.query<
            SharedDatabaseTarget | null,
            {
                backend?: string;
                clusterName?: string;
                database?: string;
                environmentName?: string;
                isMonitoringAllowed: boolean;
                needNodeIds?: boolean;
                resourceId: string;
            }
        >({
            queryFn: async (
                {clusterName, database, isMonitoringAllowed, needNodeIds, resourceId},
                {signal},
            ) => {
                if (isMonitoringAllowed && database && !needNodeIds) {
                    try {
                        const data = await window.api.viewer.getTabletDescribe(
                            {PathId: resourceId},
                            database,
                            {signal},
                        );
                        const sharedDatabaseName = data?.Path?.trim();

                        if (sharedDatabaseName) {
                            return {data: {name: sharedDatabaseName}};
                        }
                    } catch (error) {
                        if (signal.aborted) {
                            return {error};
                        }
                    }
                }

                try {
                    const response = await window.api.viewer.getTenants(
                        {clusterName, metadataCache: false, storage: false},
                        {signal},
                    );
                    const sharedDatabase = response.TenantInfo?.find(({Id}) => Id === resourceId);
                    const sharedDatabaseName = sharedDatabase?.Name?.trim();

                    return {
                        data: sharedDatabaseName
                            ? {name: sharedDatabaseName, nodeIds: sharedDatabase?.NodeIds}
                            : null,
                    };
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All'],
        }),
    }),
    overrideExisting: 'throw',
});

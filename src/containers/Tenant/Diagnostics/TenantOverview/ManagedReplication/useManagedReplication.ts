import {skipToken} from '@reduxjs/toolkit/query';

import {api} from '../../../../../store/reducers/api';
import {
    useEmMetaAvailable,
    useGetMetaFeatureVersion,
} from '../../../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../../../store/reducers/cluster/cluster';
import {matchesDatabase} from '../../../../../store/reducers/tenant/availability';
import {useTenantBaseInfo} from '../../../../../store/reducers/tenant/tenant';
import {backend, environment} from '../../../../../store/runtimeParams';
import {useAutoRefreshInterval} from '../../../../../utils/hooks';
import {useDatabaseIdFromQuery} from '../../../../../utils/hooks/useDatabaseFromQuery';

interface QueryArgs {
    clusterName: string;
    databaseId: string;
    backend?: string;
    environment?: string;
}

const replicationApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getManagedReplicationOverview: builder.query({
            queryFn: async ({clusterName, databaseId}: QueryArgs, {signal}) => {
                const meta = window.api.meta;
                if (!meta) {
                    return {error: {status: 503}};
                }
                try {
                    const data = await meta.getManagedReplicationOverview(
                        {clusterName, databaseId},
                        {signal},
                    );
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

export function useManagedReplication(database: string) {
    const {name: clusterName} = useClusterBaseInfo();
    const metaAvailable = useEmMetaAvailable();
    const supported = useGetMetaFeatureVersion('/meta/database_replication_overview') >= 1;
    const {controlPlane, databaseData} = useTenantBaseInfo(database, clusterName, {
        skip: !metaAvailable || !supported,
    });
    const requestedDatabaseId = useDatabaseIdFromQuery(database);
    const [pollingInterval] = useAutoRefreshInterval();
    const databaseId =
        databaseData && matchesDatabase(databaseData, database, requestedDatabaseId)
            ? controlPlane?.id
            : undefined;
    const query = replicationApi.useGetManagedReplicationOverviewQuery(
        metaAvailable && supported && clusterName && databaseId
            ? {clusterName, databaseId, backend, environment}
            : skipToken,
        {pollingInterval},
    );
    return query;
}

import type {MetaCapabilitiesResponse} from '../../types/api/capabilities';
import type {
    ControlPlaneOperationList,
    ControlPlaneOperationListParams,
} from '../../types/api/controlPlaneOperations';
import type {MetaEnvironmentsResponse} from '../../types/api/environments';
import type {HealthCheckAPIResponse} from '../../types/api/healthcheck';
import type {
    MetaBaseClusterInfo,
    MetaBaseClusters,
    MetaClusters,
    MetaTenants,
} from '../../types/api/meta';
import type {ListResourcePresetsResponse} from '../../types/api/resourcePresets';
import type {TopicDataRequest, TopicDataResponse} from '../../types/api/topic';
import type {TUserToken} from '../../types/api/whoami';
import {parseMetaTenants} from '../parsers/parseMetaTenants';

import type {AxiosOptions} from './base';
import {BaseMetaAPI} from './baseMeta';

export class MetaAPI extends BaseMetaAPI {
    /** One page of the catalog. With a cloud, it also has the presets restricted to that cloud. */
    listResourcePresets(
        {
            clusterName,
            cloudId,
            pageToken,
        }: {clusterName: string; cloudId?: string; pageToken?: string},
        {signal}: AxiosOptions = {},
    ) {
        return this.post<ListResourcePresetsResponse>(
            this.getPath('/meta/list_resource_presets', clusterName),
            {cluster_name: clusterName, cloud_id: cloudId, page_token: pageToken},
            {},
            {requestConfig: {signal}},
        );
    }

    getControlPlaneOperationList(
        {clusterName, folderId, databaseId, pageSize, pageToken}: ControlPlaneOperationListParams,
        {signal}: AxiosOptions = {},
    ) {
        return this.post<ControlPlaneOperationList>(
            this.getPath('/meta/list_operations', clusterName),
            {
                cluster_name: clusterName,
                folder_id: folderId,
                resource_id: databaseId,
                page_size: pageSize,
                page_token: pageToken,
            },
            {},
            {requestConfig: {signal}},
        );
    }

    metaAuthenticate(params: {user: string; password: string}) {
        return this.post(this.getPath('/meta/login'), params, {});
    }

    metaLogout() {
        return this.post(this.getPath('/meta/logout'), {}, {});
    }

    metaWhoami() {
        return this.post<TUserToken>(this.getPath('/meta/whoami'), {}, {});
    }

    getMetaCapabilities() {
        return this.get<MetaCapabilitiesResponse>(
            this.getPath('/capabilities'),
            {},
            {timeout: 1000},
        );
    }

    getMetaEnvironments() {
        return this.get<MetaEnvironmentsResponse>(this.getPath('/meta/environments'), {});
    }

    getClustersList(_?: never, {signal}: {signal?: AbortSignal} = {}) {
        return this.get<MetaClusters>(this.getPath('/meta/clusters'), null, {
            requestConfig: {signal},
        });
    }

    getTenants(
        {
            clusterName,
            database,
            includeTransitions,
        }: {clusterName?: string; database?: string; includeTransitions?: boolean},
        {signal}: AxiosOptions = {},
    ) {
        return this.get<MetaTenants>(
            // cp_databases never should be proxying to cluster
            this.getPath('/meta/cp_databases'),
            {
                cluster_name: clusterName,
                database_name: database,
                ...(includeTransitions ? {include_transitions: 1} : {}),
            },
            {requestConfig: {signal}},
        ).then(parseMetaTenants);
    }

    getTenantsV2(
        {
            database,
            databaseId,
            clusterName,
            environmentName,
            includeTransitions,
        }: {
            clusterName?: string;
            database?: string;
            databaseId?: string;
            environmentName?: string;
            includeTransitions?: boolean;
        },
        {signal}: AxiosOptions = {},
    ) {
        return this.get<MetaTenants>(
            this.getPath('/meta/databases', clusterName),
            {
                cluster_name: clusterName,
                environment_name: environmentName,
                database,
                database_id: databaseId,
                ...(includeTransitions ? {include_transitions: 1} : {}),
            },
            {requestConfig: {signal}},
        ).then(parseMetaTenants);
    }

    /**
     * Clusters as they are stored in meta database, without requests to the clusters themselves.
     * Much faster than getClustersList, but has no live data (cluster state, versions, hosts)
     */
    getClustersBaseList(_?: never, {signal}: {signal?: AbortSignal} = {}) {
        return this.get<MetaBaseClusters>(this.getPath('/meta/db_clusters'), null, {
            requestConfig: {signal},
        });
    }

    getClusterBaseInfo(
        clusterName: string,
        {concurrentId, signal}: AxiosOptions = {},
    ): Promise<MetaBaseClusterInfo> {
        return this.get<MetaBaseClusters>(
            this.getPath('/meta/db_clusters', clusterName),
            {
                name: clusterName,
            },
            {concurrentId, requestConfig: {signal}},
        ).then((data) => data.clusters[0]);
    }

    getClusterHealth(
        {clusterName}: {clusterName: string},
        {concurrentId, signal}: AxiosOptions = {},
    ) {
        return this.get<HealthCheckAPIResponse>(
            this.getPath('/meta/cluster_health'),
            {cluster_name: clusterName},
            {concurrentId, requestConfig: {signal}},
        );
    }

    getSchemaTopicData(
        {clusterName, ...params}: TopicDataRequest & {clusterName?: string},
        {concurrentId, signal}: AxiosOptions = {},
    ) {
        return this.get<TopicDataResponse>(
            this.getPath('/meta/schema_topic_data', clusterName),
            {cluster_name: clusterName, ...params},
            {
                concurrentId,
                requestConfig: {signal},
            },
        );
    }
}

import {backend, clusterName, environment} from '../../runtimeParams';
import {useClusterWithProxy} from '../cluster/cluster';

import type {TopicParams} from './topic';
import {topicApi} from './topic';

interface TopicQueryOptions {
    pollingInterval?: number;
    skip?: boolean;
    refetchOnMountOrArgChange?: boolean;
}

export function useTopic(
    {path, database, databaseFullPath}: TopicParams,
    options?: TopicQueryOptions,
) {
    const useMetaProxy = useClusterWithProxy();
    const {currentData, isFetching, error} = topicApi.useGetTopicQuery(
        {path, database, databaseFullPath, useMetaProxy, environment, clusterName, backend},
        options,
    );

    return {
        currentData,
        isLoading: isFetching && currentData === undefined,
        isFetching,
        error,
        useMetaProxy,
    };
}

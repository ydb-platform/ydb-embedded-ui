import React from 'react';

import {Flex} from '@gravity-ui/uikit';

import {ResponseError} from '../../../../components/Errors/ResponseError';
import {Loader} from '../../../../components/Loader';
import {useClusterWithProxy} from '../../../../store/reducers/cluster/cluster';
import {setSelectedConsumer} from '../../../../store/reducers/partitions/partitions';
import {selectConsumersNames, topicApi} from '../../../../store/reducers/topic/topic';
import {backend, environment} from '../../../../store/runtimeParams';
import {uiFactory} from '../../../../uiFactory/uiFactory';
import {useAutoRefreshInterval, useTypedDispatch, useTypedSelector} from '../../../../utils/hooks';
import {useClusterNameFromQuery} from '../../../../utils/hooks/useDatabaseFromQuery';
import {transformPath} from '../../ObjectSummary/transformPath';
import {TopicConsumerSelect} from '../TopicConsumerSelect/TopicConsumerSelect';
import {b} from '../shared';

import {getMonitoringConsumer} from './getMonitoringConsumer';

interface TopicMonitoringTabProps {
    path: string;
    database: string;
    databaseFullPath: string;
}

export function TopicMonitoring({path, database, databaseFullPath}: TopicMonitoringTabProps) {
    const dispatch = useTypedDispatch();
    const selectedConsumer = useTypedSelector((state) => state.partitions.selectedConsumer);
    const clusterName = useClusterNameFromQuery();
    const useMetaProxy = useClusterWithProxy();
    const [autoRefreshInterval] = useAutoRefreshInterval();
    const {currentData, isFetching, error} = topicApi.useGetTopicQuery(
        {path, database, databaseFullPath, useMetaProxy},
        {pollingInterval: autoRefreshInterval},
    );
    const consumers = currentData?.consumers;
    const names = useTypedSelector((state) =>
        selectConsumersNames(state, path, database, databaseFullPath, useMetaProxy),
    );
    const consumer = React.useMemo(
        () => getMonitoringConsumer(consumers, selectedConsumer),
        [consumers, selectedConsumer],
    );

    const invalidSelection =
        currentData && !isFetching && !error && selectedConsumer !== undefined && !consumer;
    React.useEffect(() => {
        // A shared link can refer to a consumer that no longer exists on this topic.
        if (invalidSelection) {
            dispatch(setSelectedConsumer(undefined));
        }
    }, [invalidSelection, dispatch]);

    if (isFetching && !currentData) {
        return <Loader />;
    }

    return (
        <Flex direction="column" gap={4} className={b('monitoring-content')}>
            <TopicConsumerSelect
                consumers={names}
                value={consumer?.name}
                onChange={(name) => dispatch(setSelectedConsumer(name))}
            />
            {error || !currentData ? <ResponseError error={error} /> : null}
            {currentData
                ? uiFactory.renderTopicMonitoring?.({
                      environment,
                      clusterName,
                      backend,
                      database,
                      databaseFullPath,
                      topic: transformPath(path, databaseFullPath),
                      consumer,
                  })
                : null}
        </Flex>
    );
}

import React from 'react';

import {useHistory} from 'react-router-dom';

import {parseQuery} from '../../../../routes';
import {setSelectedConsumer} from '../../../../store/reducers/partitions/partitions';
import type {TopicParams} from '../../../../store/reducers/topic/topic';
import {selectConsumersNames} from '../../../../store/reducers/topic/topic';
import {useTopic} from '../../../../store/reducers/topic/useTopic';
import {useTypedDispatch, useTypedSelector} from '../../../../utils/hooks';

import {getTopicConsumer} from './getTopicConsumer';

export function useTopicConsumers({path, database, databaseFullPath}: TopicParams) {
    const history = useHistory();
    const {location} = history;
    const {currentData, isLoading, isFetching, error, useMetaProxy} = useTopic({
        path,
        database,
        databaseFullPath,
    });
    const dispatch = useTypedDispatch();
    const requestedConsumerName = useTypedSelector((state) => state.partitions.selectedConsumer);
    const consumerNames = selectConsumersNames(currentData);
    const consumers = currentData?.consumers;
    const selectedConsumer = React.useMemo(
        () => getTopicConsumer(consumers, requestedConsumerName),
        [consumers, requestedConsumerName],
    );
    const hasData = Boolean(currentData);

    const canReset = hasData && !isFetching && !error;
    React.useEffect(() => {
        if (!canReset || requestedConsumerName === undefined || selectedConsumer) {
            return;
        }

        // The URL can already select a different consumer while the topic props still refer to the previous route.
        const query = parseQuery(history.location);
        if (
            history.location === location &&
            (query.database || query.name) === database &&
            (query.schema ?? databaseFullPath) === path &&
            query.selectedConsumer === requestedConsumerName
        ) {
            dispatch(setSelectedConsumer(undefined));
        }
    }, [
        canReset,
        requestedConsumerName,
        selectedConsumer,
        history,
        location,
        database,
        databaseFullPath,
        path,
        dispatch,
    ]);

    return {
        useMetaProxy,
        consumerNames,
        requestedConsumerName,
        selectedConsumer,
        onConsumerChange: (name?: string) => {
            dispatch(setSelectedConsumer(name));
        },
        isLoading,
        hasData,
        error,
    };
}

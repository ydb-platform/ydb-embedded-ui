import React from 'react';

import {setSelectedConsumer} from '../../../../store/reducers/partitions/partitions';
import type {TopicParams} from '../../../../store/reducers/topic/topic';
import {selectConsumersNames} from '../../../../store/reducers/topic/topic';
import {useTopic} from '../../../../store/reducers/topic/useTopic';
import {useTypedDispatch, useTypedSelector} from '../../../../utils/hooks';

import {getTopicConsumer} from './getTopicConsumer';

export function useTopicConsumers(params: TopicParams) {
    const {currentData, isLoading, isFetching, error, useMetaProxy} = useTopic(params);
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
        if (canReset && requestedConsumerName !== undefined && !selectedConsumer) {
            dispatch(setSelectedConsumer(undefined));
        }
    }, [canReset, requestedConsumerName, selectedConsumer, dispatch]);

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

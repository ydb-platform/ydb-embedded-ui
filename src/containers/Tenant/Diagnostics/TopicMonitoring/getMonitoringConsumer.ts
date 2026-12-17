import type {Consumer} from '../../../../types/api/consumer';
import type {TopicMonitoringProps} from '../../../../uiFactory/types';

export function getMonitoringConsumer(
    consumers: Consumer[] | undefined,
    name: string | undefined,
): TopicMonitoringProps['consumer'] {
    if (!name) {
        return undefined;
    }
    const consumer = consumers?.find((item) => item?.name === name);
    if (!consumer) {
        return undefined;
    }

    if (consumer.streaming_consumer_type) {
        return {name, type: 'streaming'};
    }
    if (consumer.shared_consumer_type) {
        return {name, type: 'shared'};
    }
    return {name, type: 'unknown'};
}

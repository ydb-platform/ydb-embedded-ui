import type {Consumer} from '../../../../types/api/consumer';

export function getTopicConsumer(
    consumers: Consumer[] | undefined,
    name: string | undefined,
): {name: string; type: 'streaming' | 'shared' | 'unknown'} | undefined {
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

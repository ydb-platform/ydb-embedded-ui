/* eslint-disable camelcase */
import {createSelector} from '@reduxjs/toolkit';

import type {IProtobufTimeObject} from '../../../types/api/common';
import type {DescribeTopicResult, TopicDataRequest} from '../../../types/api/topic';
import {convertBytesObjectToSpeed} from '../../../utils/bytesParsers';
import {reachObjectCreationGoal} from '../../../utils/objectCreationMetrics';
import {isQueryErrorResponse, parseQueryAPIResponse} from '../../../utils/query';
import {parseLag, parseTimestampToIdleTime} from '../../../utils/timeParsers';
import {api} from '../api';

import type {TopicFormValues} from './utils';
import {AutoPartitioningStrategy, buildAlterTopicQuery, buildCreateTopicQuery} from './utils';

export const TOPIC_MESSAGE_SIZE_LIMIT = 100;

export interface TopicParams {
    path: string;
    database: string;
    databaseFullPath: string;
}

interface GetTopicQueryArgs extends TopicParams {
    useMetaProxy?: boolean;
    environment?: string;
    clusterName?: string;
    backend?: string;
}

interface TopicDataQueryRequest extends TopicDataRequest {
    clusterName?: string;
    useMeta?: boolean;
}

const DEFAULT_WRITE_QUOTA_BYTES = 1024 * 1024;

export const topicApi = api.injectEndpoints({
    endpoints: (build) => ({
        getTopic: build.query({
            queryFn: async ({
                path,
                database,
                databaseFullPath,
                useMetaProxy,
            }: GetTopicQueryArgs) => {
                try {
                    const data = await window.api.viewer.getTopic({
                        path: {path, databaseFullPath, useMetaProxy},
                        database,
                    });
                    // On older version it can return HTML page of Developer UI with an error
                    if (typeof data !== 'object') {
                        return {error: {}};
                    }
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All'],
        }),
        getTopicData: build.query({
            queryFn: async ({clusterName, useMeta, ...params}: TopicDataQueryRequest) => {
                try {
                    const requestParams = {
                        message_size_limit: TOPIC_MESSAGE_SIZE_LIMIT,
                        ...params,
                    };

                    const data =
                        useMeta && window.api.meta
                            ? await window.api.meta.getSchemaTopicData({
                                  ...requestParams,
                                  clusterName,
                              })
                            : await window.api.viewer.getTopicData(requestParams);

                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            keepUnusedDataFor: 0,
        }),
        createTopic: build.mutation({
            queryFn: async ({
                database,
                formData,
            }: {
                database: string;
                formData: TopicFormValues;
            }) => {
                reachObjectCreationGoal('createObject', 'topic');
                try {
                    const query = buildCreateTopicQuery(formData);

                    const response = await window.api.viewer.sendQuery({
                        query,
                        database,
                        action: 'execute-query',
                    });

                    if (isQueryErrorResponse(response)) {
                        reachObjectCreationGoal('createObjectError', 'topic', response);
                        return {error: response};
                    }

                    const data = parseQueryAPIResponse(response);
                    reachObjectCreationGoal('createObjectSuccess', 'topic');
                    return {data};
                } catch (error) {
                    reachObjectCreationGoal('createObjectError', 'topic', error);
                    return {error};
                }
            },
            invalidatesTags: (_result, error) => (error ? [] : ['All']),
        }),
        updateTopic: build.mutation({
            queryFn: async ({
                database,
                formData,
            }: {
                database: string;
                formData: TopicFormValues;
            }) => {
                try {
                    const query = buildAlterTopicQuery(formData);

                    const response = await window.api.viewer.sendQuery({
                        query,
                        database,
                        action: 'execute-query',
                    });

                    if (isQueryErrorResponse(response)) {
                        return {error: response};
                    }

                    return {data: parseQueryAPIResponse(response)};
                } catch (error) {
                    return {error};
                }
            },
            invalidatesTags: (_result, error) => (error ? [] : ['All']),
        }),
    }),
    overrideExisting: 'throw',
});

const selectTopicStats = (topic: DescribeTopicResult | undefined) => topic?.topic_stats;
const selectConsumers = (topic: DescribeTopicResult | undefined) => topic?.consumers;

export const selectConsumersNames = createSelector(selectConsumers, (consumers) => {
    return consumers
        ?.map((consumer) => consumer?.name)
        .filter((consumer): consumer is string => consumer !== undefined);
});

export const selectPreparedTopicStats = createSelector(selectTopicStats, (rawTopicStats) => {
    if (!rawTopicStats) {
        return undefined;
    }

    const {
        store_size_bytes = '0',
        min_last_write_time,
        max_write_time_lag,
        bytes_written,
    } = rawTopicStats || {};

    return {
        storeSize: store_size_bytes,
        partitionsIdleTime: parseTimestampToIdleTime(min_last_write_time),
        partitionsWriteLag: parseLag(max_write_time_lag),
        writeSpeed: convertBytesObjectToSpeed(bytes_written),
    };
});

export const selectPreparedConsumersData = createSelector(selectConsumers, (consumers) => {
    return consumers?.map((consumer) => {
        const {name, consumer_stats} = consumer || {};

        const {min_partitions_last_read_time, max_read_time_lag, max_write_time_lag, bytes_read} =
            consumer_stats || {};

        return {
            name,
            readSpeed: convertBytesObjectToSpeed(bytes_read),

            writeLag: parseLag(max_write_time_lag),
            readLag: parseLag(max_read_time_lag),
            readIdleTime: parseTimestampToIdleTime(min_partitions_last_read_time),
        };
    });
});

function parseDurationToSeconds(duration?: string | IProtobufTimeObject): number | undefined {
    if (!duration) {
        return undefined;
    }

    if (typeof duration === 'string') {
        const match = duration.match(/^(\d+)s$/);
        return match ? parseInt(match[1], 10) : undefined;
    }

    if (typeof duration === 'object' && duration.seconds !== undefined) {
        return typeof duration.seconds === 'string'
            ? parseInt(duration.seconds, 10)
            : duration.seconds;
    }

    return undefined;
}

export function prepareTopicFormValues(topicData: DescribeTopicResult): TopicFormValues {
    const minActivePartitions = parseInt(
        topicData.partitioning_settings?.min_active_partitions ?? '1',
        10,
    );
    const maxActivePartitions = parseInt(
        topicData.partitioning_settings?.max_active_partitions ?? '0',
        10,
    );
    const parsedWriteQuotaBytes = parseInt(
        topicData.partition_write_speed_bytes_per_second ?? '',
        10,
    );

    const writeQuotaBytes = Number.isFinite(parsedWriteQuotaBytes)
        ? parsedWriteQuotaBytes
        : DEFAULT_WRITE_QUOTA_BYTES;
    const autoPartitioningSettings = topicData.partitioning_settings?.auto_partitioning_settings;
    const autoPartitioningStrategy = String(
        autoPartitioningSettings?.strategy ?? AutoPartitioningStrategy.Unspecified,
    );
    const autoPartitioningEnabled =
        autoPartitioningStrategy !== AutoPartitioningStrategy.Disabled &&
        autoPartitioningStrategy !== AutoPartitioningStrategy.Unspecified;
    const partitionWriteSpeed = autoPartitioningSettings?.partition_write_speed;

    return {
        name: topicData.self?.name,
        shards: minActivePartitions,
        writeQuotaBytes,
        autoPartitioning: {
            enabled: autoPartitioningEnabled,
            mode: autoPartitioningStrategy,
            minPartitions: minActivePartitions,
            maxPartitions: maxActivePartitions > 0 ? maxActivePartitions : undefined,
            stabilizationWindow: parseDurationToSeconds(partitionWriteSpeed?.stabilization_window),
            upUtilization: partitionWriteSpeed?.up_utilization_percent,
        },
    };
}

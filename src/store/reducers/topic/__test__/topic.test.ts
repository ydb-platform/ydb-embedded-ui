import type {DescribeTopicResult} from '../../../../types/api/topic';
import {prepareTopicFormValues} from '../topic';
import {AutoPartitioningStrategy} from '../utils';

describe('prepareTopicFormValues', () => {
    test('derives editable values for auto-partitioned topics', () => {
        const result = prepareTopicFormValues({
            self: {name: 'topic-a'},
            partition_write_speed_bytes_per_second: '262144',
            partitioning_settings: {
                min_active_partitions: '3',
                max_active_partitions: '8',
                auto_partitioning_settings: {
                    strategy: 'AUTO_PARTITIONING_STRATEGY_SCALE_UP',
                    partition_write_speed: {
                        stabilization_window: {seconds: '120'},
                        up_utilization_percent: 75,
                    },
                },
            },
        } as DescribeTopicResult);

        expect(result).toEqual({
            name: 'topic-a',
            shards: 3,
            writeQuotaBytes: 262144,
            autoPartitioning: {
                enabled: true,
                mode: AutoPartitioningStrategy.ScaleUp,
                minPartitions: 3,
                maxPartitions: 8,
                stabilizationWindow: 120,
                upUtilization: 75,
            },
        });
    });

    test('keeps fixed-partition topics on YDB defaults', () => {
        const result = prepareTopicFormValues({
            self: {name: 'topic-legacy'},
            partition_write_speed_bytes_per_second: '1048576',
            partitioning_settings: {
                min_active_partitions: '2',
                auto_partitioning_settings: {
                    strategy: 'AUTO_PARTITIONING_STRATEGY_DISABLED',
                },
            },
        } as DescribeTopicResult);

        expect(result).toEqual({
            name: 'topic-legacy',
            shards: 2,
            writeQuotaBytes: 1048576,
            autoPartitioning: {
                enabled: false,
                mode: AutoPartitioningStrategy.Disabled,
                minPartitions: 2,
                maxPartitions: undefined,
                stabilizationWindow: undefined,
                upUtilization: undefined,
            },
        });
    });

    test('falls back for invalid numeric backend values', () => {
        const result = prepareTopicFormValues({
            self: {name: 'topic-b'},
            partition_write_speed_bytes_per_second: 'broken',
            partitioning_settings: {
                min_active_partitions: '1',
                max_active_partitions: 'oops',
                auto_partitioning_settings: {
                    strategy: 'AUTO_PARTITIONING_STRATEGY_UNSPECIFIED',
                },
            },
        } as DescribeTopicResult);

        expect(result).toEqual({
            name: 'topic-b',
            shards: 1,
            writeQuotaBytes: 1024 * 1024,
            autoPartitioning: {
                enabled: false,
                mode: AutoPartitioningStrategy.Unspecified,
                minPartitions: 1,
                maxPartitions: undefined,
                stabilizationWindow: undefined,
                upUtilization: undefined,
            },
        });
    });
});

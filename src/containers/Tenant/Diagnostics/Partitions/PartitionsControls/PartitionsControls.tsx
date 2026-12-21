import React from 'react';

import escapeRegExp from 'lodash/escapeRegExp';

import {Search} from '../../../../../components/Search/Search';
import {TopicConsumerSelect} from '../../TopicConsumerSelect/TopicConsumerSelect';
import {b} from '../Partitions';
import i18n from '../i18n';
import type {PreparedPartitionDataWithHosts} from '../utils/types';

interface PartitionsControlsProps {
    consumers: string[] | undefined;
    selectedConsumer?: string;
    onSelectedConsumerChange: (consumer?: string) => void;
    selectDisabled: boolean;
    partitions: PreparedPartitionDataWithHosts[] | undefined;
    onSearchChange: (filteredPartitions: PreparedPartitionDataWithHosts[]) => void;
}

export const PartitionsControls = ({
    consumers,
    selectedConsumer,
    onSelectedConsumerChange,
    selectDisabled,
    partitions,
    onSearchChange,
}: PartitionsControlsProps) => {
    const [generalSearchValue, setGeneralSearchValue] = React.useState('');
    const [partitionIdSearchValue, setPartitionIdSearchValue] = React.useState('');

    React.useEffect(() => {
        if (!partitions) {
            return;
        }

        const partitionIdRe = new RegExp(escapeRegExp(partitionIdSearchValue.trim()), 'i');
        const generalRe = new RegExp(escapeRegExp(generalSearchValue.trim()), 'i');

        const filteredPartitions = partitions.filter((partition) => {
            const {
                partitionId,
                readerName,
                readSessionId,
                partitionNodeId,
                connectionNodeId,
                partitionHost,
                connectionHost,
            } = partition;

            const isPartitionIdMatch = partitionIdRe.test(String(partitionId));

            const otherValues = [
                readerName,
                readSessionId,
                partitionNodeId,
                connectionNodeId,
                partitionHost,
                connectionHost,
            ]
                .filter(Boolean)
                .map(String);

            const isOtherValuesMatch =
                otherValues.length === 0 || otherValues.some((value) => generalRe.test(value));

            return isPartitionIdMatch && isOtherValuesMatch;
        });

        onSearchChange(filteredPartitions);
    }, [partitionIdSearchValue, generalSearchValue, partitions, onSearchChange]);

    const handlePartitionIdSearchChange = (value: string) => {
        setPartitionIdSearchValue(value);
    };

    const handleGeneralSearchChange = (value: string) => {
        setGeneralSearchValue(value);
    };

    return (
        <React.Fragment>
            <TopicConsumerSelect
                consumers={consumers}
                value={selectedConsumer}
                onChange={onSelectedConsumerChange}
                disabled={selectDisabled}
            />
            <Search
                onChange={handlePartitionIdSearchChange}
                placeholder={i18n('controls.partitionSearch')}
                className={b('search', {partition: true})}
                value={partitionIdSearchValue}
            />
            <Search
                onChange={handleGeneralSearchChange}
                placeholder={i18n('controls.generalSearch')}
                className={b('search', {general: true})}
                value={generalSearchValue}
            />
        </React.Fragment>
    );
};

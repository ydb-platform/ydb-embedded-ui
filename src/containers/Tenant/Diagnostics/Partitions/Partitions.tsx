import React from 'react';

import {skipToken} from '@reduxjs/toolkit/query';

import {ResponseError} from '../../../../components/Errors/ResponseError';
import {ResizeableDataTable} from '../../../../components/ResizeableDataTable/ResizeableDataTable';
import {TableColumnSetup} from '../../../../components/TableColumnSetup/TableColumnSetup';
import {TableWithControlsLayout} from '../../../../components/TableWithControlsLayout/TableWithControlsLayout';
import {nodesListApi, selectNodesMap} from '../../../../store/reducers/nodesList';
import {
    getPartitionsQueryArgs,
    partitionsApi,
} from '../../../../store/reducers/partitions/partitions';
import type {TopicParams} from '../../../../store/reducers/topic/topic';
import {cn} from '../../../../utils/cn';
import {DEFAULT_TABLE_SETTINGS} from '../../../../utils/constants';
import {useAutoRefreshInterval, useTypedSelector} from '../../../../utils/hooks';
import {useTopicConsumers} from '../TopicConsumerSelect/useTopicConsumers';

import {PartitionsControls} from './PartitionsControls/PartitionsControls';
import {PARTITIONS_COLUMNS_WIDTH_LS_KEY} from './columns';
import i18n from './i18n';
import {addHostToPartitions} from './utils';
import type {PreparedPartitionDataWithHosts} from './utils/types';
import {useGetPartitionsColumns} from './utils/useGetPartitionsColumns';

import './Partitions.scss';

export const b = cn('ydb-diagnostics-partitions');

export const Partitions = (topic: TopicParams) => {
    const {database} = topic;
    const [partitionsToRender, setPartitionsToRender] = React.useState<
        PreparedPartitionDataWithHosts[]
    >([]);

    const [autoRefreshInterval] = useAutoRefreshInterval();
    const {
        useMetaProxy,
        consumerNames: consumers,
        requestedConsumerName,
        selectedConsumer,
        onConsumerChange,
        isLoading: topicLoading,
        error: topicError,
    } = useTopicConsumers(topic);
    const {
        currentData: nodesData,
        isFetching: nodesIsFetching,
        error: nodesError,
    } = nodesListApi.useGetNodesListQuery({database}, undefined);
    const nodesLoading = nodesIsFetching && nodesData === undefined;
    const nodeHostsMap = useTypedSelector((state) => selectNodesMap(state, database));

    // describe_consumer can succeed even when describe_topic fails.
    const fallbackName = topicError && !selectedConsumer ? requestedConsumerName : undefined;
    const consumerName = selectedConsumer?.name ?? fallbackName;
    const {columnsToShow, columnsToSelect, setColumns} = useGetPartitionsColumns(consumerName);
    const params = topicLoading
        ? skipToken
        : getPartitionsQueryArgs({...topic, consumerName, useMetaProxy});
    const {
        currentData: partitionsData,
        isFetching: partitionsIsFetching,
        error: partitionsError,
    } = partitionsApi.useGetPartitionsQuery(params, {pollingInterval: autoRefreshInterval});
    const partitionsLoading = partitionsIsFetching && partitionsData === undefined;

    const partitionsWithHosts = React.useMemo(() => {
        return addHostToPartitions(partitionsData, nodeHostsMap);
    }, [partitionsData, nodeHostsMap]);

    const loading = topicLoading || nodesLoading || partitionsLoading;

    const error = nodesError || topicError || partitionsError;

    const renderControls = () => {
        return (
            <PartitionsControls
                consumers={fallbackName ? [fallbackName] : consumers}
                selectedConsumer={consumerName}
                onSelectedConsumerChange={onConsumerChange}
                selectDisabled={Boolean(error) || loading}
                partitions={partitionsWithHosts}
                onSearchChange={setPartitionsToRender}
            />
        );
    };

    const renderExtraControls = () => {
        return <TableColumnSetup items={columnsToSelect} showStatus onUpdate={setColumns} />;
    };

    const renderContent = () => {
        return (
            <ResizeableDataTable
                columnsWidthLSKey={PARTITIONS_COLUMNS_WIDTH_LS_KEY}
                wrapperClassName={b('table')}
                data={partitionsToRender}
                columns={columnsToShow}
                isLoading={loading}
                settings={DEFAULT_TABLE_SETTINGS}
                emptyDataMessage={i18n('table.emptyDataMessage')}
            />
        );
    };

    return (
        <TableWithControlsLayout className={b()}>
            <TableWithControlsLayout.Controls renderExtraControls={renderExtraControls}>
                {renderControls()}
            </TableWithControlsLayout.Controls>
            <TableWithControlsLayout.Table>
                {error ? <ResponseError error={error} /> : null}
                {partitionsData ? renderContent() : null}
            </TableWithControlsLayout.Table>
        </TableWithControlsLayout>
    );
};

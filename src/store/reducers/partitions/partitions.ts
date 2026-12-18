import {createSlice} from '@reduxjs/toolkit';
import type {PayloadAction} from '@reduxjs/toolkit';

import {backend, clusterName, environment} from '../../runtimeParams';
import {api} from '../api';
import type {TopicParams} from '../topic/topic';

import type {CommitOffsetParams} from './types';
import {prepareConsumerPartitions, prepareTopicPartitions} from './utils';

const initialState: {
    selectedConsumer?: string;
} = {};

const slice = createSlice({
    name: 'partitions',
    initialState,
    reducers: {
        setSelectedConsumer: (state, action: PayloadAction<string | undefined>) => {
            state.selectedConsumer = action.payload;
        },
    },
});

export const {setSelectedConsumer} = slice.actions;
export default slice.reducer;

interface GetPartitionsParams extends TopicParams {
    consumerName?: string;
    useMetaProxy?: boolean;
}

export function getPartitionsQueryArgs(params: GetPartitionsParams) {
    return {...params, environment, clusterName, backend};
}

export const partitionsApi = api.injectEndpoints({
    endpoints: (build) => ({
        getPartitions: build.query({
            queryFn: async (
                {
                    path,
                    database,
                    consumerName,
                    databaseFullPath,
                    useMetaProxy,
                }: ReturnType<typeof getPartitionsQueryArgs>,
                {signal},
            ) => {
                try {
                    if (consumerName) {
                        const response = await window.api.viewer.getConsumer(
                            {
                                path: {path, databaseFullPath, useMetaProxy},
                                database,
                                consumer: consumerName,
                            },
                            {signal},
                        );
                        const rawPartitions = response.partitions;
                        const data = prepareConsumerPartitions(rawPartitions);
                        return {data};
                    } else {
                        const response = await window.api.viewer.getTopic(
                            {path: {path, databaseFullPath, useMetaProxy}, database},
                            {signal},
                        );
                        const rawPartitions = response.partitions;
                        const data = prepareTopicPartitions(rawPartitions);
                        return {data};
                    }
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All', 'Partitions'],
        }),
        commitOffset: build.mutation({
            queryFn: async (
                {database, path, consumer, partitionId, offset}: CommitOffsetParams,
                {signal},
            ) => {
                try {
                    const data = await window.api.viewer.commitOffset(
                        {
                            database,
                            path,
                            consumer,
                            partitionId,
                            offset,
                        },
                        {signal},
                    );
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            invalidatesTags: ['Partitions'],
        }),
    }),
    overrideExisting: 'throw',
});

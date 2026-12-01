import {createSlice} from '@reduxjs/toolkit';
import type {PayloadAction} from '@reduxjs/toolkit';

import {api} from '../api';
import {CLUSTER_DATA_LIST_TAG} from '../entityDataTags';

import type {ClustersFilters} from './types';
import {prepareClustersData} from './utils';

const initialState: ClustersFilters = {
    availability: ['available'],
    status: [],
    service: [],
    version: [],
    galaxy: [],
};

const slice = createSlice({
    name: 'clusters',
    initialState,
    reducers: {
        changeClustersFilters: (state, action: PayloadAction<Partial<ClustersFilters>>) => ({
            ...state,
            ...action.payload,
        }),
    },
});

export default slice.reducer;
export const {changeClustersFilters} = slice.actions;

export const clustersApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getClustersList: builder.query({
            queryFn: async (_, {signal}) => {
                try {
                    if (window.api.meta) {
                        const data = await window.api.meta.getClustersList(undefined, {signal});
                        return {data: prepareClustersData(data)};
                    } else {
                        throw new Error('Method is not implemented.');
                    }
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All', CLUSTER_DATA_LIST_TAG],
        }),
        /**
         * Fast list without live clusters data, used to render the table
         * while the full list (getClustersList) is still loading
         */
        getClustersBaseList: builder.query({
            queryFn: async (_, {signal}) => {
                try {
                    if (window.api.meta) {
                        const data = await window.api.meta.getClustersBaseList(undefined, {signal});
                        return {data: prepareClustersData({clusters: data?.clusters})};
                    } else {
                        throw new Error('Method is not implemented.');
                    }
                } catch (error) {
                    return {error};
                }
            },
            providesTags: ['All', CLUSTER_DATA_LIST_TAG],
        }),
    }),
    overrideExisting: 'throw',
});

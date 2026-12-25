import React from 'react';

import {createSlice} from '@reduxjs/toolkit';
import type {PayloadAction} from '@reduxjs/toolkit';

import type {TDirEntry, TEvDescribeSchemeResult} from '../../../types/api/schema';
import {backend, clusterName, environment} from '../../runtimeParams';
import {api} from '../api';

const initialState = {
    loading: true,
    data: {},
    currentSchemaPath: undefined,
    showPreview: false,
};

const slice = createSlice({
    name: 'schema',
    initialState,
    reducers: {
        setShowPreview: (state, action: PayloadAction<boolean>) => {
            state.showPreview = action.payload;
        },
    },
    selectors: {
        selectShowPreview: (state) => state.showPreview,
    },
});

export default slice.reducer;
export const {setShowPreview} = slice.actions;
export const {selectShowPreview} = slice.selectors;

interface SchemaPathParams {
    path: string;
    database: string;
    databaseFullPath: string;
    useMetaProxy?: boolean;
}

export function getSchemaScopeKey({
    database,
    databaseFullPath,
    useMetaProxy,
}: Omit<SchemaPathParams, 'path'>) {
    return JSON.stringify([
        environment,
        clusterName,
        backend,
        database,
        databaseFullPath,
        useMetaProxy ?? false,
    ]);
}

function scopedSchemaArgs(params: SchemaPathParams) {
    return {...params, scopeKey: getSchemaScopeKey(params)};
}

export const schemaApi = api.injectEndpoints({
    endpoints: (builder) => ({
        createDirectory: builder.mutation<
            unknown,
            {database: string; path: string; databaseFullPath: string; useMetaProxy?: boolean}
        >({
            queryFn: async ({database, path, databaseFullPath, useMetaProxy}, {signal}) => {
                try {
                    const data = await window.api.scheme.createSchemaDirectory(
                        {database, path: {path, databaseFullPath, useMetaProxy}},
                        {signal},
                    );
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
        }),
        getSchema: builder.query<
            {[path: string]: TEvDescribeSchemeResult & {partial?: boolean}},
            SchemaPathParams & {scopeKey: string}
        >({
            queryFn: async ({path, database, databaseFullPath, useMetaProxy}, {signal}) => {
                try {
                    const data = await window.api.viewer.getSchema(
                        {path: {path, databaseFullPath, useMetaProxy}, database},
                        {signal},
                    );
                    if (!data) {
                        return {error: new Error('Schema is not available')};
                    }
                    return {data: {[path]: data, ...getSchemaChildren(data)}};
                } catch (error) {
                    return {error};
                }
            },
            keepUnusedDataFor: Infinity,
            serializeQueryArgs: ({queryArgs: {scopeKey}}) => ({scopeKey}),
            merge: (existing, incoming, {arg: {path}}) => {
                const {[path]: data, ...children} = incoming;
                if (data) {
                    return {
                        ...children,
                        ...existing,
                        [path]: data,
                    };
                }
                return existing;
            },
        }),
        getSchemaPathChildren: builder.query<
            TDirEntry[],
            {path: string; database: string; databaseFullPath: string; useMetaProxy?: boolean}
        >({
            queryFn: async ({path, database, databaseFullPath, useMetaProxy}, {signal}) => {
                try {
                    const data = await window.api.viewer.getSchema(
                        {path: {path, databaseFullPath, useMetaProxy}, database},
                        {signal},
                    );
                    return {data: data?.PathDescription?.Children ?? []};
                } catch (error) {
                    return {error};
                }
            },
        }),
    }),
    overrideExisting: 'throw',
});

function getSchemaChildren(data: TEvDescribeSchemeResult) {
    const children: {[path: string]: TEvDescribeSchemeResult & {partial?: boolean}} = {};
    const {PathDescription: {Children = []} = {}, Path: path} = data;
    for (const child of Children) {
        const {Name = ''} = child;
        const childPath = `${path}/${Name}`;
        children[childPath] = {PathDescription: {Self: child}, Path: childPath, partial: true};
    }
    return children;
}

export function useGetSchemaQuery(params: SchemaPathParams) {
    const {path} = params;
    const {currentData, isFetching, error, refetch, originalArgs} = schemaApi.useGetSchemaQuery(
        scopedSchemaArgs(params),
    );

    const data = currentData?.[path];
    const isLoading = isFetching && data === undefined;
    const currentPathError = originalArgs?.path === path ? error : undefined;

    const shouldLoad = !isLoading && ((!data && !error) || data?.partial);
    React.useEffect(() => {
        if (shouldLoad) {
            refetch();
        }
    }, [refetch, path, shouldLoad]);

    return {data, isLoading, error: currentPathError};
}

export function useCachedSchemaObject(params: SchemaPathParams) {
    const {data} = schemaApi.endpoints.getSchema.useQueryState(scopedSchemaArgs(params), {
        selectFromResult: ({currentData}) => ({data: currentData?.[params.path]}),
    });
    return data;
}

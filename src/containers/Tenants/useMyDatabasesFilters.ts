import React from 'react';

import {StringParam, createEnumParam, useQueryParams} from 'use-query-params';

import {filterTenantsBySearch} from '../../store/reducers/tenants/filters';
import type {PreparedTenant} from '../../store/reducers/tenants/types';
import {useEventHandler} from '../../utils/hooks/useEventHandler';
import {useRememberedSearch} from '../HomePage/useHomePageSearch';

import {MY_DATABASE_TYPES} from './constants';
import {ENVIRONMENT_FILTERS_PARAMS} from './environmentFilters';
import type {DatabaseRow} from './types';

export interface DatabaseFilters {
    search: string;
    clusters: string[];
    databaseType?: (typeof MY_DATABASE_TYPES)[number];
}

export interface DatabaseFiltersController {
    value: DatabaseFilters;
    update: (changes: Partial<DatabaseFilters>) => void;
    reset: () => void;
    /** Allows debounced controls to discard drafts even when the applied filters were empty. */
    resetVersion: number;
}

const queryParamsConfig = {
    ...ENVIRONMENT_FILTERS_PARAMS,
    search: StringParam,
    databaseType: createEnumParam(MY_DATABASE_TYPES),
};

export function isMyDatabase({Type}: DatabaseRow) {
    return MY_DATABASE_TYPES.some((type) => type === Type);
}

export function useMyDatabasesFilters(rows: DatabaseRow[], allTenants: PreparedTenant[]) {
    const [{search: searchFromQuery, databaseType, cluster: clusters}, setQueryParams] =
        useQueryParams(queryParamsConfig);
    const {search, saveSearch} = useRememberedSearch('databases', searchFromQuery, setQueryParams);

    const [resetVersion, markReset] = React.useReducer((version: number) => version + 1, 0);
    const update = useEventHandler((changes: Partial<DatabaseFilters>) => {
        setQueryParams(
            {
                ...('search' in changes && {search: changes.search || undefined}),
                ...('clusters' in changes && {cluster: changes.clusters ?? []}),
                ...('databaseType' in changes && {databaseType: changes.databaseType}),
            },
            'replaceIn',
        );
        if ('search' in changes) {
            const nextSearch = changes.search ?? '';
            // An explicit patch can replace a pending draft without changing the URL value.
            if (nextSearch === search) {
                markReset();
            }
            saveSearch(nextSearch);
        }
    });
    const reset = React.useCallback(() => {
        update({search: '', clusters: [], databaseType: undefined});
    }, [update]);

    const filters = React.useMemo<DatabaseFiltersController>(
        () => ({
            value: {search, clusters, databaseType: databaseType ?? undefined},
            update,
            reset,
            resetVersion,
        }),
        [search, clusters, databaseType, update, reset, resetVersion],
    );

    // A hidden database can still claim the same database_id as a visible row.
    const matchingRows = React.useMemo(
        () => filterTenantsBySearch(rows, search, allTenants),
        [rows, search, allTenants],
    );
    const filteredRows = React.useMemo(() => {
        if (!databaseType && !clusters.length) {
            return matchingRows;
        }
        const selectedClusters = new Set(clusters);
        return matchingRows.filter(
            (row) =>
                (!databaseType || row.Type === databaseType) &&
                (!selectedClusters.size || selectedClusters.has(row.Cluster ?? '')),
        );
    }, [matchingRows, databaseType, clusters]);

    return {filteredRows, filters};
}

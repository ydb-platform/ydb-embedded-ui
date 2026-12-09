import React from 'react';

import {Select} from '@gravity-ui/uikit';
import {createEnumParam, useQueryParams} from 'use-query-params';

import {ClusterFilter} from './ClusterFilter';
import {MY_DATABASE_TYPES} from './constants';
import {ENVIRONMENT_FILTERS_PARAMS} from './environmentFilters';
import i18n from './i18n';
import type {DatabaseRow} from './types';

const databaseTypeOptions = MY_DATABASE_TYPES.map((type) => ({value: type, content: type}));

const queryParamsConfig = {
    ...ENVIRONMENT_FILTERS_PARAMS,
    databaseType: createEnumParam<string>(MY_DATABASE_TYPES),
};

export function isMyDatabase({Type}: DatabaseRow) {
    return MY_DATABASE_TYPES.some((type) => type === Type);
}

export function useMyDatabasesFilters(tenants: DatabaseRow[], filteredRows: DatabaseRow[]) {
    const [{databaseType, cluster: clusters}, setQueryParams] = useQueryParams(queryParamsConfig);

    const rows = React.useMemo(() => {
        if (!databaseType && !clusters.length) {
            return filteredRows;
        }
        const selectedClusters = new Set(clusters);
        return filteredRows.filter(
            (row) =>
                (!databaseType || row.Type === databaseType) &&
                (!selectedClusters.size || selectedClusters.has(row.Cluster ?? '')),
        );
    }, [filteredRows, databaseType, clusters]);

    const controls = (
        <React.Fragment>
            <Select
                label={`${i18n('column-type')}:`}
                aria-label={i18n('column-type')}
                placeholder={i18n('value_all')}
                width={200}
                hasClear
                options={databaseTypeOptions}
                value={databaseType ? [databaseType] : []}
                onUpdate={([value]) => setQueryParams({databaseType: value}, 'replaceIn')}
            />
            <ClusterFilter
                rows={tenants}
                value={clusters}
                onChange={(values) => setQueryParams({cluster: values}, 'replaceIn')}
            />
        </React.Fragment>
    );

    return {rows, controls, filterKey: JSON.stringify([databaseType, clusters])};
}

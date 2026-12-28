import React from 'react';

import {Select} from '@gravity-ui/uikit';

import {cn} from '../../utils/cn';
import {HomePageSearch} from '../HomePage/HomePageSearch';

import {ClusterFilter} from './ClusterFilter';
import {MY_DATABASE_TYPES} from './constants';
import i18n from './i18n';
import type {DatabaseRow} from './types';
import type {DatabaseFilters, DatabaseFiltersController} from './useMyDatabasesFilters';

import './Tenants.scss';

const b = cn('tenants');

const databaseTypeOptions = MY_DATABASE_TYPES.map((type) => ({value: type, content: type}));

interface DatabaseFiltersBarProps {
    rows: DatabaseRow[];
    filters: DatabaseFiltersController;
}

// Keep both selects out of the search update, including the list of cluster options.
const DatabaseSelectors = React.memo(
    ({
        rows,
        databaseType,
        clusters,
        update,
    }: {
        rows: DatabaseRow[];
        databaseType: DatabaseFilters['databaseType'];
        clusters: string[];
        update: DatabaseFiltersController['update'];
    }) => (
        <React.Fragment>
            <Select
                label={`${i18n('column-type')}:`}
                aria-label={i18n('column-type')}
                placeholder={i18n('value_all')}
                width={200}
                hasClear
                options={databaseTypeOptions}
                value={databaseType ? [databaseType] : []}
                onUpdate={([selected]) =>
                    update({databaseType: MY_DATABASE_TYPES.find((type) => type === selected)})
                }
            />
            <ClusterFilter
                rows={rows}
                value={clusters}
                onChange={(selected) => update({clusters: selected})}
            />
        </React.Fragment>
    ),
);

/** Standalone search for custom views with their own filter controls. */
export function DatabaseSearch({filters}: {filters: DatabaseFiltersController}) {
    return (
        <HomePageSearch
            list="databases"
            value={filters.value.search}
            resetVersion={filters.resetVersion}
            onChange={(search) => filters.update({search})}
            placeholder={i18n('context_search-databases')}
            className={b('search')}
        />
    );
}

export function DatabaseFiltersBar({rows, filters}: DatabaseFiltersBarProps) {
    const {value, update} = filters;
    return (
        <React.Fragment>
            <DatabaseSearch filters={filters} />
            <DatabaseSelectors
                rows={rows}
                databaseType={value.databaseType}
                clusters={value.clusters}
                update={update}
            />
        </React.Fragment>
    );
}

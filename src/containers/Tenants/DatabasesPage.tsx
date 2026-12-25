import React from 'react';

import {uiFactory} from '../../uiFactory/uiFactory';

import {DatabaseDrawerHealthcheck} from './DatabaseDrawerHealthcheck';
import {DatabaseFiltersBar} from './DatabaseFiltersBar';
import {TenantsTable} from './TenantsTable';
import type {DatabasesViewProps} from './types';
import {useDatabaseRows} from './useDatabaseRows';
import {useMyDatabasesFilters} from './useMyDatabasesFilters';

const DefaultDatabasesView = React.memo((model: DatabasesViewProps) => {
    const {filters, rows, filteredRows} = model;
    return (
        <TenantsTable
            model={model}
            filteredRows={filteredRows}
            controls={<DatabaseFiltersBar rows={rows} filters={filters} />}
        />
    );
});

export function DatabasesPage({
    environmentName,
    scrollContainerRef,
}: Pick<DatabasesViewProps, 'environmentName' | 'scrollContainerRef'>) {
    const {list, allTenants} = useDatabaseRows({
        myDatabases: true,
        environmentName,
        isMetaDatabasesAvailable: true,
    });
    const {filteredRows, filters} = useMyDatabasesFilters(list.rows, allTenants);
    const View = uiFactory.DatabasesView ?? DefaultDatabasesView;

    return (
        <DatabaseDrawerHealthcheck rows={list.rows} environmentName={environmentName}>
            {(openHealthcheck) => (
                <View
                    {...list}
                    filteredRows={filteredRows}
                    filters={filters}
                    environmentName={environmentName}
                    scrollContainerRef={scrollContainerRef}
                    openHealthcheck={openHealthcheck}
                />
            )}
        </DatabaseDrawerHealthcheck>
    );
}

import React from 'react';

import {Flex} from '@gravity-ui/uikit';

import {TableColumnSetup} from '../../components/TableColumnSetup/TableColumnSetup';
import {useSelectedColumns} from '../../utils/hooks/useSelectedColumns';

import {DatabaseTable, DatabaseTableLayout, useDatabaseTable} from './DatabaseTable';
import {
    DATABASES_COLUMNS_TITLES,
    DATABASES_DEFAULT_COLUMNS,
    DATABASES_REQUIRED_COLUMNS,
    DATABASES_TABLE_SETTINGS_KEYS,
    MY_DATABASES_DEFAULT_COLUMNS,
    MY_DATABASES_TABLE_SETTINGS_KEYS,
} from './constants';
import type {DatabaseListState, DatabaseRow, DatabasesViewProps} from './types';
import type {ClusterTableOptions} from './useDatabaseColumns';

interface TenantsTableProps {
    model: DatabaseListState & Partial<Pick<DatabasesViewProps, 'filters' | 'environmentName'>>;
    filteredRows: DatabaseRow[];
    additionalFilters?: readonly unknown[];
    controls: React.ReactNode;
    cluster?: ClusterTableOptions;
    createButton?: React.ReactNode;
    emptyState?: React.ReactNode;
}

export function TenantsTable({
    model,
    filteredRows,
    additionalFilters,
    controls,
    cluster,
    createButton,
    emptyState,
}: TenantsTableProps) {
    const {columns, tableProps} = useDatabaseTable(model, cluster);
    const {columnsToShow, columnsToSelect, setColumns} = useSelectedColumns(
        columns,
        (cluster ? DATABASES_TABLE_SETTINGS_KEYS : MY_DATABASES_TABLE_SETTINGS_KEYS).columns,
        DATABASES_COLUMNS_TITLES,
        cluster ? DATABASES_DEFAULT_COLUMNS : MY_DATABASES_DEFAULT_COLUMNS,
        DATABASES_REQUIRED_COLUMNS,
    );
    return (
        <DatabaseTableLayout
            model={model}
            count={filteredRows.length}
            additionalFilters={additionalFilters}
            sortOrder={tableProps.sortOrder}
            controls={controls}
            extraControls={
                <Flex direction="row" gap={3}>
                    {createButton}
                    <TableColumnSetup
                        popupWidth={200}
                        items={columnsToSelect}
                        showStatus
                        onUpdate={setColumns}
                    />
                </Flex>
            }
        >
            {!filteredRows.length && emptyState ? (
                emptyState
            ) : (
                <DatabaseTable {...tableProps} rows={filteredRows} columns={columnsToShow} />
            )}
        </DatabaseTableLayout>
    );
}

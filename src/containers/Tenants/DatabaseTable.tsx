import React from 'react';

import type {Column, SortOrder} from '@gravity-ui/react-data-table';

import {DataIssuesAlert} from '../../components/DataIssuesAlert/DataIssuesAlert';
import {EntitiesCount} from '../../components/EntitiesCount';
import {ResponseError} from '../../components/Errors/ResponseError';
import {ResizeableDataTable} from '../../components/ResizeableDataTable/ResizeableDataTable';
import {TableWithControlsLayout} from '../../components/TableWithControlsLayout/TableWithControlsLayout';
import {cn} from '../../utils/cn';
import {DEFAULT_TABLE_SETTINGS, EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';

import {DATABASES_TABLE_SETTINGS_KEYS, MY_DATABASES_TABLE_SETTINGS_KEYS} from './constants';
import {getDatabaseRowKey} from './databaseRowKey';
import i18n from './i18n';
import type {DatabaseListState, DatabaseRow, DatabasesViewProps} from './types';
import type {ClusterTableOptions} from './useDatabaseColumns';
import {useDatabaseColumns} from './useDatabaseColumns';

import './Tenants.scss';

const b = cn('tenants');
const SETTINGS_WITH_FOOTER = {...DEFAULT_TABLE_SETTINGS, stickyFooter: 'moving'} as const;

export function useDatabaseTable<T extends DatabaseRow = DatabaseRow>(
    {
        openDatabase,
        openHealthcheck,
        environmentName,
    }: Pick<DatabasesViewProps, 'openDatabase' | 'openHealthcheck' | 'environmentName'>,
    cluster?: ClusterTableOptions,
) {
    const columns = useDatabaseColumns<T>(openHealthcheck, environmentName, cluster);
    const [sortOrder, onSortChange] = React.useState<SortOrder | SortOrder[]>();
    const columnsWidthLSKey = (
        cluster ? DATABASES_TABLE_SETTINGS_KEYS : MY_DATABASES_TABLE_SETTINGS_KEYS
    ).widths;
    // Groups share sorting and widths. Stable props keep unaffected groups memoized.
    const tableProps = React.useMemo(
        () => ({openDatabase, sortOrder, onSortChange, columnsWidthLSKey}),
        [openDatabase, sortOrder, columnsWidthLSKey],
    );

    return {columns, tableProps};
}

type TableSettings = ReturnType<typeof useDatabaseTable>['tableProps'];

export function DatabaseTable<T extends DatabaseRow>({
    rows,
    columns,
    footerData,
    openDatabase,
    columnsWidthLSKey,
    sortOrder,
    onSortChange,
}: TableSettings & {rows: T[]; columns: Column<T>[]; footerData?: T[]}) {
    return (
        <div>
            <ResizeableDataTable<T>
                onKeyboardActivate={openDatabase}
                getKeyboardRowKey={getDatabaseRowKey}
                rowKey={(tenant, index) =>
                    tenant.ControlPlane?.id ? getDatabaseRowKey(tenant) : index
                }
                getKeyboardRowLabel={(tenant) =>
                    tenant.controlPlaneName || tenant.Name || tenant.Id || EMPTY_DATA_PLACEHOLDER
                }
                columnsWidthLSKey={columnsWidthLSKey}
                data={rows}
                columns={columns}
                footerData={footerData}
                settings={footerData ? SETTINGS_WITH_FOOTER : DEFAULT_TABLE_SETTINGS}
                emptyDataMessage={i18n('no-databases')}
                sortOrder={sortOrder}
                onSortChange={onSortChange}
            />
        </div>
    );
}

interface DatabaseTableLayoutProps {
    model: DatabaseListState & Partial<Pick<DatabasesViewProps, 'filters'>>;
    count: number;
    controls: React.ReactNode;
    extraControls: React.ReactNode;
    additionalFilters?: readonly unknown[];
    sortOrder: TableSettings['sortOrder'];
    children: React.ReactNode;
}

export function DatabaseTableLayout({
    model,
    count,
    controls,
    extraControls,
    additionalFilters,
    sortOrder,
    children,
}: DatabaseTableLayoutProps) {
    const {rows, hasData, isLoading, error, problems, listIncomplete, scrollContainerRef} = model;
    const filterKey = JSON.stringify([model.filters?.value, additionalFilters]);
    return (
        <div className={b('table-wrapper')}>
            <TableWithControlsLayout fullHeight keyboardNavigationResetKey={filterKey}>
                <TableWithControlsLayout.Controls renderExtraControls={() => extraControls}>
                    {controls}
                    <EntitiesCount
                        total={rows.length}
                        current={count}
                        label={i18n('field_databases')}
                        loading={isLoading}
                    />
                </TableWithControlsLayout.Controls>
                {error ? <ResponseError error={error} /> : null}
                {!error && problems.length > 0 ? (
                    <DataIssuesAlert
                        issues={[listIncomplete ? 'list-incomplete' : 'partial-data']}
                        problems={problems}
                    />
                ) : null}
                <TableWithControlsLayout.Table
                    scrollContainerRef={scrollContainerRef}
                    loading={isLoading}
                    scrollDependencies={[sortOrder, filterKey]}
                >
                    <div>{hasData && children}</div>
                </TableWithControlsLayout.Table>
            </TableWithControlsLayout>
        </div>
    );
}

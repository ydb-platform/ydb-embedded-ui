import type React from 'react';

import type {Column} from '@gravity-ui/react-data-table';

import type {getTenantLink} from '../../components/TenantNameWrapper/utils';
import type {PreparedTenant} from '../../store/reducers/tenants/types';

export interface DatabaseRow extends PreparedTenant {
    link?: ReturnType<typeof getTenantLink>;
}

export interface DatabasesViewOptions {
    /** Rows displayed across all tables, used for the filtered count. */
    rows: DatabaseRow[];
    controls?: React.ReactNode;
    columnSetup: React.ReactNode;
    /** Change this key when an extension filter changes the visible rows or their order. */
    filterKey?: string;
    tables: React.ReactNode;
}

export interface MyDatabasesViewProps {
    /** All databases on this page, before search and filters. */
    rows: DatabaseRow[];
    filteredRows: DatabaseRow[];
    columns: Column<DatabaseRow>[];
    environmentName?: string;
    /** Render a table using the page's sorting, saved widths and navigation. */
    renderRows: (
        rows: DatabaseRow[],
        columns: Column<DatabaseRow>[],
        footerData?: DatabaseRow[],
    ) => React.ReactElement;
    /** Place the tables and any extra controls inside the common list layout. */
    renderView: (options: DatabasesViewOptions) => React.ReactElement;
}

import type React from 'react';

import type {getTenantLink} from '../../components/TenantNameWrapper/utils';
import type {PreparedTenant} from '../../store/reducers/tenants/types';

import type {DatabaseFiltersController} from './useMyDatabasesFilters';

export interface DatabaseRow extends PreparedTenant {
    /** Available for navigable rows once the current cluster settings are resolved. */
    link?: ReturnType<typeof getTenantLink>;
    canOpenHealthcheck?: boolean;
}

export interface DatabaseListState {
    /** Databases in the current list before any user filters. */
    rows: DatabaseRow[];
    hasData: boolean;
    isLoading: boolean;
    isFetching: boolean;
    error?: unknown;
    problems: string[];
    listIncomplete: boolean;
    openDatabase: (row: DatabaseRow) => void;
    openHealthcheck: (row: DatabaseRow) => void;
    scrollContainerRef: React.RefObject<HTMLElement>;
}

/** Shared list model. The consumer owns the entire presentation, including its controls. */
export interface DatabasesViewProps extends DatabaseListState {
    environmentName?: string;
    filteredRows: DatabaseRow[];
    filters: DatabaseFiltersController;
}

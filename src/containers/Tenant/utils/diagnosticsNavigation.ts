import {
    TENANT_DIAGNOSTICS_TABS_IDS,
    TENANT_PAGES_IDS,
} from '../../../store/reducers/tenant/constants';
import type {TenantDiagnosticsTab, TenantPage} from '../../../store/reducers/tenant/types';

// Nodes and Tablets belong to both pages. Keep the current section for these tabs.
export const DATABASE_PAGE_DIAGNOSTICS_TABS = [
    TENANT_DIAGNOSTICS_TABS_IDS.database,
    TENANT_DIAGNOSTICS_TABS_IDS.monitoring,
    TENANT_DIAGNOSTICS_TABS_IDS.topQueries,
    TENANT_DIAGNOSTICS_TABS_IDS.nodes,
    TENANT_DIAGNOSTICS_TABS_IDS.tablets,
    TENANT_DIAGNOSTICS_TABS_IDS.storage,
    TENANT_DIAGNOSTICS_TABS_IDS.network,
    TENANT_DIAGNOSTICS_TABS_IDS.configs,
    TENANT_DIAGNOSTICS_TABS_IDS.operations,
    TENANT_DIAGNOSTICS_TABS_IDS.backups,
    TENANT_DIAGNOSTICS_TABS_IDS.replications,
] as const satisfies readonly TenantDiagnosticsTab[];

const DATABASE_PAGE_TABS: ReadonlySet<string> = new Set(DATABASE_PAGE_DIAGNOSTICS_TABS);
const DUPLICATED_TABS: ReadonlySet<string> = new Set([
    TENANT_DIAGNOSTICS_TABS_IDS.nodes,
    TENANT_DIAGNOSTICS_TABS_IDS.tablets,
]);

export function isDatabaseOnlyTab(tab: unknown) {
    return typeof tab === 'string' && DATABASE_PAGE_TABS.has(tab) && !DUPLICATED_TABS.has(tab);
}

// A Diagnostics link must not carry a database-only tab or it will look like an old bookmark.
export function getTenantPageChanges(
    page: TenantPage,
    current: {databasePage?: unknown; diagnosticsTab?: unknown},
) {
    if (
        page === TENANT_PAGES_IDS.diagnostics &&
        current.databasePage !== page &&
        isDatabaseOnlyTab(current.diagnosticsTab)
    ) {
        return {databasePage: page, diagnosticsTab: TENANT_DIAGNOSTICS_TABS_IDS.overview};
    }
    return {databasePage: page};
}

export function getTenantPageForDiagnosticsTab(
    tab: TenantDiagnosticsTab,
    currentTenantPage?: TenantPage,
    hasNetworkStats = false,
): TenantPage {
    if (
        tab === TENANT_DIAGNOSTICS_TABS_IDS.network &&
        hasNetworkStats &&
        currentTenantPage === TENANT_PAGES_IDS.diagnostics
    ) {
        return currentTenantPage;
    }
    const onDatabasePage =
        isDatabaseOnlyTab(tab) ||
        (currentTenantPage === TENANT_PAGES_IDS.database && DUPLICATED_TABS.has(tab));

    return onDatabasePage ? TENANT_PAGES_IDS.database : TENANT_PAGES_IDS.diagnostics;
}

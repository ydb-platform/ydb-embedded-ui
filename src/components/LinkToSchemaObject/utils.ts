import {TenantTabsGroups} from '../../containers/Tenant/TenantPages';
import {isDatabaseOnlyTab} from '../../containers/Tenant/utils/diagnosticsNavigation';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../store/reducers/tenant/constants';
import type {TenantDiagnosticsTab} from '../../store/reducers/tenant/types';

type SchemaObjectLinkQueryParams = Record<string, unknown>;

function isTenantDiagnosticsTab(value: unknown): value is TenantDiagnosticsTab {
    return (
        typeof value === 'string' &&
        Object.values(TENANT_DIAGNOSTICS_TABS_IDS).includes(value as TenantDiagnosticsTab)
    );
}

export function getSchemaObjectLinkDiagnosticsTab(
    queryParams: SchemaObjectLinkQueryParams,
): TenantDiagnosticsTab {
    const diagnosticsTab = queryParams[TenantTabsGroups.diagnosticsTab];

    if (!isTenantDiagnosticsTab(diagnosticsTab) || isDatabaseOnlyTab(diagnosticsTab)) {
        return TENANT_DIAGNOSTICS_TABS_IDS.overview;
    }

    return diagnosticsTab;
}

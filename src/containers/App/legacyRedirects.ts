import type {Location} from 'history';
import {matchPath} from 'react-router-dom';

import routes from '../../routes';
import {DEFAULT_USER_SETTINGS, SETTING_KEYS} from '../../store/reducers/settings/constants';
import {
    LEGACY_TENANT_PAGE,
    TENANT_DIAGNOSTICS_TABS_IDS,
    TENANT_PAGE,
    TENANT_PAGES_IDS,
} from '../../store/reducers/tenant/constants';
import {tenantPageSchema} from '../../store/reducers/tenant/types';
import {TenantTabsGroups} from '../Tenant/TenantPages';
import {isDatabaseOnlyTab} from '../Tenant/utils/diagnosticsNavigation';

type LegacyRedirectLocation = Pick<Location, 'pathname' | 'search' | 'hash'>;

export function getLegacyClusterTenantsRedirect({pathname, search, hash}: LegacyRedirectLocation) {
    return {
        pathname: pathname.replace(/\/cluster\/tenants(\/|$)/, '/cluster/databases$1'),
        search,
        hash,
    };
}

function resolveDatabasePage(params: URLSearchParams, initialPage: unknown) {
    const page = params.get(TENANT_PAGE) ?? params.get(LEGACY_TENANT_PAGE);
    const tab = params.get(TenantTabsGroups.diagnosticsTab);

    // Query URLs can retain the previously selected diagnostics tab.
    if (page === TENANT_PAGES_IDS.query) {
        return page;
    }
    // Keep a possible ColumnStore link in Diagnostics. Tenant checks the root path for links by ID.
    const schema = params.get('schema');
    if (
        tab === TENANT_DIAGNOSTICS_TABS_IDS.network &&
        (page === TENANT_PAGES_IDS.diagnostics || page === 'schema') &&
        schema &&
        schema !== params.get('database')
    ) {
        return TENANT_PAGES_IDS.diagnostics;
    }
    if (isDatabaseOnlyTab(tab)) {
        return TENANT_PAGES_IDS.database;
    }
    if (page === 'schema') {
        return TENANT_PAGES_IDS.diagnostics;
    }
    return (
        tenantPageSchema.safeParse(page).data ??
        tenantPageSchema.safeParse(initialPage).data ??
        DEFAULT_USER_SETTINGS[SETTING_KEYS.TENANT_INITIAL_PAGE]
    );
}

/** Resolve bookmarks before the database page requests data. */
export function getDatabaseRedirect(location: LegacyRedirectLocation, initialPage: unknown) {
    const match = matchPath(location.pathname, {
        path: [routes.database, routes.legacyTenant],
        exact: true,
    });
    if (!match) {
        return undefined;
    }

    const params = new URLSearchParams(location.search);
    const legacyName = params.get('name');
    const useLegacyName = legacyName && !params.get('database');
    if (useLegacyName) {
        params.set('database', legacyName);
        params.delete('name');
    }

    const page = resolveDatabasePage(params, initialPage);
    const legacyPath = match.path === routes.legacyTenant;
    if (
        !legacyPath &&
        !useLegacyName &&
        !params.has(LEGACY_TENANT_PAGE) &&
        params.get(TENANT_PAGE) === page
    ) {
        return undefined;
    }

    params.delete(LEGACY_TENANT_PAGE);
    params.set(TENANT_PAGE, page);

    return {
        pathname: legacyPath
            ? location.pathname.replace(/\/tenant(\/?)$/i, '/database$1')
            : location.pathname,
        search: '?' + params.toString(),
        hash: location.hash,
    };
}

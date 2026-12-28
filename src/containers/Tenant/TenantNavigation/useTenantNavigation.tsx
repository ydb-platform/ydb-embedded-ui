import React from 'react';

import {CircleTree, Code, Database} from '@gravity-ui/icons';
import type {IconData} from '@gravity-ui/uikit';
import {useLocation} from 'react-router-dom';
import {StringParam, useQueryParam, useQueryParams} from 'use-query-params';

import {getTenantPath, parseQuery} from '../../../routes';
import {DEFAULT_USER_SETTINGS, SETTING_KEYS} from '../../../store/reducers/settings/constants';
import {TENANT_PAGE, TENANT_PAGES_IDS} from '../../../store/reducers/tenant/constants';
import {tenantPageSchema} from '../../../store/reducers/tenant/types';
import type {TenantPage} from '../../../store/reducers/tenant/types';
import {useSetting} from '../../../utils/hooks';
import {useDatabaseRuntimeState} from '../DatabaseAvailability/useDatabaseAvailability';
import {DatabaseRouteContext} from '../TenantContext';
import i18n from '../i18n';
import {getTenantPageChanges} from '../utils/diagnosticsNavigation';

const pagesList: TenantPage[] = ['database', 'diagnostics', 'query'];

const mapPageToIcon: Record<TenantPage, IconData> = {
    database: Database,
    diagnostics: CircleTree,
    query: Code,
};

const mapPageToTitle: Record<TenantPage, string> = {
    get database() {
        return i18n('title_database');
    },
    get diagnostics() {
        return i18n('title_diagnostics');
    },
    get query() {
        return i18n('title_sql-editor');
    },
};

interface TenantNavigationItem {
    id: string;
    title: string;
    icon: IconData;
    path: string;
    current: boolean;
    /** The section needs the database runtime, which has not responded yet */
    disabled: boolean;
    onForward: () => void;
}

export function useTenantNavigation(): TenantNavigationItem[] | undefined {
    const location = useLocation();
    const isDatabasePage = React.useContext(DatabaseRouteContext) === 'database';
    const {tenantPage, coldStart} = useTenantPage();
    const handleTenantPageChange = useTenantPageChange();

    if (!isDatabasePage) {
        return undefined;
    }

    const queryParams = parseQuery(location);
    return pagesList.map((pageId) => ({
        id: pageId,
        title: mapPageToTitle[pageId],
        icon: mapPageToIcon[pageId],
        path: getTenantPath(
            {...queryParams, ...getTenantPageChanges(pageId, queryParams.diagnosticsTab)},
            {withBasename: true},
        ),
        current: tenantPage === pageId,
        disabled: coldStart && tenantPage !== pageId,
        onForward: () => handleTenantPageChange(pageId),
    }));
}

export function useTenantPage() {
    const [databasePage] = useQueryParam(TENANT_PAGE, StringParam);
    const tenantPage =
        tenantPageSchema.safeParse(databasePage).data ??
        DEFAULT_USER_SETTINGS[SETTING_KEYS.TENANT_INITIAL_PAGE];

    // Without the runtime only the database section has something to show. The URL and the
    // saved page are left intact, so the requested section opens once the runtime responds.
    const {coldStart} = useDatabaseRuntimeState();
    return {
        tenantPage: coldStart ? TENANT_PAGES_IDS.database : tenantPage,
        coldStart,
    } as const;
}

export function useTenantPageChange() {
    const [, setQueryParams] = useQueryParams({
        [TENANT_PAGE]: StringParam,
        diagnosticsTab: StringParam,
    });
    const [, setInitialTenantPage] = useSetting<TenantPage>(SETTING_KEYS.TENANT_INITIAL_PAGE);

    return React.useCallback(
        (page: TenantPage) => {
            setQueryParams(({diagnosticsTab}) => getTenantPageChanges(page, diagnosticsTab));
            setInitialTenantPage(page);
        },
        [setQueryParams, setInitialTenantPage],
    );
}

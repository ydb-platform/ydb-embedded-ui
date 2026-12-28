import React from 'react';

import {useHistory} from 'react-router-dom';

import {getTenantLink} from '../../components/TenantNameWrapper/utils';
import {useClusterBaseInfo} from '../../store/reducers/cluster/cluster';
import {hasMetaError} from '../../store/reducers/tenant/availability';
import {getTenantDomainFilter} from '../../store/reducers/tenants/filters';
import {tenantsApi} from '../../store/reducers/tenants/tenants';
import type {PreparedTenant} from '../../store/reducers/tenants/types';
import {getRouteEnvironment} from '../../store/runtimeParams';
import type {AdditionalTenantsProps} from '../../types/additionalProps';
import {uiFactory} from '../../uiFactory/uiFactory';
import {useAutoRefreshInterval} from '../../utils/hooks';
import {isAccessError} from '../../utils/response';

import type {DatabaseRow} from './types';
import {isMyDatabase} from './useMyDatabasesFilters';

const EMPTY_TENANTS: PreparedTenant[] = [];

interface DatabaseSource {
    myDatabases?: boolean;
    clusterName?: string;
    environmentName?: string;
    isMetaDatabasesAvailable?: boolean;
    showDomainDatabase?: boolean;
    additionalTenantsProps?: AdditionalTenantsProps;
}

export function useDatabaseRows({
    myDatabases,
    clusterName,
    environmentName,
    isMetaDatabasesAvailable,
    showDomainDatabase,
    additionalTenantsProps,
}: DatabaseSource) {
    const [autoRefreshInterval] = useAutoRefreshInterval();
    const {
        currentData: cached,
        isFetching,
        error,
    } = tenantsApi.useGetTenantsInfoQuery(
        {
            clusterName,
            environmentName,
            isMetaDatabasesAvailable,
            includeTransitions: Boolean(window.api.meta),
        },
        {pollingInterval: autoRefreshInterval},
    );
    const {domain: domainRoot, settings, isResolved: isClusterInfoResolved} = useClusterBaseInfo();
    const useMetaProxySetting = settings?.use_meta_proxy;
    const useDatabaseIdSetting = settings?.use_database_id;

    const currentData = isAccessError(error) ? undefined : cached;
    const allTenants = currentData ?? EMPTY_TENANTS;
    const {rows, allRows} = React.useMemo(() => {
        const isVisible = myDatabases
            ? isMyDatabase
            : getTenantDomainFilter(allTenants, showDomainDatabase);
        const environment = getRouteEnvironment(environmentName);
        const visible: DatabaseRow[] = [];
        // Hidden tenants still claim IDs for search and Healthcheck, but have no list actions.
        const all = allTenants.map((tenant): DatabaseRow => {
            if (!isVisible(tenant)) {
                return tenant;
            }
            const link =
                tenant.isControlPlaneOnly || !isClusterInfoResolved
                    ? undefined
                    : getTenantLink({
                          tenant,
                          additionalTenantsProps,
                          externalLink: Boolean(environmentName),
                          environment,
                          useDatabaseId: uiFactory.useDatabaseId,
                          isMetaDatabasesAvailable,
                          settings: {
                              use_meta_proxy: useMetaProxySetting,
                              use_database_id: useDatabaseIdSetting,
                          },
                      });
            const row = {
                ...tenant,
                link,
                canOpenHealthcheck: Boolean(
                    link?.database &&
                        tenant.Type !== 'Serverless' &&
                        uiFactory.useMetaProxy &&
                        useMetaProxySetting !== false,
                ),
            };
            visible.push(row);
            return row;
        });
        return {rows: visible, allRows: all};
    }, [
        allTenants,
        myDatabases,
        showDomainDatabase,
        additionalTenantsProps,
        environmentName,
        isMetaDatabasesAvailable,
        useMetaProxySetting,
        useDatabaseIdSetting,
        isClusterInfoResolved,
    ]);

    const hasData = currentData !== undefined && currentData !== null;
    const metaErrors = currentData?.[0]?.metaErrors;
    const problems = React.useMemo(
        () => Object.values(metaErrors ?? {}).filter(hasMetaError),
        [metaErrors],
    );
    const history = useHistory();
    const openDatabase = React.useCallback(
        ({link}: DatabaseRow) => {
            if (!hasData || !isClusterInfoResolved || !link) {
                return;
            }
            if (link.isExternalLink) {
                window.open(link.href, '_blank', 'noopener,noreferrer');
                return;
            }

            history.push(link.href);
        },
        [history, hasData, isClusterInfoResolved],
    );

    return {
        allRows,
        domainRoot,
        list: {
            rows,
            hasData,
            isLoading: (isFetching && !hasData) || !isClusterInfoResolved,
            isFetching,
            error,
            problems,
            listIncomplete: hasMetaError(metaErrors?.viewer),
            openDatabase,
        },
    };
}

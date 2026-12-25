import React from 'react';

import {Flex} from '@gravity-ui/uikit';

import {ResponseError} from '../../../../components/Errors/ResponseError';
import {LoaderWrapper} from '../../../../components/LoaderWrapper/LoaderWrapper';
import {QueriesActivityBar} from '../../../../components/QueriesActivityBar/QueriesActivityBar';
import {TENANT_METRICS_TABS_IDS} from '../../../../store/reducers/tenant/constants';
import {tenantApi} from '../../../../store/reducers/tenant/tenant';
import type {TenantMetricsTab} from '../../../../store/reducers/tenant/types';
import {calculateTenantMetrics} from '../../../../store/reducers/tenants/utils';
import type {TenantStorageStats} from '../../../../store/reducers/tenants/utils';
import {backend, environment} from '../../../../store/runtimeParams';
import type {TMemoryStats} from '../../../../types/api/nodes';
import type {ETenantType, TTenant, TTenantResource} from '../../../../types/api/tenant';
import {uiFactory} from '../../../../uiFactory/uiFactory';
import {useCanRenderDatabaseExtension} from '../../../../uiFactory/useDatabaseAccessErrorCheck';
import {useAutoRefreshInterval, useTypedSelector} from '../../../../utils/hooks';
import {
    useClusterNameFromQuery,
    useDatabaseIdFromQuery,
} from '../../../../utils/hooks/useDatabaseFromQuery';
import {useDatabasesV2} from '../../../../utils/hooks/useDatabasesV2';
import diagnosticsKeyset from '../i18n';

import {MetricsTabs} from './MetricsTabs/MetricsTabs';
import {TenantCpu} from './TenantCpu/TenantCpu';
import {TenantMemory} from './TenantMemory/TenantMemory';
import {TenantNetwork} from './TenantNetwork/TenantNetwork';
import {TenantStorageMode} from './TenantStorage/TenantStorageMode';
import type {TenantStorageMetrics} from './TenantStorage/types';
import {getTenantOverviewMetrics} from './metricOverview';
import type {TenantOverviewMetrics} from './metricOverview';
import {b} from './utils';

import './TenantOverview.scss';

interface TenantOverviewProps {
    database: string;
    databaseFullPath: string;
}

function isTenantLoading(isFetching: boolean, tenant: TTenant | undefined, error: unknown) {
    return isFetching && tenant === undefined && !error;
}

function getActiveMetricsTab(isServerless: boolean, metricsTab: TenantMetricsTab) {
    if (
        isServerless &&
        metricsTab !== TENANT_METRICS_TABS_IDS.cpu &&
        metricsTab !== TENANT_METRICS_TABS_IDS.storage
    ) {
        return TENANT_METRICS_TABS_IDS.cpu;
    }

    return metricsTab;
}

function renderTenantError(error: unknown, defaultMessage: string) {
    return error ? <ResponseError error={error} defaultMessage={defaultMessage} /> : null;
}

function renderMetricsTabContent({
    activeMetricsTab,
    allocatedResources,
    blobStorageStats,
    database,
    databaseFullPath,
    databaseType,
    metrics,
    memoryLimit,
    memoryStats,
    memoryUsed,
    networkThroughput,
    storageMetrics,
    storageGroupsTotal,
    tabletStorageStats,
}: {
    activeMetricsTab: TenantMetricsTab;
    allocatedResources?: TTenantResource[];
    blobStorageStats?: TenantStorageStats[];
    database: string;
    databaseFullPath: string;
    databaseType?: ETenantType;
    metrics: TenantOverviewMetrics;
    memoryLimit?: string;
    memoryStats?: TMemoryStats;
    memoryUsed?: string;
    networkThroughput?: number;
    storageMetrics: TenantStorageMetrics;
    storageGroupsTotal?: string;
    tabletStorageStats?: TenantStorageStats[];
}) {
    switch (activeMetricsTab) {
        case TENANT_METRICS_TABS_IDS.cpu: {
            return (
                <TenantCpu
                    database={database}
                    databaseType={databaseType}
                    databaseFullPath={databaseFullPath}
                    metric={metrics.cpu}
                />
            );
        }
        case TENANT_METRICS_TABS_IDS.storage: {
            return (
                <TenantStorageMode
                    allocatedResources={allocatedResources}
                    database={database}
                    databaseFullPath={databaseFullPath}
                    metrics={storageMetrics}
                    blobStorageStats={blobStorageStats}
                    tabletStorageStats={tabletStorageStats}
                    databaseType={databaseType}
                    storageGroupsTotal={storageGroupsTotal}
                />
            );
        }
        case TENANT_METRICS_TABS_IDS.memory: {
            return (
                <TenantMemory
                    database={database}
                    memoryUsed={memoryUsed}
                    memoryLimit={memoryLimit}
                    memoryStats={memoryStats}
                    metric={metrics.memory}
                />
            );
        }
        case TENANT_METRICS_TABS_IDS.network: {
            return (
                <TenantNetwork
                    database={database}
                    metric={metrics.network}
                    networkThroughput={networkThroughput}
                />
            );
        }
        default: {
            return null;
        }
    }
}

export function TenantOverview({database, databaseFullPath}: TenantOverviewProps) {
    const {metricsTab} = useTypedSelector((state) => state.tenant);
    const [autoRefreshInterval] = useAutoRefreshInterval();
    const clusterName = useClusterNameFromQuery();

    const isMetaDatabasesAvailable = useDatabasesV2();
    const databaseId = useDatabaseIdFromQuery(database);

    const {
        currentData: tenant,
        isFetching,
        error,
    } = tenantApi.useGetTenantInfoQuery(
        {database, databaseId, clusterName, isMetaDatabasesAvailable, environment, backend},
        {pollingInterval: autoRefreshInterval},
    );

    const hasExtensionAccess = useCanRenderDatabaseExtension(database, error, Boolean(tenant));
    const tenantLoading = isTenantLoading(isFetching, tenant, error);
    const {Type, CoresTotal} = tenant || {};
    const isServerless = Type === 'Serverless';
    const activeMetricsTab = getActiveMetricsTab(isServerless, metricsTab);

    const {
        blobStorage,
        tabletStorage,
        blobStorageLimit,
        tabletStorageLimit,

        poolsStats,
        memoryStats,
        storageMetricStats,
        blobStorageStats,
        tabletStorageStats,
        networkUtilization,
        networkThroughput,
    } = tenant ? calculateTenantMetrics(tenant) : calculateTenantMetrics();

    const storageMetrics = {
        blobStorageUsed: blobStorage,
        blobStorageLimit,
        tabletStorageUsed: tabletStorage,
        tabletStorageLimit,
    };

    const metricOverview = React.useMemo(() => {
        return getTenantOverviewMetrics({
            blobStorageStats,
            coresTotal: CoresTotal,
            isServerless,
            memoryStats,
            networkUtilization,
            poolsStats,
            storageMetricStats,
            tabletStorageStats,
        });
    }, [
        blobStorageStats,
        CoresTotal,
        isServerless,
        memoryStats,
        networkUtilization,
        poolsStats,
        storageMetricStats,
        tabletStorageStats,
    ]);

    return (
        <LoaderWrapper loading={tenantLoading}>
            {renderTenantError(
                error,
                diagnosticsKeyset('alert_database-information-not-available'),
            )}
            {tenant ? (
                <div className={b()}>
                    <div className={b('info')}>
                        <Flex direction="column" gap={4}>
                            {hasExtensionAccess &&
                                uiFactory.renderDatabaseOverviewExtension?.({database})}
                            <QueriesActivityBar database={database} />
                            <MetricsTabs
                                metrics={metricOverview}
                                isServerless={isServerless}
                                activeTab={activeMetricsTab}
                            />
                        </Flex>
                    </div>
                    <div className={b('tab-content')}>
                        {renderMetricsTabContent({
                            activeMetricsTab,
                            allocatedResources: tenant?.Resources?.Allocated,
                            blobStorageStats,
                            database,
                            databaseFullPath,
                            databaseType: Type,
                            metrics: metricOverview,
                            memoryLimit: tenant?.MemoryLimit,
                            memoryStats: tenant?.MemoryStats,
                            memoryUsed: tenant?.MemoryUsed,
                            networkThroughput,
                            storageMetrics,
                            storageGroupsTotal: tenant?.StorageGroups,
                            tabletStorageStats,
                        })}
                    </div>
                </div>
            ) : null}
        </LoaderWrapper>
    );
}

import React from 'react';

import {shallowEqual} from 'react-redux';

import {
    useConfigAvailable,
    useNewStorageViewEnabled,
    useStorageStatsAvailable,
    useTopicDataAvailable,
} from '../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../store/reducers/cluster/cluster';
import {isRuntimeTenant} from '../../../store/reducers/tenant/availability';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../store/reducers/tenant/constants';
import {useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {TenantDiagnosticsTab} from '../../../store/reducers/tenant/types';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useTypedSelector} from '../../../utils/hooks/useTypedSelector';
import {useIsViewerUser, useUserPermissions} from '../../../utils/hooks/useWhoami';
import {
    canShowTenantBackupsTab,
    canShowTenantMonitoringTab,
} from '../../../utils/monitoringVisibility';
import {useControlPlaneOperationsAvailable} from '../../Operations/useOperationsSource';
import {useDatabaseRuntimeState} from '../DatabaseAvailability/useDatabaseAvailability';
import {isDatabaseEntityType} from '../utils/schema';

import {getPagesByType} from './DiagnosticsPages';
import type {DatabasePagesDisplay, Page} from './DiagnosticsPages';

const CONTROL_PLANE_TABS = new Set<TenantDiagnosticsTab>([
    TENANT_DIAGNOSTICS_TABS_IDS.database,
    TENANT_DIAGNOSTICS_TABS_IDS.monitoring,
    TENANT_DIAGNOSTICS_TABS_IDS.operations,
    TENANT_DIAGNOSTICS_TABS_IDS.backups,
    TENANT_DIAGNOSTICS_TABS_IDS.replications,
]);

export interface UseDiagnosticsPagesParams {
    path: string;
    database: string;
    databaseFullPath: string;
    type?: EPathType;
    subType?: EPathSubType;
    databasePagesDisplay?: DatabasePagesDisplay;
    accessTitle?: string;
    accessBadge?: Page['badge'];
}

export function useDiagnosticsPages({
    path,
    database,
    databaseFullPath,
    type,
    subType,
    databasePagesDisplay,
    accessTitle,
    accessBadge,
}: UseDiagnosticsPagesParams): Page[] {
    const isDatabase = isDatabaseEntityType(type) || path === databaseFullPath;
    const {controlPlane, databaseType, databaseData, metaErrors, isError} = useTenantBaseInfo(
        isDatabase ? database : '',
    );
    const replications = isDatabase ? uiFactory.replications : undefined;
    const replicationsTab = useTypedSelector(
        (state) =>
            replications?.getTabConfig(
                state,
                database,
                // A control plane only record has no prepared runtime data
                !isError && isRuntimeTenant(databaseData) ? databaseData : undefined,
            ),
        shallowEqual,
    );
    const controlPlaneError = metaErrors?.control_plane;
    const {monitoring: clusterMonitoring} = useClusterBaseInfo();

    const hasConfigs = useConfigAvailable();
    const newStorageViewEnabled = useNewStorageViewEnabled();
    const storageStatsAvailable = useStorageStatsAvailable();
    const hasStorageUsage = newStorageViewEnabled && storageStatsAvailable;
    const hasTopicData = useTopicDataAvailable();
    const isViewerUser = useIsViewerUser();
    const userPermissions = useUserPermissions();

    const {coldStart} = useDatabaseRuntimeState();
    const hasControlPlaneOperations = useControlPlaneOperationsAvailable(database);

    return React.useMemo(() => {
        const pages = getPagesByType(type, subType, {
            hasTopicData,
            isDatabase,
            hasStorageUsage,
            hasBackups: canShowTenantBackupsTab(controlPlane, controlPlaneError),
            hasReplications: Boolean(replicationsTab),
            hasConfigs: isViewerUser && hasConfigs,
            hasAccess: uiFactory.hasAccess({userPermissions}),
            hasMonitoring: canShowTenantMonitoringTab(controlPlane, clusterMonitoring),
            databaseType,
            databasePagesDisplay,
            accessTitle,
            tabBadges: {access: accessBadge, replications: replicationsTab?.badge},
        });
        if (!coldStart) {
            return pages;
        }
        // The runtime has not responded yet: keep only the tabs served by the control plane
        return pages.filter(
            (page) =>
                CONTROL_PLANE_TABS.has(page.id) &&
                (page.id !== TENANT_DIAGNOSTICS_TABS_IDS.operations || hasControlPlaneOperations),
        );
    }, [
        coldStart,
        hasControlPlaneOperations,
        type,
        subType,
        hasTopicData,
        isDatabase,
        hasStorageUsage,
        controlPlane,
        controlPlaneError,
        isViewerUser,
        hasConfigs,
        clusterMonitoring,
        databaseType,
        databasePagesDisplay,
        accessTitle,
        accessBadge,
        replicationsTab,
        userPermissions,
    ]);
}

import React from 'react';

import {
    useConfigAvailable,
    useGetMetaFeatureVersion,
    useNewStorageViewEnabled,
    useStorageStatsAvailable,
    useTopicDataAvailable,
} from '../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../store/reducers/cluster/cluster';
import {useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useIsViewerUser, useUserPermissions} from '../../../utils/hooks/useWhoami';
import {canShowTenantMonitoringTab} from '../../../utils/monitoringVisibility';
import {isDatabaseEntityType} from '../utils/schema';

import {getPagesByType} from './DiagnosticsPages';
import type {DatabasePagesDisplay, Page} from './DiagnosticsPages';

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

    const {controlPlane, matchedControlPlaneId, databaseType, metaErrors} = useTenantBaseInfo(
        isDatabase ? database : '',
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
    const guardedDeleteAvailable =
        useGetMetaFeatureVersion('/meta/stop_and_delete_database_replication') >= 1;
    const {replicationsTab} = uiFactory;
    const hasReplications = Boolean(
        isDatabase && matchedControlPlaneId && replicationsTab && guardedDeleteAvailable,
    );
    const showNewReplicationsBadge = replicationsTab?.showNewBadge;

    return React.useMemo(() => {
        return getPagesByType(type, subType, {
            hasTopicData,
            isDatabase,
            hasStorageUsage,
            hasBackups:
                typeof uiFactory.renderBackups === 'function' &&
                Boolean(controlPlane || controlPlaneError),
            hasReplications,
            showNewReplicationsBadge,
            hasConfigs: isViewerUser && hasConfigs,
            hasAccess: uiFactory.hasAccess({userPermissions}),
            hasMonitoring: canShowTenantMonitoringTab(controlPlane, clusterMonitoring),
            databaseType,
            databasePagesDisplay,
            accessTitle,
            accessBadge,
        });
    }, [
        type,
        subType,
        hasTopicData,
        isDatabase,
        hasStorageUsage,
        controlPlane,
        controlPlaneError,
        hasReplications,
        showNewReplicationsBadge,
        isViewerUser,
        hasConfigs,
        clusterMonitoring,
        databaseType,
        databasePagesDisplay,
        accessTitle,
        accessBadge,
        userPermissions,
    ]);
}

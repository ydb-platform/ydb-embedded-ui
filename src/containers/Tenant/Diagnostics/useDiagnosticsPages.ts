import React from 'react';

import {
    useConfigAvailable,
    useNewStorageViewEnabled,
    useStorageStatsAvailable,
    useTopicDataAvailable,
} from '../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../store/reducers/cluster/cluster';
import {useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useTypedSelector} from '../../../utils/hooks/useTypedSelector';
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
    const {controlPlane, databaseType, databaseData, metaErrors, isError} = useTenantBaseInfo(
        isDatabase ? database : '',
    );
    const hasReplicationsRenderer =
        isDatabase && typeof uiFactory.renderReplications === 'function';
    const replicationsTab = useTypedSelector((state) =>
        hasReplicationsRenderer
            ? uiFactory.selectReplicationsTab?.(state, database, isError ? undefined : databaseData)
            : undefined,
    );
    const hasReplications =
        hasReplicationsRenderer && (!uiFactory.selectReplicationsTab || Boolean(replicationsTab));
    const controlPlaneError = metaErrors?.control_plane;
    const {monitoring: clusterMonitoring} = useClusterBaseInfo();

    const hasConfigs = useConfigAvailable();
    const newStorageViewEnabled = useNewStorageViewEnabled();
    const storageStatsAvailable = useStorageStatsAvailable();
    const hasStorageUsage = newStorageViewEnabled && storageStatsAvailable;
    const hasTopicData = useTopicDataAvailable();
    const isViewerUser = useIsViewerUser();
    const userPermissions = useUserPermissions();

    return React.useMemo(() => {
        return getPagesByType(type, subType, {
            hasTopicData,
            isDatabase,
            hasStorageUsage,
            hasBackups:
                typeof uiFactory.renderBackups === 'function' &&
                Boolean(controlPlane || controlPlaneError),
            hasReplications,
            replicationsBadge: replicationsTab?.badge,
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
        isViewerUser,
        hasConfigs,
        clusterMonitoring,
        databaseType,
        databasePagesDisplay,
        accessTitle,
        accessBadge,
        hasReplications,
        replicationsTab?.badge,
        userPermissions,
    ]);
}

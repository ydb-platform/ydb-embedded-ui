import React from 'react';

import {shallowEqual} from 'react-redux';

import {
    useConfigAvailable,
    useNewStorageViewEnabled,
    useStorageStatsAvailable,
    useTopicDataAvailable,
} from '../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../store/reducers/cluster/cluster';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../store/reducers/tenant/constants';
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
    const replications = isDatabase ? uiFactory.replications : undefined;
    const replicationsTab = useTypedSelector(
        (state) => replications?.getTabConfig(state, database, isError ? undefined : databaseData),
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

    return React.useMemo(() => {
        const pages = getPagesByType(type, subType, {
            hasTopicData,
            isDatabase,
            hasStorageUsage,
            hasBackups:
                typeof uiFactory.renderBackups === 'function' &&
                Boolean(controlPlane || controlPlaneError),
            hasReplications: Boolean(replicationsTab),
            hasConfigs: isViewerUser && hasConfigs,
            hasAccess: uiFactory.hasAccess({userPermissions}),
            hasMonitoring: canShowTenantMonitoringTab(controlPlane, clusterMonitoring),
            databaseType,
            databasePagesDisplay,
            accessTitle,
            accessBadge,
        });
        const badge = replicationsTab?.badge;
        if (!badge) {
            return pages;
        }
        return pages.map((page) =>
            page.id === TENANT_DIAGNOSTICS_TABS_IDS.replications ? {...page, badge} : page,
        );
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
        replicationsTab,
        userPermissions,
    ]);
}

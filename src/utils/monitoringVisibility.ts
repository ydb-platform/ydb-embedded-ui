import type {MetaBaseClusterInfo} from '../types/api/meta';
import type {ControlPlane} from '../types/api/tenant';
import {uiFactory} from '../uiFactory/uiFactory';

/**
 * Centralized check for whether Monitoring should be shown for a database.
 * Rule:
 * - If ControlPlane exists, require a non-empty id.
 * - If ControlPlane does not exist, fallback to cluster monitoring meta presence.
 */
export function canShowTenantMonitoring(
    controlPlane?: ControlPlane,
    clusterMonitoring?: MetaBaseClusterInfo['solomon'],
): boolean {
    return Boolean(clusterMonitoring) || Boolean(controlPlane?.id);
}

/**
 * Unified visibility check for the Monitoring tab/button.
 * Combines UI factory capability and tenant/cluster monitoring availability.
 */
export function canShowTenantMonitoringTab(
    controlPlane?: ControlPlane,
    clusterMonitoring?: MetaBaseClusterInfo['solomon'],
): boolean {
    return (
        Boolean(uiFactory.renderMonitoring?.database) &&
        canShowTenantMonitoring(controlPlane, clusterMonitoring)
    );
}

/**
 * Visibility check for the Backups tab: backups are managed by the control plane.
 * The tab stays visible when the control plane fails, so the extension can show the error.
 */
export function canShowTenantBackupsTab(
    controlPlane?: ControlPlane,
    controlPlaneError?: string,
): boolean {
    return (
        typeof uiFactory.renderBackups === 'function' && Boolean(controlPlane || controlPlaneError)
    );
}

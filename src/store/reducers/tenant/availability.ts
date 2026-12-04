import type {TTenant} from '../../../types/api/tenant';
import type {TUserToken} from '../../../types/api/whoami';
import {isAccessError} from '../../../utils/response';
import type {PreparedTenant} from '../tenants/types';

/** Runtime (Viewer) data is available, the tenant is prepared with runtime metrics. */
export type RuntimeTenant = PreparedTenant & {availability: 'runtime'};
/** Only control plane data is available: runtime fields are absent rather than zeroed. */
export type ControlPlaneTenant = TTenant & {
    availability: 'control-plane';
    metaErrors?: PreparedTenant['metaErrors'];
};
export type TenantInfoData = RuntimeTenant | ControlPlaneTenant;

/** Older meta versions may return `null` or an empty string for a source without errors. */
export function hasMetaError(error: unknown): error is string {
    return typeof error === 'string' && error.trim() !== '';
}

export function isRuntimeTenant(tenant?: TenantInfoData): tenant is RuntimeTenant {
    return tenant?.availability === 'runtime';
}

/** Canonical database path. A response without runtime data may have it in the labels only. */
export function getDatabasePath(tenant?: TTenant) {
    return tenant?.Name || tenant?.ControlPlane?.labels?.database_path || undefined;
}

/**
 * Database name to show. Without a path the control plane display name is used,
 * which is a title and never a path or an identity.
 */
export function getTenantName(tenant?: TTenant) {
    return getDatabasePath(tenant) || tenant?.ControlPlane?.name || undefined;
}

/**
 * Whether the record describes the requested database. The path can be compared with the
 * runtime name or the control plane path, the id with the runtime or the control plane id.
 * The control plane display name is never an identity.
 */
export function matchesDatabase(tenant: TTenant, database: string, databaseId?: string) {
    const controlPlane = tenant.ControlPlane;
    const ids = [tenant.Id, controlPlane?.id];
    const paths = [tenant.Name, controlPlane?.labels?.database_path];
    return Boolean(
        (databaseId && ids.includes(databaseId)) ||
            (database && (ids.includes(database) || paths.includes(database))),
    );
}

export function hasUsableControlPlane(tenant?: TTenant) {
    return Boolean(tenant?.ControlPlane?.id?.trim());
}

export type DatabaseAvailability =
    /** The composite meta API is not used for this database, the regular data flow applies. */
    | {status: 'legacy'}
    | {status: 'loading'}
    /** `source` is the denied request: the regular page reports only its own whoami errors. */
    | {status: 'access-error'; error: unknown; source: 'whoami' | 'capabilities' | 'tenant'}
    /**
     * The regular database page. `tenant` is absent when the tenant request failed.
     * `pageOpen` - the page is shown to the user: runtime data or the whoami of the database
     * was received, so a later outage must not replace what the user works with.
     */
    | {status: 'runtime'; tenant?: RuntimeTenant; pageOpen: boolean}
    | {status: 'control-plane'; tenant: TTenant}
    /** Runtime is unavailable and control plane data cannot be shown either. */
    | {status: 'unavailable'; error: unknown};

export function isTenantRequestReady({
    whoamiData,
    whoamiError,
    clusterInfoResolved,
}: {
    whoamiData?: TUserToken;
    whoamiError?: unknown;
    clusterInfoResolved: boolean;
}) {
    if (isAccessError(whoamiError)) {
        return false;
    }
    if (!whoamiData && !whoamiError) {
        return false;
    }
    // Only Viewer users can load the protected cluster settings that select the tenant API.
    // An operational whoami failure or a non-Viewer role keeps the default API policy.
    return whoamiData?.IsViewerAllowed !== true || clusterInfoResolved;
}

interface DatabaseAvailabilityParams {
    database: string;
    /** Control plane id of the database when the link provides it */
    databaseId?: string;
    /** Whether the composite (runtime + control plane) tenant API is used */
    composite: boolean;
    whoamiData?: TUserToken;
    whoamiError?: unknown;
    capabilitiesError?: unknown;
    clusterInfoResolved: boolean;
    tenantData?: TenantInfoData;
    tenantError?: unknown;
}

export function getDatabaseAvailability({
    database,
    databaseId,
    composite,
    whoamiData,
    whoamiError,
    capabilitiesError,
    clusterInfoResolved,
    tenantData,
    tenantError,
}: DatabaseAvailabilityParams): DatabaseAvailability {
    // An authorization failure from any source wins over data retained from earlier requests.
    const requests = [
        {source: 'whoami', error: whoamiError},
        {source: 'capabilities', error: capabilitiesError},
        {source: 'tenant', error: tenantError},
    ] as const;
    const denied = requests.find(({error}) => isAccessError(error));
    if (denied) {
        return {status: 'access-error', ...denied};
    }
    if (!isTenantRequestReady({whoamiData, whoamiError, clusterInfoResolved})) {
        return {status: 'loading'};
    }
    if (!composite) {
        return {status: 'legacy'};
    }

    // The composite API answered without a record of this database and without the runtime.
    const viewerError = getReportedViewerError(tenantError);
    if (viewerError) {
        return {status: 'unavailable', error: {status: 503, data: viewerError}};
    }
    if (!tenantData) {
        // A cold composite failure keeps the regular page and its own error handling.
        // The page opens only with a whoami response, otherwise it shows the whoami error.
        return tenantError ? {status: 'runtime', pageOpen: !whoamiError} : {status: 'loading'};
    }
    if (tenantError) {
        // Retained data from a failed request never authorizes control plane mode.
        if (!isRuntimeTenant(tenantData)) {
            return {status: 'unavailable', error: tenantError};
        }
        return whoamiError
            ? {status: 'unavailable', error: whoamiError}
            : {status: 'runtime', tenant: tenantData, pageOpen: true};
    }

    const controlPlaneUsable =
        matchesDatabase(tenantData, database, databaseId) && hasUsableControlPlane(tenantData);

    if (!isRuntimeTenant(tenantData)) {
        return controlPlaneUsable
            ? {status: 'control-plane', tenant: tenantData}
            : {status: 'unavailable', error: {status: 503, data: tenantData.metaErrors?.viewer}};
    }
    // The composite request reached the runtime, but the runtime cannot serve this user.
    if (whoamiError) {
        return controlPlaneUsable
            ? {status: 'control-plane', tenant: tenantData}
            : {status: 'unavailable', error: whoamiError};
    }
    return {status: 'runtime', tenant: tenantData, pageOpen: true};
}

/** The runtime error of a composite response that has no record of the requested database. */
function getReportedViewerError(tenantError: unknown) {
    const viewerError = (tenantError as {metaErrors?: {viewer?: unknown}} | undefined)?.metaErrors
        ?.viewer;
    return hasMetaError(viewerError) ? viewerError : undefined;
}

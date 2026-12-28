import escapeRegExp from 'lodash/escapeRegExp';

import {EFlag} from '../../../types/api/enums';
import {getKeyboardLayoutVariants} from '../../../utils/keyboardLayout';

import type {PreparedTenant} from './types';

export function filterTenantsByProblems(tenants: PreparedTenant[], withProblems: boolean) {
    if (withProblems) {
        return tenants.filter((tenant) => {
            return tenant.Overall && tenant.Overall !== EFlag.Green;
        });
    }
    return tenants;
}
/**
 * `UserAttributes.database_id` is inherited by serverless databases from their shared database,
 * so it identifies a database only when a single database claims it.
 */
function getOwnedDatabaseIds(tenants: PreparedTenant[]) {
    const claims = new Map<string, number>();

    for (const tenant of tenants) {
        const databaseId = tenant.UserAttributes?.database_id;
        if (databaseId) {
            claims.set(databaseId, (claims.get(databaseId) ?? 0) + 1);
        }
    }

    return (tenant: PreparedTenant) => {
        const databaseId = tenant.UserAttributes?.database_id;
        const isOwned =
            databaseId && databaseId !== tenant.ResourceId && claims.get(databaseId) === 1;

        return isOwned ? databaseId : undefined;
    };
}

/**
 * `allTenants` are all databases of the response. Ownership of `database_id` is determined by them,
 * so that it does not depend on the filters already applied to `tenants`.
 */
export function filterTenantsBySearch<T extends PreparedTenant>(
    tenants: T[],
    search: string,
    allTenants: PreparedTenant[] = tenants,
) {
    const preparedSearch = search.trim();
    if (!preparedSearch) {
        return tenants;
    }

    const variants = getKeyboardLayoutVariants(preparedSearch);
    const re = new RegExp(variants.map(escapeRegExp).join('|'), 'i');
    const getOwnedDatabaseId = getOwnedDatabaseIds(allTenants);

    // Short-circuit on a match without allocating an array of IDs for every row.
    const matches = (value?: string) => Boolean(value && re.test(value));
    return tenants.filter(
        (item) =>
            matches(item.Name) ||
            matches(item.controlPlaneName) ||
            matches(item.Id) ||
            item.KnownIds?.some(matches) ||
            matches(item.ControlPlane?.id) ||
            matches(getOwnedDatabaseId(item)),
    );
}
export function getTenantDomainFilter(tenants: PreparedTenant[], showDomainDatabase?: boolean) {
    if (!showDomainDatabase) {
        let viewerCount = 0;
        for (const tenant of tenants) {
            if (!tenant.isControlPlaneOnly && ++viewerCount > 1) {
                return (item: PreparedTenant) => item.isControlPlaneOnly || item.Type !== 'Domain';
            }
        }
    }
    return () => true;
}

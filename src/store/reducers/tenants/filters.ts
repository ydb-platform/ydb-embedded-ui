import escapeRegExp from 'lodash/escapeRegExp';

import {EFlag} from '../../../types/api/enums';

import type {PreparedTenant} from './types';

export function filterTenantsByProblems(tenants: PreparedTenant[], withProblems: boolean) {
    if (withProblems) {
        return tenants.filter((tenant) => {
            return tenant.Overall && tenant.Overall !== EFlag.Green;
        });
    }
    return tenants;
}
export function filterTenantsBySearch(tenants: PreparedTenant[], search: string) {
    const preparedSearch = search.trim();
    const re = new RegExp(escapeRegExp(preparedSearch), 'i');

    return tenants.filter((item) => {
        const searchableValues = [
            item.Name,
            item.controlPlaneName,
            item.Id,
            item.ControlPlane?.id,
            item.UserAttributes?.database_id,
        ];

        return searchableValues.some((value) => value && re.test(value));
    });
}
export function filterTenantsByDomain(tenants: PreparedTenant[], showDomainDatabase?: boolean) {
    if (!showDomainDatabase && tenants.length > 1) {
        return tenants.filter((item) => item.Type !== 'Domain');
    }
    return tenants;
}

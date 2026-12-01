import {createSlice} from '@reduxjs/toolkit';
import type {PayloadAction} from '@reduxjs/toolkit';

import type {TTenant, TTenantInfo} from '../../../types/api/tenant';
import {useClusterNameFromQuery} from '../../../utils/hooks/useDatabaseFromQuery';
import {useDatabasesV2} from '../../../utils/hooks/useDatabasesV2';
import {backend, environment} from '../../runtimeParams';
import {api} from '../api';
import {getDatabaseDataTag} from '../entityDataTags';
import {prepareTenants} from '../tenants/utils';

import {TENANT_DIAGNOSTICS_TABS_IDS, TENANT_METRICS_TABS_IDS} from './constants';
import type {
    TenantDiagnosticsTab,
    TenantMetricsTab,
    TenantQueryTab,
    TenantState,
    TenantSummaryTab,
} from './types';

export const initialState: TenantState = {
    metricsTab: TENANT_METRICS_TABS_IDS.cpu,
    diagnosticsTab: TENANT_DIAGNOSTICS_TABS_IDS.overview,
};

const slice = createSlice({
    name: 'tenant',
    initialState,
    reducers: {
        setQueryTab: (state, action: PayloadAction<TenantQueryTab>) => {
            state.queryTab = action.payload;
        },
        setDiagnosticsTab: (state, action: PayloadAction<TenantDiagnosticsTab>) => {
            state.diagnosticsTab = action.payload;
        },
        setSummaryTab: (state, action: PayloadAction<TenantSummaryTab>) => {
            state.summaryTab = action.payload;
        },
        setMetricsTab: (state, action: PayloadAction<TenantMetricsTab>) => {
            // Ensure we always have a valid metrics tab - fallback to CPU if empty/invalid
            const validTabs = Object.values(TENANT_METRICS_TABS_IDS) as TenantMetricsTab[];
            const isValidTab = action.payload && validTabs.includes(action.payload);
            state.metricsTab = isValidTab ? action.payload : TENANT_METRICS_TABS_IDS.cpu;
        },
    },
});

export default slice.reducer;
export const {setQueryTab, setDiagnosticsTab, setSummaryTab, setMetricsTab} = slice.actions;

function matchesDatabase(tenant: TTenant, database: string) {
    return (
        tenant.Name === database || tenant.Id === database || tenant.ControlPlane?.id === database
    );
}

export const tenantApi = api.injectEndpoints({
    endpoints: (builder) => ({
        getTenantInfo: builder.query({
            queryFn: async (
                {
                    database,
                    clusterName,
                    isMetaDatabasesAvailable,
                }: {
                    database: string;
                    clusterName?: string;
                    isMetaDatabasesAvailable: boolean;
                    environment?: string;
                    backend?: string;
                },
                {signal},
            ) => {
                try {
                    let tenantData: TTenantInfo;
                    if (window.api.meta && clusterName && isMetaDatabasesAvailable) {
                        tenantData = await window.api.meta.getTenantsV2(
                            {database, clusterName},
                            {signal},
                        );
                    } else if (window.api.meta && clusterName) {
                        tenantData = await window.api.meta.getTenants(
                            {database, clusterName},
                            {signal},
                        );
                    } else {
                        tenantData = await window.api.viewer.getTenantInfo({database}, {signal});
                    }
                    const databases = prepareTenants(
                        tenantData.TenantInfo || [],
                        tenantData.errors,
                    );
                    // previous meta versions do not support filtering databases by name
                    const data =
                        databases.find((tenant) => matchesDatabase(tenant, database)) ??
                        databases[0];
                    if (!data) {
                        return {
                            error: {
                                code: 'EMPTY_TENANT_INFO',
                                ...(tenantData.errors !== undefined
                                    ? {metaErrors: tenantData.errors}
                                    : {}),
                            },
                        };
                    }
                    return {data};
                } catch (error) {
                    return {error};
                }
            },
            providesTags: (result, _error, {clusterName, database}) => {
                const databaseAliases = new Set([database]);
                if (result?.Id) {
                    databaseAliases.add(result.Id);
                }
                if (result?.Name) {
                    databaseAliases.add(result.Name);
                }

                return [
                    'All' as const,
                    ...Array.from(databaseAliases, (databaseAlias) =>
                        getDatabaseDataTag({clusterName, database: databaseAlias}),
                    ),
                ];
            },
            serializeQueryArgs: ({queryArgs}) => {
                return {
                    clusterName: queryArgs.clusterName,
                    database: queryArgs.database,
                    environment: queryArgs.environment,
                    backend: queryArgs.backend,
                };
            },
        }),
    }),
    overrideExisting: 'throw',
});

export function useTenantBaseInfo(
    database: string,
    clusterNameOverride?: string,
    {skip = false}: {skip?: boolean} = {},
) {
    const clusterNameFromQuery = useClusterNameFromQuery();
    const clusterName = clusterNameOverride ?? clusterNameFromQuery;
    const isMetaDatabasesAvailable = useDatabasesV2();

    const {
        currentData,
        isLoading: isInitialLoading,
        isFetching,
        isError,
        error,
    } = tenantApi.useGetTenantInfoQuery(
        {database, clusterName, isMetaDatabasesAvailable, environment, backend},
        {skip: skip || !database},
    );

    const {ControlPlane, Name, Id, Type} = currentData || {};

    return {
        databaseData: currentData,
        clusterName,
        controlPlane: ControlPlane,
        matchedControlPlaneId:
            currentData && matchesDatabase(currentData, database) ? ControlPlane?.id : undefined,
        metaErrors: currentData?.metaErrors,
        name: Name,
        id: Id,
        databaseType: Type,
        isInitialLoading: isInitialLoading && !error,
        isLoading: isFetching && !currentData && !error,
        isError,
        error,
    };
}

import {
    healthcheckApi,
    selectClusterLeavesIssues,
    selectLeavesIssues,
} from '../../../store/reducers/healthcheckInfo/healthcheckInfo';
import type {IssuesTree} from '../../../store/reducers/healthcheckInfo/types';
import {useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {IssueLog} from '../../../types/api/healthcheck';
import {SelfCheckResult} from '../../../types/api/healthcheck';
import type {ETenantType} from '../../../types/api/tenant';
import {useTypedSelector} from '../../../utils/hooks';

interface HealthcheckParams {
    leavesIssues: IssuesTree[];
    issues: IssueLog[];
    loading: boolean;
    successful: boolean;
    error?: unknown;
    refetch: () => void;
    selfCheckResult: SelfCheckResult;
    fulfilledTimeStamp?: number;
}

export const useHealthcheck = (
    database: string,
    {
        autorefresh,
        clusterName,
        databaseType,
        databaseId,
        environmentName,
    }: {
        autorefresh?: number;
        clusterName?: string;
        databaseType?: ETenantType;
        databaseId?: string;
        environmentName?: string;
    } = {},
): HealthcheckParams => {
    const {databaseType: databaseTypeFromLookup} = useTenantBaseInfo(database, clusterName, {
        skip: databaseType !== undefined,
    });
    const resolvedDatabaseType = databaseType ?? databaseTypeFromLookup;
    const {
        currentData: data,
        isFetching,
        error,
        refetch,
        fulfilledTimeStamp,
    } = healthcheckApi.useGetHealthcheckInfoQuery(
        {database, clusterName, environmentName, databaseId},
        {
            pollingInterval: autorefresh,
            skip: resolvedDatabaseType === 'Serverless',
        },
    );

    const selfCheckResult = data?.self_check_result || SelfCheckResult.UNSPECIFIED;
    const leavesIssues = useTypedSelector((state) =>
        selectLeavesIssues(state, database, clusterName, environmentName, databaseId),
    );

    return {
        loading: data === undefined && isFetching,
        successful: data !== undefined && error === undefined,
        error,
        refetch,
        selfCheckResult,
        fulfilledTimeStamp,
        leavesIssues,
        issues: data?.issue_log ?? [],
    };
};

export const useClusterHealthcheck = (
    clusterName: string,
    {autorefresh}: {autorefresh?: number} = {},
): HealthcheckParams => {
    const {
        currentData: data,
        isFetching,
        error,
        refetch,
        fulfilledTimeStamp,
    } = healthcheckApi.useGetClusterHealthcheckInfoQuery(
        {clusterName},
        {
            pollingInterval: autorefresh,
        },
    );

    const selfCheckResult = data?.self_check_result || SelfCheckResult.UNSPECIFIED;
    const leavesIssues = useTypedSelector((state) => selectClusterLeavesIssues(state, clusterName));

    return {
        loading: data === undefined && isFetching,
        successful: data !== undefined && error === undefined,
        error,
        refetch,
        selfCheckResult,
        fulfilledTimeStamp,
        leavesIssues,
        issues: data?.issue_log ?? [],
    };
};

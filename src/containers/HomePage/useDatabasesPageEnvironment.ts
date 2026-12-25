import React from 'react';

import {StringParam, useQueryParams} from 'use-query-params';

import {useMetaEnvironmentsAvailable} from '../../store/reducers/capabilities/hooks';
import {SETTING_KEYS} from '../../store/reducers/settings/constants';
import {uiFactory} from '../../uiFactory/uiFactory';
import {useSetting} from '../../utils/hooks';
import {ENVIRONMENT_FILTERS_PARAMS} from '../Tenants/environmentFilters';

const queryParamsConfig = {env: StringParam, ...ENVIRONMENT_FILTERS_PARAMS};

export function useDatabasesPageEnvironment(
    environments: string[] | undefined,
    {syncToUrl}: {syncToUrl: boolean},
) {
    const [{env: envParamFromQuery}, setQueryParams] = useQueryParams(queryParamsConfig);

    const [savedEnvironment, saveEnvironment] = useSetting<string | undefined>(
        SETTING_KEYS.DATABASES_PAGE_ENVIRONMENT,
    );

    const metaEnvironmentsAvailable = useMetaEnvironmentsAvailable();

    const databasesPageEnvironment = React.useMemo<string | undefined>(() => {
        if (!metaEnvironmentsAvailable || !environments) {
            return undefined;
        }

        // Do not use environment with external domain
        // if it comes from query or settings
        if (isSameDomainValidEnv(envParamFromQuery, environments)) {
            return envParamFromQuery;
        }
        if (isSameDomainValidEnv(savedEnvironment, environments)) {
            return savedEnvironment;
        }

        const factoryDefault = uiFactory.databasesEnvironmentsConfig?.getDefaultEnvironment?.();
        if (isSameDomainValidEnv(factoryDefault, environments)) {
            return factoryDefault;
        }

        // Return first env that does not have specified external domain
        return environments.find((env) => !getEnvDomain(env));
    }, [metaEnvironmentsAvailable, envParamFromQuery, savedEnvironment, environments]);

    const handleEnvironmentChange = React.useCallback(
        (value: string) => {
            // The URL may name an environment the page could not open and has replaced.
            const leavesEnvironment = Boolean(envParamFromQuery) && value !== envParamFromQuery;
            if (leavesEnvironment) {
                const resetParams = uiFactory.databasesEnvironmentsConfig?.resetQueryParams ?? [];
                const cleared = Object.fromEntries(resetParams.map((key) => [key, undefined]));
                setQueryParams({...cleared, cluster: [], env: value}, 'replaceIn');
            } else {
                setQueryParams({env: value}, 'replaceIn');
            }
            saveEnvironment(value);
        },
        [envParamFromQuery, setQueryParams, saveEnvironment],
    );

    // The URL names the opened environment when there is a choice, and never one that
    // could not be opened: a link to it is replaced even with a single environment
    const urlIsStale =
        syncToUrl &&
        Boolean(databasesPageEnvironment) &&
        databasesPageEnvironment !== envParamFromQuery &&
        Boolean(envParamFromQuery || (environments && environments.length > 1));
    React.useEffect(() => {
        if (urlIsStale && databasesPageEnvironment) {
            handleEnvironmentChange(databasesPageEnvironment);
        }
    }, [urlIsStale, databasesPageEnvironment, handleEnvironmentChange]);

    return {
        databasesPageEnvironment,
        handleEnvironmentChange,
    };
}

function isSameDomainValidEnv(
    env: string | null | undefined,
    environments: string[],
): env is string {
    return Boolean(env && environments.includes(env) && !getEnvDomain(env));
}
function getEnvDomain(env: string) {
    return uiFactory.databasesEnvironmentsConfig?.getEnvironmentDomain?.(env);
}

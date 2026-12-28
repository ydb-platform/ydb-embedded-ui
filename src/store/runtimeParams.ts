import type {getUrlData} from './getUrlData';

export let backend: string | undefined,
    basename: string,
    clusterName: string | undefined,
    environment: string | undefined;

let routeEnvironments: readonly string[] = [];

// A Meta list filter is a URL prefix only on hosts that registered it with configureStore.
export function getRouteEnvironment(name?: string) {
    return name && routeEnvironments.includes(name) ? name : undefined;
}

export function setRuntimeParams(
    params: ReturnType<typeof getUrlData>,
    allowedEnvironments: readonly string[] = [],
) {
    routeEnvironments = allowedEnvironments;
    ({basename, clusterName, environment, backend} = params);
}

export const TENANT_PAGE = 'databasePage';
// Legacy URL query param kept only for backward compatibility — old bookmarks
// and links use `tenantPage`; we migrate them to `databasePage` on the fly.
export const LEGACY_TENANT_PAGE = 'tenantPage';

export const TENANT_PAGES_IDS = {
    query: 'query',
    diagnostics: 'diagnostics',
    database: 'database',
} as const;

export const TENANT_QUERY_TABS_ID = {
    newQuery: 'newQuery',
    history: 'history',
    saved: 'saved',
} as const;

export const TENANT_DIAGNOSTICS_TABS_IDS = {
    database: 'database',
    overview: 'overview',
    schema: 'schema',
    topQueries: 'topQueries',
    topShards: 'topShards',
    nodes: 'nodes',
    tablets: 'tablets',
    storageUsage: 'storageUsage',
    storage: 'storage',
    network: 'network',
    describe: 'describe',
    hotKeys: 'hotKeys',
    graph: 'graph',
    consumers: 'consumers',
    partitions: 'partitions',
    topicData: 'topicData',
    topicMonitoring: 'topicMonitoring',
    configs: 'configs',
    operations: 'operations',
    access: 'access',
    backups: 'backups',
    replications: 'replications',
    monitoring: 'monitoring',
    computationGraph: 'computationGraph',
} as const;

export const TENANT_SUMMARY_TABS_IDS = {
    overview: 'overview',
    schema: 'schema',
} as const;

export const TENANT_METRICS_TABS_IDS = {
    cpu: 'cpu',
    storage: 'storage',
    memory: 'memory',
    network: 'network',
} as const;

import type {ETenantType} from '../../types/api/tenant';
import type {ValueOf} from '../../types/common';

import i18n from './i18n';

export const MY_DATABASE_TYPES = ['Serverless', 'Dedicated'] satisfies ETenantType[];

export const DATABASES_TABLE_SETTINGS_KEYS = {
    columns: 'databasesTableSelectedColumns',
    widths: 'databasesTableColumnsWidth',
};

export const MY_DATABASES_TABLE_SETTINGS_KEYS = {
    columns: 'myDatabasesTableSelectedColumns',
    widths: 'myDatabasesTableColumnsWidth',
};

export const DATABASES_COLUMNS_IDS = {
    Name: 'Name',
    Type: 'Type',
    State: 'State',
    BridgeMode: 'BridgeMode',
    BridgeSyncStatus: 'BridgeSyncStatus',
    BridgeSyncEta: 'BridgeSyncEta',
    BridgeSyncRemaining: 'BridgeSyncRemaining',
    BridgeSyncRate: 'BridgeSyncRate',
    CPU: 'cpu',
    AllocatedCPU: 'allocatedCpuCores',
    Memory: 'memory',
    AllocatedMemory: 'allocatedMemory',
    Storage: 'storage',
    Network: 'Network',
    NodesCount: 'nodesCount',
    GroupsCount: 'groupsCount',
    PoolStats: 'PoolStats',
} as const;

export type DatabasesColumnId = ValueOf<typeof DATABASES_COLUMNS_IDS>;

export const DATABASES_DEFAULT_COLUMNS: DatabasesColumnId[] = [
    DATABASES_COLUMNS_IDS.Name,
    DATABASES_COLUMNS_IDS.Type,
    DATABASES_COLUMNS_IDS.State,
    DATABASES_COLUMNS_IDS.BridgeMode,
    DATABASES_COLUMNS_IDS.BridgeSyncStatus,
    DATABASES_COLUMNS_IDS.BridgeSyncEta,
    DATABASES_COLUMNS_IDS.BridgeSyncRemaining,
    DATABASES_COLUMNS_IDS.BridgeSyncRate,
    DATABASES_COLUMNS_IDS.CPU,
    DATABASES_COLUMNS_IDS.Memory,
    DATABASES_COLUMNS_IDS.Storage,
    DATABASES_COLUMNS_IDS.Network,
    DATABASES_COLUMNS_IDS.NodesCount,
    DATABASES_COLUMNS_IDS.GroupsCount,
    DATABASES_COLUMNS_IDS.PoolStats,
];

export const MY_DATABASES_DEFAULT_COLUMNS: DatabasesColumnId[] = [
    DATABASES_COLUMNS_IDS.Name,
    DATABASES_COLUMNS_IDS.Type,
    DATABASES_COLUMNS_IDS.State,
    DATABASES_COLUMNS_IDS.BridgeMode,
    DATABASES_COLUMNS_IDS.BridgeSyncStatus,
    DATABASES_COLUMNS_IDS.CPU,
    DATABASES_COLUMNS_IDS.AllocatedCPU,
    DATABASES_COLUMNS_IDS.Memory,
    DATABASES_COLUMNS_IDS.AllocatedMemory,
    DATABASES_COLUMNS_IDS.Network,
    DATABASES_COLUMNS_IDS.PoolStats,
];

export const DATABASES_REQUIRED_COLUMNS: DatabasesColumnId[] = [DATABASES_COLUMNS_IDS.Name];

/** Allocated resources are set up as a column group and have no titles of their own. */
type TitledColumnId = Exclude<
    DatabasesColumnId,
    typeof DATABASES_COLUMNS_IDS.AllocatedCPU | typeof DATABASES_COLUMNS_IDS.AllocatedMemory
>;

export const DATABASES_COLUMNS_TITLES = {
    get [DATABASES_COLUMNS_IDS.Name]() {
        return i18n('column-name');
    },
    get [DATABASES_COLUMNS_IDS.Type]() {
        return i18n('column-type');
    },
    get [DATABASES_COLUMNS_IDS.State]() {
        return i18n('column-state');
    },
    get [DATABASES_COLUMNS_IDS.BridgeMode]() {
        return i18n('column-mode');
    },
    get [DATABASES_COLUMNS_IDS.BridgeSyncStatus]() {
        return i18n('column-sync-status');
    },
    get [DATABASES_COLUMNS_IDS.BridgeSyncEta]() {
        return i18n('field_sync-eta');
    },
    get [DATABASES_COLUMNS_IDS.BridgeSyncRemaining]() {
        return i18n('field_sync-remaining');
    },
    get [DATABASES_COLUMNS_IDS.BridgeSyncRate]() {
        return i18n('field_sync-rate');
    },
    get [DATABASES_COLUMNS_IDS.CPU]() {
        return i18n('column-cpu');
    },
    get [DATABASES_COLUMNS_IDS.Memory]() {
        return i18n('column-memory');
    },
    get [DATABASES_COLUMNS_IDS.Storage]() {
        return i18n('column-storage');
    },
    get [DATABASES_COLUMNS_IDS.Network]() {
        return i18n('column-network');
    },
    get [DATABASES_COLUMNS_IDS.NodesCount]() {
        return i18n('column-nodes');
    },
    get [DATABASES_COLUMNS_IDS.GroupsCount]() {
        return i18n('column-groups');
    },
    get [DATABASES_COLUMNS_IDS.PoolStats]() {
        return i18n('column-pools');
    },
} as const satisfies Record<TitledColumnId, string>;

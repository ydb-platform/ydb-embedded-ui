import type {BridgeDatabaseCounts, BridgeSyncStatus} from './cluster';
import type {EFlag} from './enums';
import type {MetaTenants} from './meta';
import type {TMemoryStats, TPoolStats} from './nodes';
import type {TTabletStateInfo} from './tablet';

/**
 * endpoint: /viewer/json/tenants
 *
 * source: https://github.com/ydb-platform/ydb/blob/main/ydb/core/viewer/protos/viewer.proto
 */
export interface TTenants {
    Tenants?: TTenant[];
}

/**
 * endpoint: /viewer/json/tenantinfo
 *
 * source: https://github.com/ydb-platform/ydb/blob/main/ydb/core/viewer/protos/viewer.proto
 */
export interface TTenantInfo {
    TenantInfo?: TTenant[];
    Errors?: string[];
    /** Transitional databases from an opted-in Meta database list. */
    transitioningDatabases?: MetaTenants['transitioning_databases'];
    /** Partial errors from meta; database data may still be available. */
    errors?: MetaTenants['errors'];
}

export interface TBridgeDatabaseSyncInfo {
    GroupCountsBySyncStatus?: BridgeDatabaseCounts;
    BytesRemaining?: string;
    BytesRemainingComplete?: boolean;
    BytesPerSecond?: string;
    SecondsLeft?: string;
}

export interface TTenant {
    Name?: string;
    Id?: string;
    /** Other ids of the database, e.g. the viewer id when meta puts the control plane id into `Id` */
    KnownIds?: string[];
    Cluster?: string;
    Type?: ETenantType;
    BridgeMode?: boolean;
    BridgeSyncStatus?: BridgeSyncStatus;
    BridgeSync?: TBridgeDatabaseSyncInfo;
    State?: State;
    StateStats?: THiveDomainStatsStateCount[];
    Metrics?: TMetrics;
    NodeIds?: number[];
    AliveNodes?: number;
    Resources?: TTenantResources;
    /** uint64 */
    CreateTime?: string;
    Owner?: string;
    Users?: string[];
    PoolStats?: TPoolStats[];
    UserAttributes?: UserAttributes;
    Overall?: EFlag;
    SystemTablets?: TTabletStateInfo[];
    ResourceId?: string;
    Tablets?: TTabletStateInfo[];
    /** uint64 */
    StorageAllocatedSize?: string; // Actual database size
    /** uint64 */
    StorageMinAvailableSize?: string;
    /** uint64 */
    MemoryUsed?: string; // Actual memory consumption
    /** uint64 */
    MemoryLimit?: string;
    MemoryStats?: TMemoryStats;
    /** double */
    CoresUsed?: number; // Actual cpu consumption
    CoresTotal?: number;
    /** uint64 */
    StorageGroups?: string;

    ControlPlane?: ControlPlane; // additional

    StorageAllocatedLimit?: string;
    DatabaseQuotas?: DatabaseQuotas;
    DomainState?: TDomainState;

    StorageUsage?: TStorageUsage[];
    QuotaUsage?: TStorageUsage[];
    TablesStorage?: TStorageUsage[];
    DatabaseStorage?: TStorageUsage[];

    /** value is float */
    NetworkUtilization?: number;
    /** value is uint64 */
    NetworkWriteThroughput?: string;
}

export interface THiveDomainStatsStateCount {
    VolatileState?: ETabletVolatileState;
    Count?: number;
}

export interface TMetrics {
    /** uint64 */
    CPU?: string; // Logical cpu consumption
    /** uint64 */
    Memory?: string; // Logical memory consumption
    /** uint64 */
    Network?: string;
    /** uint64 */
    Counter?: string;
    /** uint64 */
    Storage?: string; // Logical database size
    /** uint64 */
    ReadThroughput?: string;
    /** uint64 */
    WriteThroughput?: string;
    /** uint64 */
    ReadIops?: string;
    /** uint64 */
    WriteIops?: string;

    GroupReadThroughput?: TThroughputRecord[];
    GroupWriteThroughput?: TThroughputRecord[];

    GroupReadIops?: TIopsRecord[];
    GroupWriteIops?: TIopsRecord[];
}

interface TThroughputRecord {
    GroupID?: number;
    Channel?: number;
    /** uint64 */
    Throughput?: string;
}

interface TIopsRecord {
    GroupID?: number;
    Channel?: number;
    /** uint64 */
    Iops?: string;
}

export interface TTenantResources {
    Required?: TTenantResource[];
    Allocated?: TTenantResource[];
}

export interface TTenantResource {
    Type: string;
    Zone: string;
    Kind: string;
    Count: number;
}

export interface DatabaseComputeConfig {
    resource_preset_id?: string;
    scale_policy?: {
        fixed_scale?: {size?: number | string};
    };
}

/** incomplete */
export interface ControlPlane extends DatabaseComputeConfig {
    cloud_id?: string;
    name?: string;
    id?: string;
    endpoint?: string;
    document_api_endpoint?: string;
    status?: string;
    type?: string;

    folder_id?: string;
    location_id?: string;
    dedicated_database?: DatabaseComputeConfig;
    shared_database?: DatabaseComputeConfig;
    serverless_database?: {exclusive_compute_resources?: DatabaseComputeConfig};
    labels?: {
        database_path?: string;
        [key: string]: string | undefined;
    };

    // Preserve the legacy top-level shape used by database management forms.
    scale_policy?: {
        fixed_scale: {
            size?: number;
        };
    };

    storage_config?: {
        storage_options?: [
            {
                storage_type_id?: 'ssd' | 'hdd';
                group_count?: number;
            },
        ];
        storage_size_limit?: number;
    };
}
/** incomplete */
interface UserAttributes {
    database_id?: string;
    folder_id?: string;
    cloud_id?: string;
    [key: string]: string | undefined;
}

export type ETenantType = 'UnknownTenantType' | 'Domain' | 'Dedicated' | 'Shared' | 'Serverless';

export enum State {
    'STATE_UNSPECIFIED' = 'STATE_UNSPECIFIED',
    'CREATING' = 'CREATING',
    'RUNNING' = 'RUNNING',
    'REMOVING' = 'REMOVING',
    'PENDING_RESOURCES' = 'PENDING_RESOURCES',
    'CONFIGURING' = 'CONFIGURING',
}

export enum ETabletVolatileState {
    'TABLET_VOLATILE_STATE_UNKNOWN' = 'TABLET_VOLATILE_STATE_UNKNOWN',
    'TABLET_VOLATILE_STATE_STOPPED' = 'TABLET_VOLATILE_STATE_STOPPED',
    'TABLET_VOLATILE_STATE_BOOTING' = 'TABLET_VOLATILE_STATE_BOOTING',
    'TABLET_VOLATILE_STATE_STARTING' = 'TABLET_VOLATILE_STATE_STARTING',
    'TABLET_VOLATILE_STATE_RUNNING' = 'TABLET_VOLATILE_STATE_RUNNING',
}

export interface TDomainState {
    DiskQuotaExceeded?: boolean;
    StorageSpaceExhausted?: boolean;
    SmallBlobsQuotaExceeded?: boolean;
}

export interface DatabaseQuotas {
    /** uint64 */
    data_size_hard_quota?: string;
    /** uint64 */
    data_size_soft_quota?: string;
    /** uint64 */
    data_stream_shards_quota?: string;
    /** uint64 */
    data_stream_reserved_storage_quota?: string;
    /** uint32 */
    ttl_min_run_internal_seconds?: string;
    storage_quotas?: StorageQuotas[];
}

interface StorageQuotas {
    unit_kind?: string;
    /** uint64 */
    data_size_hard_quota?: string;
    /** uint64 */
    data_size_soft_quota?: string;
}

interface TStorageUsage {
    Type: string;
    /** uint64 */
    Size?: string;
    /** uint64 */
    Limit?: string;
    /** uint64 */
    SoftQuota?: string;
    /** uint64 */
    HardQuota?: string;
}

export enum EType {
    None = 'None',
    HDD = 'HDD',
    SSD = 'SSD',
}

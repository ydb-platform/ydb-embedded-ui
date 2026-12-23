import type {SelectOption} from '@gravity-ui/uikit';
import {z} from 'zod';

import {
    CAPACITY_METRICS_COLUMN_IDS,
    CAPACITY_METRICS_COLUMN_TITLES,
} from '../../../../components/capacityMetricsColumns/constants';
import type {
    GroupsGroupByField,
    GroupsRequiredField,
    GroupsSortField,
} from '../../../../types/api/storage';
import type {ValueOf} from '../../../../types/common';

import i18n from './i18n';

export const STORAGE_GROUPS_COLUMNS_WIDTH_LS_KEY = 'storageGroupsColumnsWidth';
export const STORAGE_GROUPS_SELECTED_COLUMNS_LS_KEY = 'storageGroupsSelectedColumns';

export const STORAGE_GROUPS_COLUMNS_IDS = {
    GroupId: 'GroupId',
    PoolName: 'PoolName',
    PileName: 'PileName',
    BridgeMode: 'BridgeMode',
    BridgeSyncStatus: 'BridgeSyncStatus',
    MediaType: 'MediaType',
    Erasure: 'Erasure',
    Used: 'Used',
    Limit: 'Limit',
    Usage: 'Usage',
    DiskSpaceUsage: 'DiskSpaceUsage',
    DiskSpace: 'DiskSpace',
    Read: 'Read',
    Write: 'Write',
    Latency: 'Latency',
    AllocationUnits: 'AllocationUnits',
    GroupSizeInUnits: 'GroupSizeInUnits',
    VDisks: 'VDisks',
    VDisksPDisks: 'VDisksPDisks',
    Degraded: 'Degraded',
    State: 'State',
    ...CAPACITY_METRICS_COLUMN_IDS,
} as const;

export type StorageGroupsColumnId = ValueOf<typeof STORAGE_GROUPS_COLUMNS_IDS>;

// Columns, that should displayed only for users with isMonitoringAllowed:true
export const MONITORING_USER_COLUMNS_IDS: StorageGroupsColumnId[] = [
    'DiskSpaceUsage',
    'Latency',
    'AllocationUnits',
    'VDisksPDisks',
];

export const DEFAULT_STORAGE_GROUPS_COLUMNS: StorageGroupsColumnId[] = [
    'GroupId',
    'PoolName',
    'Erasure',
    'Used',
    'VDisks',
];

// Columns, that should displayed only for users with isViewerAllowed:true
export const VIEWER_USER_COLUMNS_IDS: StorageGroupsColumnId[] = ['DiskSpace', 'PileName'];

export const CAPACITY_METRICS_USER_SETTINGS_COLUMNS_IDS: StorageGroupsColumnId[] = [
    'MaxPDiskUsage',
    'MaxVDiskSlotUsage',
    'MaxVDiskRawUsage',
    'MaxNormalizedOccupancy',
    'CapacityAlert',
];

export const STORAGE_GROUPS_LEGACY_CAPACITY_COLUMN_IDS: StorageGroupsColumnId[] = [
    'Usage',
    'DiskSpaceUsage',
    'DiskSpace',
];

// Legacy columns selected by the user are replaced with these ones when capacity metrics are enabled
export const STORAGE_GROUPS_LEGACY_CAPACITY_COLUMN_REPLACEMENTS: Partial<
    Record<StorageGroupsColumnId, StorageGroupsColumnId>
> = {
    Usage: 'MaxVDiskSlotUsage',
    DiskSpaceUsage: 'MaxPDiskUsage',
};

export const STORAGE_GROUPS_LEGACY_CAPACITY_GROUP_BY_FIELDS = [
    'Usage',
    'DiskSpaceUsage',
] as const satisfies GroupsGroupByField[];

export const REQUIRED_STORAGE_GROUPS_COLUMNS: StorageGroupsColumnId[] = ['GroupId'];

// This code is running when module is initialized and correct language may not be set yet
// get functions guarantee that i18n fields will be inited on render with current render language
export const STORAGE_GROUPS_COLUMNS_TITLES = {
    get PoolName() {
        return i18n('pool-name');
    },
    get MediaType() {
        return i18n('type');
    },
    get PileName() {
        return i18n('field_bridge-pile');
    },
    get BridgeMode() {
        return i18n('field_bridge-mode');
    },
    get BridgeSyncStatus() {
        return i18n('field_bridge-sync-status');
    },
    get Erasure() {
        return i18n('erasure');
    },
    get GroupId() {
        return i18n('group-id');
    },
    get Used() {
        return i18n('used');
    },
    get Limit() {
        return i18n('limit');
    },
    get Usage() {
        return i18n('usage');
    },
    get DiskSpaceUsage() {
        return i18n('disk-usage');
    },
    get DiskSpace() {
        return i18n('space');
    },
    get Read() {
        return i18n('read');
    },
    get Write() {
        return i18n('write');
    },
    get Latency() {
        return i18n('latency');
    },
    get AllocationUnits() {
        return i18n('allocation-units');
    },
    get GroupSizeInUnits() {
        return i18n('group-size-in-units');
    },
    get VDisks() {
        return i18n('vdisks');
    },
    get VDisksPDisks() {
        return i18n('vdisks-pdisks');
    },
    get Degraded() {
        return i18n('missing-disks');
    },
    get State() {
        return i18n('state');
    },
    get MaxPDiskUsage() {
        return CAPACITY_METRICS_COLUMN_TITLES.MaxPDiskUsage;
    },
    get MaxVDiskSlotUsage() {
        return CAPACITY_METRICS_COLUMN_TITLES.MaxVDiskSlotUsage;
    },
    get MaxVDiskRawUsage() {
        return CAPACITY_METRICS_COLUMN_TITLES.MaxVDiskRawUsage;
    },
    get MaxNormalizedOccupancy() {
        return CAPACITY_METRICS_COLUMN_TITLES.MaxNormalizedOccupancy;
    },
    get CapacityAlert() {
        return CAPACITY_METRICS_COLUMN_TITLES.CapacityAlert;
    },
} as const satisfies Record<StorageGroupsColumnId, string>;

export const STORAGE_GROUPS_DISKS_COLUMN_TITLES = {
    get VDisks() {
        return i18n('vdisks');
    },
    get PDisks() {
        return i18n('pdisks');
    },
};

const STORAGE_GROUPS_COLUMNS_GROUP_BY_TITLES = {
    get GroupId() {
        return i18n('group-id');
    },
    get Erasure() {
        return i18n('erasure');
    },
    get Usage() {
        return i18n('usage');
    },
    get DiskSpaceUsage() {
        return i18n('disk-usage');
    },
    get PoolName() {
        return i18n('pool-name');
    },
    get PileName() {
        return i18n('field_bridge-pile');
    },
    get BridgeSyncStatus() {
        return i18n('field_bridge-sync-status');
    },
    get Kind() {
        return i18n('type');
    },
    get Encryption() {
        return i18n('encryption');
    },
    get MediaType() {
        return i18n('type');
    },
    get MissingDisks() {
        return i18n('missing-disks');
    },
    get State() {
        return i18n('state');
    },
    get Latency() {
        return i18n('latency');
    },
    get CapacityAlert() {
        return CAPACITY_METRICS_COLUMN_TITLES.CapacityAlert;
    },
} as const satisfies Record<GroupsGroupByField, string>;

const STORAGE_GROUPS_GROUP_BY_PARAMS = [
    'PoolName',
    'PileName',
    'BridgeSyncStatus',
    'MediaType',
    'Encryption',
    'Erasure',
    'Usage',
    'DiskSpaceUsage',
    'State',
    'MissingDisks',
    'Latency',
    'CapacityAlert',
] as const satisfies GroupsGroupByField[];

export const STORAGE_GROUPS_GROUP_BY_OPTIONS: SelectOption[] = STORAGE_GROUPS_GROUP_BY_PARAMS.map(
    (param) => {
        return {
            value: param,
            content: STORAGE_GROUPS_COLUMNS_GROUP_BY_TITLES[param],
        };
    },
);

export const BRIDGE_STORAGE_GROUP_BY_FIELDS = ['PileName', 'BridgeSyncStatus'] as const;

export function getStorageGroupsGroupByOptions(
    blobMetricsEnabled: boolean,
    bridgeModeEnabled: boolean,
    bridgeSyncGroupingAvailable = true,
) {
    const skippedValues = new Set<string>();

    if (!bridgeModeEnabled) {
        BRIDGE_STORAGE_GROUP_BY_FIELDS.forEach((field) => skippedValues.add(field));
    }

    if (!bridgeSyncGroupingAvailable) {
        skippedValues.add('BridgeSyncStatus');
    }

    if (blobMetricsEnabled) {
        STORAGE_GROUPS_LEGACY_CAPACITY_GROUP_BY_FIELDS.forEach((field) => {
            skippedValues.add(field);
        });
    } else {
        skippedValues.add('CapacityAlert');
    }

    return STORAGE_GROUPS_GROUP_BY_OPTIONS.filter(
        (option) => !skippedValues.has(String(option.value)),
    );
}

export const storageGroupsGroupByParamSchema = z
    .custom<
        GroupsGroupByField | undefined
    >((value) => STORAGE_GROUPS_GROUP_BY_PARAMS.some((param) => param === value))
    .catch(undefined);

// Although columns ids mostly similar to backend fields, there might be some difference
// Also for some columns we may use more than one field
export const GROUPS_COLUMNS_TO_DATA_FIELDS: Record<StorageGroupsColumnId, GroupsRequiredField[]> = {
    GroupId: ['GroupId'],
    PoolName: ['PoolName'],
    PileName: ['PileName'],
    BridgeMode: ['BridgeMode'],
    BridgeSyncStatus: [
        'BridgeSyncStatus',
        'BridgeMode',
        'BridgeGroups',
        'BridgeSyncLastError',
        'BridgeSyncLastErrorTimestamp',
        'BridgeSyncLastProgressTimestamp',
        'BridgeSyncCopyBytesPerSecond',
        'BridgeSyncRemainingBytes',
        'BridgeSyncSecondsLeft',
    ],
    // We display MediaType and Encryption in one Type column
    MediaType: ['MediaType', 'Encryption'],
    Erasure: ['Erasure'],
    Used: ['Used'],
    Limit: ['Limit'],
    Usage: ['Usage'],
    DiskSpaceUsage: ['DiskSpaceUsage'],
    DiskSpace: ['State'],
    Read: ['Read'],
    Write: ['Write'],
    Latency: ['Latency'],
    AllocationUnits: ['AllocationUnits'],
    GroupSizeInUnits: ['GroupSizeInUnits'],
    // Read and Write fields make backend to return Whiteboard data
    VDisks: ['VDisk', 'PDisk', 'Read', 'Write'],
    VDisksPDisks: ['VDisk', 'PDisk', 'Read', 'Write'],
    Degraded: ['MissingDisks'],
    State: ['State'],
    MaxPDiskUsage: ['MaxPDiskUsage'],
    MaxVDiskSlotUsage: ['MaxVDiskSlotUsage', 'CapacityAlert'],
    MaxVDiskRawUsage: ['MaxVDiskRawUsage'],
    MaxNormalizedOccupancy: ['MaxNormalizedOccupancy'],
    CapacityAlert: ['CapacityAlert'],
};

const STORAGE_GROUPS_COLUMNS_TO_SORT_FIELDS: Record<
    StorageGroupsColumnId,
    GroupsSortField | undefined
> = {
    GroupId: 'GroupId',
    PoolName: 'PoolName',
    PileName: 'PileName',
    BridgeMode: 'BridgeMode',
    BridgeSyncStatus: 'BridgeSyncStatus',
    MediaType: 'MediaType',
    Erasure: 'Erasure',
    Used: 'Used',
    Limit: 'Limit',
    Usage: 'Usage',
    DiskSpaceUsage: 'DiskSpaceUsage',
    DiskSpace: undefined,
    Read: 'Read',
    Write: 'Write',
    Latency: 'Latency',
    AllocationUnits: 'AllocationUnits',
    GroupSizeInUnits: undefined,
    VDisks: undefined,
    VDisksPDisks: undefined,
    Degraded: 'Degraded',
    State: 'State',
    MaxPDiskUsage: 'MaxPDiskUsage',
    MaxVDiskSlotUsage: 'MaxVDiskSlotUsage',
    MaxVDiskRawUsage: 'MaxVDiskRawUsage',
    MaxNormalizedOccupancy: 'MaxNormalizedOccupancy',
    CapacityAlert: 'CapacityAlert',
};

export function getStorageGroupsColumnSortField(
    columnId?: string,
    bridgeModeSortingAvailable = false,
) {
    if (columnId === STORAGE_GROUPS_COLUMNS_IDS.BridgeMode && !bridgeModeSortingAvailable) {
        return undefined;
    }
    return STORAGE_GROUPS_COLUMNS_TO_SORT_FIELDS[columnId as StorageGroupsColumnId];
}

export function isSortableStorageGroupsColumn(
    columnId: string,
    bridgeModeSortingAvailable?: boolean,
) {
    return Boolean(getStorageGroupsColumnSortField(columnId, bridgeModeSortingAvailable));
}

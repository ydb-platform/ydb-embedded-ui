import React from 'react';

import {NodesRight, ShieldKeyhole} from '@gravity-ui/icons';
import DataTable from '@gravity-ui/react-data-table';
import {Flex, Icon, Label, Popover} from '@gravity-ui/uikit';
import {isNil} from 'lodash';

import {CellWithPopover} from '../../../../components/CellWithPopover/CellWithPopover';
import {DiskStatusLabel} from '../../../../components/DiskStatus/DiskStatus';
import {EntityName} from '../../../../components/EntityName/EntityName';
import {StatusIcon} from '../../../../components/StatusIcon/StatusIcon';
import {TitleWithHelpMark} from '../../../../components/TitleWithHelpmark/TitleWithHelpmark';
import {UsageLabel} from '../../../../components/UsageLabel/UsageLabel';
import {
    getCapacityAlertColumn,
    getNormalizedOccupancyColumn,
    getPDiskUsageColumn,
    getVDiskRawUsageColumn,
    getVDiskSlotUsageColumn,
} from '../../../../components/capacityMetricsColumns/columns';
import {CAPACITY_CONFIGURATION_HELP_TEXT} from '../../../../components/capacityMetricsColumns/constants';
import {formatCapacityUnitCount} from '../../../../components/capacityMetricsColumns/formatters';
import {useStorageGroupPath} from '../../../../routes';
import type {PreparedStorageGroup} from '../../../../store/reducers/storage/types';
import {cn} from '../../../../utils/cn';
import {EMPTY_DATA_PLACEHOLDER, YDB_POPOVER_CLASS_NAME} from '../../../../utils/constants';
import {formatNumber} from '../../../../utils/dataFormatters/dataFormatters';
import {getDocsLink} from '../../../../utils/docs';
import {getUsageSeverity} from '../../../../utils/generateEvaluator';
import {formatToMs} from '../../../../utils/timeParsers';
import {bytesToGB, bytesToSpeed} from '../../../../utils/utils';
import {Disks} from '../../Disks/Disks';
import {
    VDISKS_CONTAINER_WIDTH,
    getAllPDisksContainerWidthExpansion,
    getAllVDisksContainerWidth,
} from '../../Disks/constants';
import {VDisks} from '../../VDisks/VDisks';
import {getDegradedSeverity} from '../../utils';
import {getStorageGroupStateLabel} from '../../utils/getStorageGroupStateLabel';
import i18n from '../i18n';

import {StorageGroupSyncPopover} from './StorageGroupSyncPopover/StorageGroupSyncPopover';
import {
    STORAGE_GROUPS_COLUMNS_IDS,
    STORAGE_GROUPS_COLUMNS_TITLES,
    STORAGE_GROUPS_DISKS_COLUMN_TITLES,
    isSortableStorageGroupsColumn,
} from './constants';
import columnsI18n from './i18n';
import type {GetStorageColumnsData, StorageColumnsGetter, StorageGroupsColumn} from './types';

import './StorageGroupsColumns.scss';

const b = cn('ydb-storage-groups-columns');

const DISKS_COLUMN_WIDTH = 825;

const poolNameColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.PoolName,
    header: STORAGE_GROUPS_COLUMNS_TITLES.PoolName,
    width: 250,
    render: ({row}) => {
        return row.PoolName ? (
            <CellWithPopover
                content={row.PoolName}
                placement={['right']}
                openDelay={0}
                className={b('pool-name-wrapper')}
            >
                <span className={b('pool-name')}>{row.PoolName}</span>
            </CellWithPopover>
        ) : (
            EMPTY_DATA_PLACEHOLDER
        );
    },
    align: DataTable.LEFT,
};

const pileNameColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.PileName,
    header: STORAGE_GROUPS_COLUMNS_TITLES.PileName,
    width: 120,
    render: ({row}) => row.PileName || EMPTY_DATA_PLACEHOLDER,
    align: DataTable.LEFT,
};

const bridgeModeColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.BridgeMode,
    header: STORAGE_GROUPS_COLUMNS_TITLES.BridgeMode,
    width: 100,
    resizeMinWidth: 45,
    render: ({row}) => {
        if (row.BridgeMode === true) {
            const label = columnsI18n('value_bridge');
            return (
                <Label
                    theme="utility"
                    size="xs"
                    width="auto"
                    title={label}
                    icon={<Icon data={NodesRight} size={12} />}
                >
                    {label}
                </Label>
            );
        }
        return row.BridgeMode === false ? columnsI18n('value_non-bridge') : EMPTY_DATA_PLACEHOLDER;
    },
    align: DataTable.LEFT,
};

const bridgeSyncStatusColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.BridgeSyncStatus,
    header: STORAGE_GROUPS_COLUMNS_TITLES.BridgeSyncStatus,
    width: 170,
    resizeMinWidth: 60,
    render: ({row}) => <StorageGroupSyncPopover group={row} />,
    align: DataTable.LEFT,
};

const typeColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.MediaType,
    header: STORAGE_GROUPS_COLUMNS_TITLES.MediaType,
    width: 100,
    resizeMinWidth: 100,
    align: DataTable.LEFT,
    render: ({row}) => (
        <Flex>
            <Label>{row.MediaType || EMPTY_DATA_PLACEHOLDER}</Label>
            {'\u00a0'}
            {row.Encryption && (
                <Popover
                    content={i18n('encrypted')}
                    placement="right"
                    className={YDB_POPOVER_CLASS_NAME}
                >
                    <Label>
                        <Icon data={ShieldKeyhole} size={18} />
                    </Label>
                </Popover>
            )}
        </Flex>
    ),
    sortable: false,
};

const erasureColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Erasure,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Erasure,
    width: 100,
    sortAccessor: (row) => row.ErasureSpecies,
    render: ({row}) => (row.ErasureSpecies ? row.ErasureSpecies : EMPTY_DATA_PLACEHOLDER),
    align: DataTable.LEFT,
};

const degradedColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Degraded,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Degraded,
    width: 110,
    resizeMinWidth: 110,
    render: ({row}) =>
        row.Degraded ? (
            <DiskStatusLabel
                size="xs"
                title="Degraded"
                value={String(row.Degraded)}
                theme={getDegradedSeverity(row)}
            />
        ) : (
            EMPTY_DATA_PLACEHOLDER
        ),
    align: DataTable.LEFT,
    defaultOrder: DataTable.DESCENDING,
};
const stateColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.State,
    header: STORAGE_GROUPS_COLUMNS_TITLES.State,
    width: 150,
    render: ({row}) => {
        const state = getStorageGroupStateLabel(row.State, row.StateInfo);

        return state ? (
            <DiskStatusLabel
                size="xs"
                title={state.title}
                value={state.value}
                theme={state.theme}
                dangerHeavy={state.dangerHeavy}
            />
        ) : (
            EMPTY_DATA_PLACEHOLDER
        );
    },
    align: DataTable.LEFT,
    defaultOrder: DataTable.DESCENDING,
};

const usageColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Usage,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Usage,
    width: 85,
    resizeMinWidth: 75,
    render: ({row}) => {
        return isNil(row.Usage) ? (
            EMPTY_DATA_PLACEHOLDER
        ) : (
            <UsageLabel value={Math.floor(row.Usage)} theme="normal" />
        );
    },
    align: DataTable.LEFT,
};
const diskSpaceUsageColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.DiskSpaceUsage,
    header: STORAGE_GROUPS_COLUMNS_TITLES.DiskSpaceUsage,
    width: 115,
    resizeMinWidth: 75,
    render: ({row}) => {
        return isNil(row.DiskSpaceUsage) ? (
            EMPTY_DATA_PLACEHOLDER
        ) : (
            <UsageLabel
                value={Math.floor(row.DiskSpaceUsage)}
                theme={getUsageSeverity(row.DiskSpaceUsage)}
            />
        );
    },
    align: DataTable.LEFT,
};

const groupIdColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.GroupId,
    header: STORAGE_GROUPS_COLUMNS_TITLES.GroupId,
    width: 140,
    render: ({row}) => {
        return row.GroupId ? <GroupId id={row.GroupId} /> : EMPTY_DATA_PLACEHOLDER;
    },
    sortAccessor: (row) => Number(row.GroupId),
    align: DataTable.LEFT,
};

const usedColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Used,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Used,
    width: 100,
    render: ({row}) => {
        return bytesToGB(row.Used, true);
    },
    align: DataTable.RIGHT,
};

const limitColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Limit,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Limit,
    width: 100,
    render: ({row}) => {
        return bytesToGB(row.Limit);
    },
    align: DataTable.RIGHT,
};

const usedSpaceFlagColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.DiskSpace,
    header: STORAGE_GROUPS_COLUMNS_TITLES.DiskSpace,
    width: 70,
    render: ({row}) => {
        return <StatusIcon status={row.DiskSpace} />;
    },
    align: DataTable.CENTER,
};

const readColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Read,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Read,
    width: 100,
    render: ({row}) => {
        return row.Read ? bytesToSpeed(row.Read) : EMPTY_DATA_PLACEHOLDER;
    },
    align: DataTable.RIGHT,
};

const writeColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Write,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Write,
    width: 100,
    render: ({row}) => {
        return row.Write ? bytesToSpeed(row.Write) : EMPTY_DATA_PLACEHOLDER;
    },
    align: DataTable.RIGHT,
};

const latencyColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.Latency,
    header: STORAGE_GROUPS_COLUMNS_TITLES.Latency,
    width: 100,
    render: ({row}) => {
        return isNil(row.LatencyPutTabletLogMs)
            ? EMPTY_DATA_PLACEHOLDER
            : formatToMs(row.LatencyPutTabletLogMs);
    },
    align: DataTable.RIGHT,
};

// Docs link is resolved on render, since uiFactory may be configured after this module is loaded
function AllocationUnitsHeader() {
    return (
        <TitleWithHelpMark
            header={STORAGE_GROUPS_COLUMNS_TITLES.AllocationUnits}
            note={columnsI18n('context_allocation-units-note')}
            docsLink={getDocsLink('distributedStorageChannel')}
        />
    );
}

const allocationUnitsColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.AllocationUnits,
    header: <AllocationUnitsHeader />,
    width: 160,
    render: ({row}) => {
        return isNil(row.AllocationUnits)
            ? EMPTY_DATA_PLACEHOLDER
            : formatNumber(row.AllocationUnits);
    },
    align: DataTable.RIGHT,
};

const groupSizeInUnitsColumn: StorageGroupsColumn = {
    name: STORAGE_GROUPS_COLUMNS_IDS.GroupSizeInUnits,
    header: (
        <TitleWithHelpMark
            header={STORAGE_GROUPS_COLUMNS_TITLES.GroupSizeInUnits}
            note={CAPACITY_CONFIGURATION_HELP_TEXT.GroupSizeInUnits}
        />
    ),
    width: 160,
    render: ({row}) => formatCapacityUnitCount(row.GroupSizeInUnits),
    align: DataTable.RIGHT,
    sortable: false,
};

const getVDisksColumn = (data?: GetStorageColumnsData): StorageGroupsColumn => {
    return {
        name: STORAGE_GROUPS_COLUMNS_IDS.VDisks,
        header: STORAGE_GROUPS_COLUMNS_TITLES.VDisks,
        className: b('vdisks-column'),
        render: ({row}) => (
            <VDisks
                vDisks={row.VDisks}
                viewContext={data?.viewContext}
                erasure={row.ErasureSpecies}
                withIcon
            />
        ),
        align: DataTable.CENTER,
        width: 475, // usually 8-9 vdisks, this width corresponds to 8 vdisks, column is expanded if more
        resizeable: false,
        sortable: false,
    };
};

const getDisksColumnHeader = (vDisksContainerWidth: number) => {
    return (
        <div
            className={b('disks-column-header')}
            style={
                {
                    '--storage-groups-vdisks-width': `${vDisksContainerWidth}px`,
                } as React.CSSProperties
            }
        >
            <span>{STORAGE_GROUPS_DISKS_COLUMN_TITLES.VDisks}</span>
            <span>{STORAGE_GROUPS_DISKS_COLUMN_TITLES.PDisks}</span>
        </div>
    );
};

const getDisksColumn = (data?: GetStorageColumnsData): StorageGroupsColumn => {
    const vDisksContainerWidth = data?.isAllVDisksLayout
        ? getAllVDisksContainerWidth()
        : VDISKS_CONTAINER_WIDTH;
    const pDisksContainerWidthExpansion = data?.isAllPDisksLayout
        ? getAllPDisksContainerWidthExpansion()
        : 0;

    return {
        name: STORAGE_GROUPS_COLUMNS_IDS.VDisksPDisks,
        header: getDisksColumnHeader(vDisksContainerWidth),
        className: b('disks-column'),
        render: ({row}) => (
            <Disks
                vDisks={row.VDisks}
                viewContext={data?.viewContext}
                erasure={row.ErasureSpecies}
                withIcon
                isAllVDisksLayout={data?.isAllVDisksLayout}
            />
        ),
        align: DataTable.LEFT,
        width:
            DISKS_COLUMN_WIDTH +
            (vDisksContainerWidth - VDISKS_CONTAINER_WIDTH) +
            pDisksContainerWidthExpansion,
        resizeable: false,
        sortable: false,
    };
};

export function getStorageTopGroupsColumns(capacityMetricsEnabled = false): StorageGroupsColumn[] {
    if (!capacityMetricsEnabled) {
        return [groupIdColumn, typeColumn, erasureColumn, usageColumn, usedColumn, limitColumn];
    }

    return [
        groupIdColumn,
        typeColumn,
        erasureColumn,
        getVDiskSlotUsageColumn<PreparedStorageGroup>(),
        getCapacityAlertColumn<PreparedStorageGroup>(),
        groupSizeInUnitsColumn,
        usedColumn,
        limitColumn,
    ];
}

export const getStorageGroupsColumns: StorageColumnsGetter = (data) => {
    const columns = [
        groupIdColumn,
        poolNameColumn,
        typeColumn,
        erasureColumn,
        bridgeModeColumn,
        pileNameColumn,
        bridgeSyncStatusColumn,
        degradedColumn,
        stateColumn,
        usageColumn,
        diskSpaceUsageColumn,
        usedColumn,
        limitColumn,
        usedSpaceFlagColumn,
        readColumn,
        writeColumn,
        latencyColumn,
        allocationUnitsColumn,
        getVDisksColumn(data),
        getDisksColumn(data),
        getPDiskUsageColumn<PreparedStorageGroup>(),
        getVDiskSlotUsageColumn<PreparedStorageGroup>(),
        getVDiskRawUsageColumn<PreparedStorageGroup>(),
        getNormalizedOccupancyColumn<PreparedStorageGroup>(),
        getCapacityAlertColumn<PreparedStorageGroup>(),
    ];

    return columns.map((column) => ({
        ...column,
        sortable: isSortableStorageGroupsColumn(column.name, data?.bridgeModeSortingAvailable),
    }));
};

function GroupId({id}: {id: string | number}) {
    const getStorageGroupPath = useStorageGroupPath();
    return <EntityName name={String(id)} path={getStorageGroupPath(id)} hasClipboardButton />;
}

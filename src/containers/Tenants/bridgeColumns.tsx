import type React from 'react';

import {NodesRight} from '@gravity-ui/icons';
import type {Column} from '@gravity-ui/react-data-table';
import DataTable from '@gravity-ui/react-data-table';
import {Icon, Label} from '@gravity-ui/uikit';

import {getBridgeSyncStatusPresentation} from '../../components/BridgeSyncStatusLabel';
import type {TBridgeDatabaseSyncInfo} from '../../types/api/tenant';
import {EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';
import {parseOptionalNonNegativeNumber} from '../../utils/utils';

import {DatabaseBridgeSyncStatus} from './DatabaseBridgeSyncStatus';
import {DATABASES_COLUMNS_IDS, DATABASES_COLUMNS_TITLES} from './constants';
import {formatBridgeSyncEta, formatBridgeSyncRate, formatBridgeSyncRemaining} from './formatters';
import i18n from './i18n';
import type {DatabaseRow} from './types';

const MODE_MIN_WIDTH = 45;
const SYNC_STATUS_MIN_WIDTH = 60;

function getModeLabel({BridgeMode}: DatabaseRow) {
    if (BridgeMode === true) {
        const label = i18n('value_bridge');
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
    return BridgeMode === false ? i18n('value_non-bridge') : EMPTY_DATA_PLACEHOLDER;
}

function syncMetricColumn(
    name: keyof typeof DATABASES_COLUMNS_TITLES,
    field: 'SecondsLeft' | 'BytesRemaining' | 'BytesPerSecond',
    format: (sync?: TBridgeDatabaseSyncInfo) => React.ReactNode,
): Column<DatabaseRow> {
    return {
        name,
        header: DATABASES_COLUMNS_TITLES[name],
        width: 140,
        align: DataTable.RIGHT,
        defaultOrder: DataTable.DESCENDING,
        sortAccessor: ({BridgeSync}) => parseOptionalNonNegativeNumber(BridgeSync?.[field]),
        render: ({row}) => format(row.BridgeSync),
    };
}

export function getDatabaseBridgeColumns(syncMetricsAvailable: boolean): Column<DatabaseRow>[] {
    const columns: Column<DatabaseRow>[] = [
        {
            name: DATABASES_COLUMNS_IDS.BridgeMode,
            header: DATABASES_COLUMNS_TITLES.BridgeMode,
            width: 100,
            resizeMinWidth: MODE_MIN_WIDTH,
            customStyle: () => ({minWidth: MODE_MIN_WIDTH}),
            sortable: true,
            defaultOrder: DataTable.ASCENDING,
            sortAccessor: ({BridgeMode}) =>
                typeof BridgeMode === 'boolean' ? Number(!BridgeMode) : undefined,
            render: ({row}) => getModeLabel(row),
        },
        {
            name: DATABASES_COLUMNS_IDS.BridgeSyncStatus,
            header: DATABASES_COLUMNS_TITLES.BridgeSyncStatus,
            width: 150,
            resizeMinWidth: SYNC_STATUS_MIN_WIDTH,
            customStyle: () => ({minWidth: SYNC_STATUS_MIN_WIDTH}),
            sortable: true,
            defaultOrder: DataTable.ASCENDING,
            sortAccessor: ({BridgeSyncStatus}) =>
                getBridgeSyncStatusPresentation(BridgeSyncStatus)?.label(),
            render: ({row}) => (
                <DatabaseBridgeSyncStatus
                    status={row.BridgeSyncStatus}
                    databaseLink={row.Type === 'Serverless' ? undefined : row.link}
                    sync={row.BridgeSync}
                />
            ),
        },
    ];
    if (syncMetricsAvailable) {
        columns.push(
            syncMetricColumn(
                DATABASES_COLUMNS_IDS.BridgeSyncEta,
                'SecondsLeft',
                formatBridgeSyncEta,
            ),
            syncMetricColumn(
                DATABASES_COLUMNS_IDS.BridgeSyncRemaining,
                'BytesRemaining',
                formatBridgeSyncRemaining,
            ),
            syncMetricColumn(
                DATABASES_COLUMNS_IDS.BridgeSyncRate,
                'BytesPerSecond',
                formatBridgeSyncRate,
            ),
        );
    }
    return columns;
}

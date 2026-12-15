import {NodesRight} from '@gravity-ui/icons';
import type {Column} from '@gravity-ui/react-data-table';
import DataTable from '@gravity-ui/react-data-table';
import {Icon, Label} from '@gravity-ui/uikit';

import {getBridgeSyncStatusPresentation} from '../../components/BridgeSyncStatusLabel';
import {getTenantLink} from '../../components/TenantNameWrapper/utils';
import type {PreparedTenant} from '../../store/reducers/tenants/types';
import {EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';

import {DatabaseBridgeSyncStatus} from './DatabaseBridgeSyncStatus';
import {DATABASES_COLUMNS_IDS, DATABASES_COLUMNS_TITLES} from './constants';
import i18n from './i18n';

const MODE_MIN_WIDTH = 45;
const SYNC_STATUS_MIN_WIDTH = 60;

function getModeLabel({BridgeMode}: PreparedTenant) {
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

export function getDatabaseBridgeColumns(
    linkOptions: Parameters<typeof getTenantLink>[1],
): Column<PreparedTenant>[] {
    return [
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
                    databaseLink={
                        row.Type === 'Serverless' || !row.BridgeSync
                            ? undefined
                            : getTenantLink(row, linkOptions)
                    }
                    sync={row.BridgeSync}
                />
            ),
        },
    ];
}

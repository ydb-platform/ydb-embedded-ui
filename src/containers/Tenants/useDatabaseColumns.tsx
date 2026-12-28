import React from 'react';

import type {Column} from '@gravity-ui/react-data-table';
import DataTable from '@gravity-ui/react-data-table';
import type {LabelProps} from '@gravity-ui/uikit';
import {Button, Label} from '@gravity-ui/uikit';

import {PoolsGraph} from '../../components/PoolsGraph/PoolsGraph';
import {TenantNameWrapper} from '../../components/TenantNameWrapper/TenantNameWrapper';
import {TitleWithHelpMark} from '../../components/TitleWithHelpmark/TitleWithHelpmark';
import {
    useBridgeModeEnabled,
    useViewerTenantInfoHasBridgeFields,
} from '../../store/reducers/capabilities/hooks';
import type {AdditionalTenantsProps} from '../../types/additionalProps';
import {State} from '../../types/api/tenant';
import {formatBytes} from '../../utils/bytesParsers';
import {cn} from '../../utils/cn';
import {EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';
import {
    formatCPU,
    formatNumber,
    formatStorageValuesToGb,
} from '../../utils/dataFormatters/dataFormatters';
import {isNumeric, parseNonNegativeNumber} from '../../utils/utils';

import {getDatabaseBridgeColumns} from './bridgeColumns';
import {DATABASES_COLUMNS_IDS, DATABASES_COLUMNS_TITLES} from './constants';
import {renderOptionalNumber} from './formatters';
import i18n from './i18n';
import type {DatabaseListState, DatabaseRow} from './types';

const b = cn('tenants');

function formatDatabaseState(state?: State): string {
    if (!state) {
        return EMPTY_DATA_PLACEHOLDER;
    }

    // Map specific state values to user-friendly display names
    switch (state) {
        case State.STATE_UNSPECIFIED:
            return 'Unspecified';
        case State.PENDING_RESOURCES:
            return 'Pending';
        default:
            // For other states, use capitalized version (first letter uppercase, rest lowercase)
            return state.charAt(0).toUpperCase() + state.slice(1).toLowerCase();
    }
}

function databaseStateToLabelTheme(state?: State): LabelProps['theme'] {
    switch (state) {
        case 'CREATING':
        case 'CONFIGURING': {
            return 'info';
        }
        case 'RUNNING': {
            return 'success';
        }
        case 'REMOVING': {
            return 'danger';
        }
        case 'PENDING_RESOURCES': {
            return 'warning';
        }
        case 'STATE_UNSPECIFIED':
        default: {
            return 'unknown';
        }
    }
}

function getDatabaseDisplayName(row: DatabaseRow) {
    return row.isControlPlaneOnly
        ? row.controlPlaneName || row.Name || row.Id || EMPTY_DATA_PLACEHOLDER
        : row.controlPlaneName;
}

export interface ClusterTableOptions {
    clusterName?: string;
    additionalTenantsProps?: AdditionalTenantsProps;
    onShowShared: (name: string) => void;
}

export function useDatabaseColumns<T extends DatabaseRow = DatabaseRow>(
    openHealthcheck: DatabaseListState['openHealthcheck'],
    environmentName?: string,
    cluster?: ClusterTableOptions,
) {
    const {clusterName, additionalTenantsProps, onShowShared} = cluster ?? {};
    const bridgeModeEnabled = useBridgeModeEnabled();
    const tenantInfoHasBridgeFields = useViewerTenantInfoHasBridgeFields();
    const bridgeColumnsAvailable = bridgeModeEnabled && tenantInfoHasBridgeFields;

    return React.useMemo(() => {
        const columns: Column<T>[] = [
            {
                name: DATABASES_COLUMNS_IDS.Name,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.Name],
                sortAccessor: getDatabaseDisplayName,
                render: ({row}) =>
                    row.isControlPlaneOnly || !row.link ? (
                        <span>{getDatabaseDisplayName(row)}</span>
                    ) : (
                        <TenantNameWrapper
                            tenant={row}
                            clusterName={clusterName}
                            additionalTenantsProps={additionalTenantsProps}
                            externalLink={Boolean(environmentName)}
                            link={row.link}
                            onStatusClick={
                                row.canOpenHealthcheck ? () => openHealthcheck(row) : undefined
                            }
                        />
                    ),
                width: 440,
                resizeMinWidth: 200,
                sortable: true,
                defaultOrder: DataTable.DESCENDING,
            },
            {
                name: DATABASES_COLUMNS_IDS.Type,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.Type],
                width: 200,
                resizeMinWidth: 150,
                render: ({row}) => {
                    if (!onShowShared || row.Type !== 'Serverless' || row.isControlPlaneOnly) {
                        return row.Type;
                    }

                    return (
                        <div className={b('type')}>
                            <span className={b('type-value')}>{row.Type}</span>
                            <Button
                                className={b('type-button')}
                                onClick={() => onShowShared(row.sharedTenantName || '')}
                            >
                                Show shared
                            </Button>
                        </div>
                    );
                },
            },
            {
                name: DATABASES_COLUMNS_IDS.State,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.State],
                width: 150,
                sortAccessor: (row) => row.transitionStatus ?? row.State,
                render: ({row}) => {
                    if (row.transitionStatus === 'PROVISIONING') {
                        return (
                            <Label theme="info" loading>
                                {i18n('value_provisioning')}
                            </Label>
                        );
                    }
                    if (row.transitionStatus === 'DELETING') {
                        return (
                            <Label theme="danger" loading>
                                {i18n('value_deleting')}
                            </Label>
                        );
                    }
                    const state = formatDatabaseState(row.State);
                    return (
                        <Label
                            theme={databaseStateToLabelTheme(row.State)}
                            width="auto"
                            title={state}
                        >
                            {state}
                        </Label>
                    );
                },
            },
            ...(bridgeColumnsAvailable ? getDatabaseBridgeColumns<T>() : []),
            {
                name: DATABASES_COLUMNS_IDS.CPU,
                header: (
                    <TitleWithHelpMark
                        header={DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.CPU]}
                        note={i18n('context_cpu-used')}
                    />
                ),
                width: 140,
                sortAccessor: (row) => parseNonNegativeNumber(row.CoresUsed),
                render: ({row}) =>
                    renderOptionalNumber(row.CoresUsed, (cores) => formatCPU(cores * 1_000_000)),
                align: DataTable.RIGHT,
                defaultOrder: DataTable.DESCENDING,
            },
            {
                name: DATABASES_COLUMNS_IDS.Memory,
                header: (
                    <TitleWithHelpMark
                        header={DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.Memory]}
                        note={i18n('context_memory-used')}
                    />
                ),
                width: 165,
                sortAccessor: (row) => parseNonNegativeNumber(row.MemoryUsed),
                render: ({row}) => renderOptionalNumber(row.MemoryUsed, formatStorageValuesToGb),
                align: DataTable.RIGHT,
                defaultOrder: DataTable.DESCENDING,
            },
            {
                name: DATABASES_COLUMNS_IDS.Storage,
                header: (
                    <TitleWithHelpMark
                        header={DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.Storage]}
                        note={i18n('context_storage-used')}
                    />
                ),
                width: 135,
                sortAccessor: (row) => parseNonNegativeNumber(row.StorageAllocatedSize),
                render: ({row}) =>
                    renderOptionalNumber(row.StorageAllocatedSize, formatStorageValuesToGb),
                align: DataTable.RIGHT,
                defaultOrder: DataTable.DESCENDING,
            },
        ];

        columns.push({
            name: DATABASES_COLUMNS_IDS.Network,
            header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.Network],
            width: 120,
            align: DataTable.RIGHT,
            defaultOrder: DataTable.DESCENDING,
            sortAccessor: ({NetworkWriteThroughput = 0}) => Number(NetworkWriteThroughput),
            render: ({row}) => {
                const {NetworkWriteThroughput} = row;

                if (!isNumeric(NetworkWriteThroughput)) {
                    return EMPTY_DATA_PLACEHOLDER;
                }

                return formatBytes({
                    value: NetworkWriteThroughput,
                    size: 'mb',
                    withSpeedLabel: true,
                    precision: 2,
                });
            },
        });

        columns.push(
            {
                name: DATABASES_COLUMNS_IDS.NodesCount,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.NodesCount],
                width: 100,
                sortAccessor: (row) => parseNonNegativeNumber(row.NodeIds?.length),
                render: ({row}) => renderOptionalNumber(row.NodeIds?.length, formatNumber),
                align: DataTable.RIGHT,
                defaultOrder: DataTable.DESCENDING,
            },
            {
                name: DATABASES_COLUMNS_IDS.GroupsCount,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.GroupsCount],
                width: 100,
                sortAccessor: (row) => parseNonNegativeNumber(row.StorageGroups),
                render: ({row}) => renderOptionalNumber(row.StorageGroups, formatNumber),
                align: DataTable.RIGHT,
                defaultOrder: DataTable.DESCENDING,
            },
        );

        if (onShowShared) {
            columns.push({
                name: DATABASES_COLUMNS_IDS.PoolStats,
                header: DATABASES_COLUMNS_TITLES[DATABASES_COLUMNS_IDS.PoolStats],
                width: 100,
                resizeMinWidth: 60,
                sortAccessor: ({PoolStats = []}) =>
                    PoolStats.reduce((acc, item) => acc + (item.Usage || 0), 0),
                defaultOrder: DataTable.DESCENDING,
                align: DataTable.LEFT,
                render: ({row}) =>
                    row.isControlPlaneOnly ? (
                        EMPTY_DATA_PLACEHOLDER
                    ) : (
                        <PoolsGraph pools={row.PoolStats} />
                    ),
            });
        }

        return columns;
    }, [
        bridgeColumnsAvailable,
        clusterName,
        additionalTenantsProps,
        environmentName,
        onShowShared,
        openHealthcheck,
    ]);
}

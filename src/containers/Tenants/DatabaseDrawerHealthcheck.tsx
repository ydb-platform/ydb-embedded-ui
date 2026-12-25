import React from 'react';

import {disableFullscreen} from '../../store/reducers/fullscreen';
import {selectAllHealthcheckInfo} from '../../store/reducers/healthcheckInfo/healthcheckInfo';
import {useTypedDispatch, useTypedSelector} from '../../utils/hooks';
import {Healthcheck} from '../Tenant/Healthcheck/Healthcheck';
import {HealthcheckDrawer} from '../Tenant/Healthcheck/components/HealthcheckDrawer';
import {getDatabaseHealthcheckAssistantTarget} from '../Tenant/Healthcheck/utils';
import tenantI18n from '../Tenant/i18n';
import {useTenantQueryParams} from '../Tenant/useTenantQueryParams';

import type {DatabaseListState, DatabaseRow} from './types';

interface HealthcheckSelection {
    cluster?: string;
    path?: string;
    ids: ReadonlySet<string>;
}

function getHealthcheckSelection(
    {Cluster, Id, KnownIds, ControlPlane, Name}: DatabaseRow,
    previous?: HealthcheckSelection,
): HealthcheckSelection {
    // Preserve IDs confirmed by a unique match even when Meta later omits KnownIds.
    const ids = new Set(previous?.ids);
    for (const id of [Id, ControlPlane?.id, ...(KnownIds ?? [])]) {
        if (id) {
            ids.add(id);
        }
    }
    return previous && ids.size === previous.ids.size
        ? previous
        : {cluster: Cluster, path: Name, ids};
}

function findHealthcheckRow(rows: DatabaseRow[], {cluster, path, ids}: HealthcheckSelection) {
    const matchesId = (id?: string) => Boolean(id && ids.has(id));
    let match: DatabaseRow | undefined;
    for (const row of rows) {
        if (!row.canOpenHealthcheck || row.Cluster !== cluster) {
            continue;
        }
        // A path may be reused after deletion. Only use it when neither row has IDs.
        const matches = ids.size
            ? matchesId(row.Id) || matchesId(row.ControlPlane?.id) || row.KnownIds?.some(matchesId)
            : row.Name === path && !row.Id && !row.ControlPlane?.id && !row.KnownIds?.some(Boolean);
        if (matches) {
            if (match) {
                return undefined;
            }
            match = row;
        }
    }
    return match;
}

// A path may be reassigned to another database while the first report is still cached.
function getHealthcheckCacheId(row?: DatabaseRow) {
    if (!row?.Name || row.link?.database !== row.Name) {
        return undefined;
    }
    return row.ControlPlane?.id || row.Id || row.KnownIds?.find(Boolean);
}

interface DatabaseDrawerHealthcheckProps {
    children: (openHealthcheck: DatabaseListState['openHealthcheck']) => React.ReactNode;
    rows: DatabaseRow[];
    clusterName?: string;
    environmentName?: string;
}

export function DatabaseDrawerHealthcheck({
    children,
    clusterName,
    environmentName,
    rows,
}: DatabaseDrawerHealthcheckProps) {
    const dispatch = useTypedDispatch();
    const [selection, setSelection] = React.useState<HealthcheckSelection>();
    const {handleIssuesFilterChange, handleHealthcheckViewChange} = useTenantQueryParams();

    // Resolve against the unfiltered list so a search cannot hide the selected database.
    const selectedTenant = React.useMemo(
        () => (selection ? findHealthcheckRow(rows, selection) : undefined),
        [rows, selection],
    );
    const database = selectedTenant?.link?.database ?? '';
    const databaseName = selectedTenant?.Name ?? '';
    const selectedClusterName = clusterName ?? selectedTenant?.Cluster;
    const databaseType = selectedTenant?.Type;
    const databaseId = getHealthcheckCacheId(selectedTenant);

    const healthcheckData = useTypedSelector((state) =>
        selectAllHealthcheckInfo(state, database, selectedClusterName, environmentName, databaseId),
    );

    const openHealthcheck = React.useCallback((row: DatabaseRow) => {
        if (row.canOpenHealthcheck && row.link?.database) {
            setSelection(getHealthcheckSelection(row));
        }
    }, []);

    const handleCloseDrawer = React.useCallback(() => {
        // Drawer also calls onClose when the list unmounts, even if it wasn't open.
        if (!selection) {
            return;
        }
        dispatch(disableFullscreen());
        setSelection(undefined);
        handleIssuesFilterChange(undefined);
        handleHealthcheckViewChange(undefined);
    }, [selection, dispatch, handleHealthcheckViewChange, handleIssuesFilterChange]);

    React.useEffect(() => {
        if (!selection) {
            return;
        }
        if (!selectedTenant) {
            handleCloseDrawer();
            return;
        }

        const next = getHealthcheckSelection(selectedTenant, selection);
        if (next !== selection) {
            setSelection(next);
        }
    }, [selection, selectedTenant, handleCloseDrawer]);

    const renderDrawerContent = React.useCallback(() => {
        if (!database) {
            return null;
        }

        return (
            <Healthcheck
                database={database}
                clusterName={selectedClusterName}
                databaseType={databaseType}
                databaseId={databaseId}
                environmentName={environmentName}
            />
        );
    }, [database, databaseType, selectedClusterName, environmentName, databaseId]);

    const title = `${tenantI18n('title_healthcheck-dashboard')}${
        databaseName ? `: ${databaseName}` : ''
    }`;

    return (
        <HealthcheckDrawer
            target={
                database
                    ? getDatabaseHealthcheckAssistantTarget({
                          database,
                          clusterName: selectedClusterName,
                          environmentName,
                          scope: 'database',
                      })
                    : undefined
            }
            isDrawerVisible={Boolean(database)}
            onCloseDrawer={handleCloseDrawer}
            renderDrawerContent={renderDrawerContent}
            drawerId="database-list-healthcheck-details"
            storageKey="database-list-healthcheck-details-drawer-width"
            title={title}
            status={healthcheckData?.self_check_result}
            healthcheckData={healthcheckData}
            downloadFilePrefix={`${databaseName || database}-healthcheck`}
            downloadTooltip={tenantI18n('action_download-healthcheck')}
            isDownloadDisabled={!healthcheckData}
        >
            {children(openHealthcheck)}
        </HealthcheckDrawer>
    );
}

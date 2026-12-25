import React from 'react';

import {disableFullscreen} from '../../store/reducers/fullscreen';
import {
    selectAllHealthcheckInfo,
    selectCheckStatus,
} from '../../store/reducers/healthcheckInfo/healthcheckInfo';
import {useTypedDispatch, useTypedSelector} from '../../utils/hooks';
import {Healthcheck} from '../Tenant/Healthcheck/Healthcheck';
import {HealthcheckDrawer} from '../Tenant/Healthcheck/components/HealthcheckDrawer';
import {getDatabaseHealthcheckAssistantTarget} from '../Tenant/Healthcheck/utils';
import tenantI18n from '../Tenant/i18n';
import {useTenantQueryParams} from '../Tenant/useTenantQueryParams';

import type {DatabaseListState, DatabaseRow} from './types';

function getHealthcheckSelection({Cluster, Id, KnownIds, ControlPlane, Name}: DatabaseRow) {
    // Meta can move the Viewer ID between Id and KnownIds on a partial response.
    const ids = new Set([Id, ControlPlane?.id, ...(KnownIds ?? [])].filter(Boolean));
    return {cluster: Cluster, path: Name, ids};
}

function findHealthcheckRow(
    rows: DatabaseRow[],
    {cluster, path, ids}: ReturnType<typeof getHealthcheckSelection>,
) {
    const matchesId = (id?: string) => ids.has(id);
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

interface DatabaseDrawerHealthcheckProps {
    children: (openHealthcheck: DatabaseListState['openHealthcheck']) => React.ReactNode;
    rows: DatabaseRow[];
    clusterName?: string;
}

export function DatabaseDrawerHealthcheck({
    children,
    clusterName,
    rows,
}: DatabaseDrawerHealthcheckProps) {
    const dispatch = useTypedDispatch();
    const [selection, setSelection] = React.useState<ReturnType<typeof getHealthcheckSelection>>();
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

    const healthcheckStatus = useTypedSelector((state) =>
        selectCheckStatus(state, database, selectedClusterName),
    );
    const healthcheckData = useTypedSelector((state) =>
        selectAllHealthcheckInfo(state, database, selectedClusterName),
    );

    const openHealthcheck = React.useCallback((row: DatabaseRow) => {
        if (row.canOpenHealthcheck && row.link?.database) {
            setSelection(getHealthcheckSelection(row));
        }
    }, []);

    const handleCloseDrawer = React.useCallback(() => {
        setSelection(undefined);
        handleIssuesFilterChange(undefined);
        handleHealthcheckViewChange(undefined);
    }, [handleHealthcheckViewChange, handleIssuesFilterChange]);

    React.useEffect(() => {
        if (selection && !selectedTenant) {
            // The drawer can disappear before the user exits fullscreen.
            dispatch(disableFullscreen());
            handleCloseDrawer();
        }
    }, [selection, selectedTenant, dispatch, handleCloseDrawer]);

    const renderDrawerContent = React.useCallback(() => {
        if (!database) {
            return null;
        }

        return (
            <Healthcheck
                database={database}
                clusterName={selectedClusterName}
                databaseType={databaseType}
            />
        );
    }, [database, databaseType, selectedClusterName]);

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
            status={healthcheckStatus}
            healthcheckData={healthcheckData}
            downloadFilePrefix={`${databaseName || database}-healthcheck`}
            downloadTooltip={tenantI18n('action_download-healthcheck')}
            isDownloadDisabled={!healthcheckData}
        >
            {children(openHealthcheck)}
        </HealthcheckDrawer>
    );
}

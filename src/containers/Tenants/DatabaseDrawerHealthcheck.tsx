import React from 'react';

import {nanoid} from '@reduxjs/toolkit';

import {disableFullscreen} from '../../store/reducers/fullscreen';
import {selectAllHealthcheckInfo} from '../../store/reducers/healthcheckInfo/healthcheckInfo';
import {useTypedDispatch, useTypedSelector} from '../../utils/hooks';
import {Healthcheck} from '../Tenant/Healthcheck/Healthcheck';
import {HealthcheckDrawer} from '../Tenant/Healthcheck/components/HealthcheckDrawer';
import {getDatabaseHealthcheckAssistantTarget} from '../Tenant/Healthcheck/utils';
import tenantI18n from '../Tenant/i18n';
import {useTenantQueryParams} from '../Tenant/useTenantQueryParams';

import type {HealthcheckSelection} from './healthcheckSelection';
import {findHealthcheckRow, getHealthcheckSelection} from './healthcheckSelection';
import type {DatabaseListState, DatabaseRow} from './types';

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
    const match = React.useMemo(
        () => (selection ? findHealthcheckRow(rows, selection) : undefined),
        [rows, selection],
    );
    const selectedTenant = match?.canOpenHealthcheck ? match : undefined;
    const database = selectedTenant?.link?.database ?? '';
    const databaseName = selectedTenant?.Name ?? '';
    const selectedClusterName = clusterName ?? selectedTenant?.Cluster;
    const databaseType = selectedTenant?.Type;
    // A previous refresh can still be running after we leave an address. Even
    // returning to the same address must start with an independent cache entry.
    const reportKey = React.useMemo(() => (database ? nanoid() : undefined), [database]);

    const healthcheckData = useTypedSelector((state) =>
        selectAllHealthcheckInfo(state, database, selectedClusterName, environmentName, reportKey),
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

        const next = getHealthcheckSelection(selectedTenant, rows, selection);
        if (next !== selection) {
            setSelection(next);
        }
    }, [selection, selectedTenant, rows, handleCloseDrawer]);

    const renderDrawerContent = React.useCallback(() => {
        if (!database) {
            return null;
        }

        return (
            <Healthcheck
                database={database}
                clusterName={selectedClusterName}
                databaseType={databaseType}
                reportKey={reportKey}
                environmentName={environmentName}
            />
        );
    }, [database, databaseType, selectedClusterName, environmentName, reportKey]);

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

import React from 'react';

import {
    selectAllHealthcheckInfo,
    selectCheckStatus,
} from '../../store/reducers/healthcheckInfo/healthcheckInfo';
import {useTypedSelector} from '../../utils/hooks';
import {Healthcheck} from '../Tenant/Healthcheck/Healthcheck';
import {HealthcheckDrawer} from '../Tenant/Healthcheck/components/HealthcheckDrawer';
import {getDatabaseHealthcheckAssistantTarget} from '../Tenant/Healthcheck/utils';
import tenantI18n from '../Tenant/i18n';
import {useTenantQueryParams} from '../Tenant/useTenantQueryParams';

import {getDatabaseRowKey} from './databaseRowKey';
import type {DatabaseListState, DatabaseRow} from './types';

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
    const [selectedKey, setSelectedKey] = React.useState<string>();
    const {handleIssuesFilterChange, handleHealthcheckViewChange} = useTenantQueryParams();

    // Resolve against the unfiltered list so a search cannot hide the selected database.
    const selectedTenant = React.useMemo(
        () =>
            selectedKey
                ? rows.find(
                      (row) => row.canOpenHealthcheck && getDatabaseRowKey(row) === selectedKey,
                  )
                : undefined,
        [rows, selectedKey],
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
            setSelectedKey(getDatabaseRowKey(row));
        }
    }, []);

    const handleCloseDrawer = React.useCallback(() => {
        setSelectedKey(undefined);
        handleIssuesFilterChange(undefined);
        handleHealthcheckViewChange(undefined);
    }, [handleHealthcheckViewChange, handleIssuesFilterChange]);

    React.useEffect(() => {
        if (selectedKey && !selectedTenant) {
            handleCloseDrawer();
        }
    }, [selectedKey, selectedTenant, handleCloseDrawer]);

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

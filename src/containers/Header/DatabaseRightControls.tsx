import React from 'react';

import type {PreparedTenant} from '../../store/reducers/tenants/types';
import type {AdditionalTenantsProps, ClusterLinkWithTitle} from '../../types/additionalProps';
import {CLUSTER_LINK_CONTEXT} from '../../utils/clusterLinks/clusterLinkConstants';

import {DeveloperUIControl} from './GlobalRightControls';
import {DBHeaderActionsMenu} from './HeaderActionsMenu';
import {MonitoringControl} from './MonitoringControl';

interface DatabaseRightControlsProps {
    database: string;
    clusterName?: string;
    databaseData?: PreparedTenant;
    isDatabaseDataLoading: boolean;
    isViewerUser?: boolean;
    prepareTenantBackend?: AdditionalTenantsProps['prepareTenantBackend'];
    showDeveloperUI: boolean;
    databaseLinks: ClusterLinkWithTitle[];
}

export function DatabaseRightControls({
    database,
    clusterName,
    databaseData,
    isDatabaseDataLoading,
    isViewerUser,
    prepareTenantBackend,
    showDeveloperUI,
    databaseLinks,
}: DatabaseRightControlsProps) {
    const monitoringDatabaseLink = React.useMemo(
        () => databaseLinks.find((link) => link.context === CLUSTER_LINK_CONTEXT.MONITORING),
        [databaseLinks],
    );

    const actionDatabaseLinks = React.useMemo(
        () => databaseLinks.filter((link) => link.context !== CLUSTER_LINK_CONTEXT.MONITORING),
        [databaseLinks],
    );

    return (
        <React.Fragment>
            {monitoringDatabaseLink ? <MonitoringControl link={monitoringDatabaseLink} /> : null}

            {showDeveloperUI ? <DeveloperUIControl /> : null}
            <DBHeaderActionsMenu
                database={database}
                clusterName={clusterName}
                databaseData={databaseData}
                isDatabaseDataLoading={isDatabaseDataLoading}
                isViewerUser={isViewerUser}
                prepareTenantBackend={prepareTenantBackend}
                databaseLinks={actionDatabaseLinks}
            />
        </React.Fragment>
    );
}

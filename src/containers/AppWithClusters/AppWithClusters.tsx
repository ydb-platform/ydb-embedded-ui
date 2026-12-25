import React from 'react';

import type {Store} from '@reduxjs/toolkit';
import type {History} from 'history';

import {uiFactory} from '../../uiFactory/uiFactory';
import {App, AppSlots} from '../App';
import type {YDBEmbeddedUISettings} from '../UserSettings/settings';

import {ExtendedCluster} from './ExtendedCluster/ExtendedCluster';

export interface AppWithClustersProps {
    store: Store;
    history: History;
    userSettings?: YDBEmbeddedUISettings;
    children?: React.ReactNode;
    appTitle?: string;
}

export function AppWithClusters({
    store,
    history,
    userSettings,
    appTitle,
    children,
}: AppWithClustersProps) {
    return (
        <App store={store} history={history} userSettings={userSettings} appTitle={appTitle}>
            <AppSlots.ClusterSlot>
                {({component}) => {
                    return (
                        <ExtendedCluster
                            component={component}
                            getLogsLink={uiFactory.getLogsLink}
                            getMonitoringLink={uiFactory.getMonitoringLink}
                            getMonitoringClusterLink={uiFactory.getMonitoringClusterLink}
                            getDatabaseLinks={uiFactory.getDatabaseLinks}
                            getClusterLinks={uiFactory.getClusterLinks}
                        />
                    );
                }}
            </AppSlots.ClusterSlot>
            {children}
        </App>
    );
}

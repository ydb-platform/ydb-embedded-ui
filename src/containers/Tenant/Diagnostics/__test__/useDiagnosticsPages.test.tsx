import {configureStore} from '@reduxjs/toolkit';
import {renderHook} from '@testing-library/react';
import {Provider} from 'react-redux';

import {
    useCapabilitiesLoaded,
    useConfigAvailable,
    useNewStorageViewEnabled,
    useStorageStatsAvailable,
    useTopicDataAvailable,
} from '../../../../store/reducers/capabilities/hooks';
import {useClusterBaseInfo} from '../../../../store/reducers/cluster/cluster';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../../store/reducers/tenant/constants';
import {useTenantBaseInfo} from '../../../../store/reducers/tenant/tenant';
import {EPathType} from '../../../../types/api/schema';
import {configureUIFactory, uiFactory} from '../../../../uiFactory/uiFactory';
import {useIsViewerUser, useUserPermissions} from '../../../../utils/hooks/useWhoami';
import {canShowTenantMonitoringTab} from '../../../../utils/monitoringVisibility';
import {useControlPlaneOperationsAvailable} from '../../../Operations/useOperationsSource';
import {useDatabaseRuntimeState} from '../../DatabaseAvailability/useDatabaseAvailability';
import {useDiagnosticsPages} from '../useDiagnosticsPages';

jest.mock('../../DatabaseAvailability/useDatabaseAvailability', () => ({
    useDatabaseRuntimeState: jest.fn(),
}));
jest.mock('../../../Operations/useOperationsSource', () => ({
    useControlPlaneOperationsAvailable: jest.fn(),
}));

jest.mock('../../../../store/reducers/capabilities/hooks', () => ({
    useCapabilitiesLoaded: jest.fn(),
    useConfigAvailable: jest.fn(),
    useNewStorageViewEnabled: jest.fn(),
    useStorageStatsAvailable: jest.fn(),
    useTopicDataAvailable: jest.fn(),
}));

jest.mock('../../../../store/reducers/cluster/cluster', () => ({
    useClusterBaseInfo: jest.fn(),
}));

jest.mock('../../../../store/reducers/tenant/tenant', () => {
    const actual = jest.requireActual('../../../../store/reducers/tenant/tenant');

    return {
        ...actual,
        useTenantBaseInfo: jest.fn(),
    };
});

jest.mock('../../../../utils/hooks/useWhoami', () => ({
    useIsViewerUser: jest.fn(),
    useUserPermissions: jest.fn(),
}));

jest.mock('../../../../utils/monitoringVisibility', () => ({
    canShowTenantBackupsTab: jest.requireActual('../../../../utils/monitoringVisibility')
        .canShowTenantBackupsTab,
    canShowTenantMonitoringTab: jest.fn(),
}));

describe('useDiagnosticsPages', () => {
    const originalRenderBackups = uiFactory.renderBackups;
    const originalReplications = uiFactory.replications;
    const store = configureStore({reducer: () => ({})});
    const wrapper = ({children}: React.PropsWithChildren) => (
        <Provider store={store}>{children}</Provider>
    );

    function renderDiagnosticsHook<T>(callback: () => T) {
        return renderHook(callback, {wrapper});
    }

    afterEach(() => {
        configureUIFactory({
            renderBackups: originalRenderBackups,
            replications: originalReplications,
        });
    });

    beforeEach(() => {
        jest.clearAllMocks();

        (useCapabilitiesLoaded as jest.Mock).mockReturnValue(true);
        (useConfigAvailable as jest.Mock).mockReturnValue(true);
        (useNewStorageViewEnabled as jest.Mock).mockReturnValue(true);
        (useStorageStatsAvailable as jest.Mock).mockReturnValue(true);
        (useTopicDataAvailable as jest.Mock).mockReturnValue(true);
        (useClusterBaseInfo as jest.Mock).mockReturnValue({monitoring: {}});
        (useTenantBaseInfo as jest.Mock).mockReturnValue({
            controlPlane: true,
            databaseType: undefined,
        });
        (useIsViewerUser as jest.Mock).mockReturnValue(true);
        (canShowTenantMonitoringTab as jest.Mock).mockReturnValue(true);
        (useUserPermissions as jest.Mock).mockReturnValue(undefined);
        (useDatabaseRuntimeState as jest.Mock).mockReturnValue({coldStart: false});
        (useControlPlaneOperationsAvailable as jest.Mock).mockReturnValue(false);
    });

    test('a cold start keeps only the tabs served by the control plane', () => {
        const controlPlaneRecord = {availability: 'control-plane', ControlPlane: {id: 'db-id'}};
        const getTabConfig = jest.fn().mockReturnValue({});
        configureUIFactory({
            renderBackups: () => null,
            replications: {renderTabContent: () => null, getTabConfig},
        });
        (useTenantBaseInfo as jest.Mock).mockReturnValue({
            controlPlane: controlPlaneRecord.ControlPlane,
            databaseData: controlPlaneRecord,
        });
        (useDatabaseRuntimeState as jest.Mock).mockReturnValue({coldStart: true});
        const getPages = () =>
            renderDiagnosticsHook(() =>
                useDiagnosticsPages({
                    path: '/local',
                    database: '/local',
                    databaseFullPath: '/local',
                    databasePagesDisplay: 'database',
                }),
            ).result.current.map((page) => page.id);

        expect(getPages()).toEqual([
            TENANT_DIAGNOSTICS_TABS_IDS.database,
            TENANT_DIAGNOSTICS_TABS_IDS.monitoring,
            TENANT_DIAGNOSTICS_TABS_IDS.backups,
            TENANT_DIAGNOSTICS_TABS_IDS.replications,
        ]);
        // Replications get the control plane record: there is no runtime data to prepare
        expect(getTabConfig).toHaveBeenLastCalledWith(
            expect.anything(),
            '/local',
            controlPlaneRecord,
        );

        (useControlPlaneOperationsAvailable as jest.Mock).mockReturnValue(true);
        expect(getPages()).toContain(TENANT_DIAGNOSTICS_TABS_IDS.operations);
    });

    test.each(['Dedicated', 'Serverless'] as const)(
        'updates backups visibility when a control plane error changes for a %s database',
        (databaseType) => {
            configureUIFactory({renderBackups: () => null});
            (useTenantBaseInfo as jest.Mock).mockReturnValue({databaseType});
            const {result, rerender} = renderDiagnosticsHook(() =>
                useDiagnosticsPages({
                    path: '/local',
                    database: '/local',
                    databaseFullPath: '/local',
                    type: EPathType.EPathTypeSubDomain,
                    databasePagesDisplay: 'database',
                }),
            );
            expect(result.current.map((page) => page.id)).not.toContain(
                TENANT_DIAGNOSTICS_TABS_IDS.backups,
            );

            (useTenantBaseInfo as jest.Mock).mockReturnValue({
                databaseType,
                metaErrors: {control_plane: 'Control plane unavailable'},
            });
            rerender();
            expect(result.current.map((page) => page.id)).toContain(
                TENANT_DIAGNOSTICS_TABS_IDS.backups,
            );

            (useTenantBaseInfo as jest.Mock).mockReturnValue({
                databaseType,
                metaErrors: {viewer: 'Viewer unavailable'},
            });
            rerender();
            expect(result.current.map((page) => page.id)).not.toContain(
                TENANT_DIAGNOSTICS_TABS_IDS.backups,
            );
        },
    );

    test('hides backups without a renderer even when control plane has failed', () => {
        configureUIFactory({renderBackups: undefined});
        (useTenantBaseInfo as jest.Mock).mockReturnValue({
            metaErrors: {control_plane: 'Control plane unavailable'},
        });
        const {result} = renderDiagnosticsHook(() =>
            useDiagnosticsPages({
                path: '/local',
                database: '/local',
                databaseFullPath: '/local',
                type: EPathType.EPathTypeSubDomain,
                databasePagesDisplay: 'database',
            }),
        );

        expect(result.current.map((page) => page.id)).not.toContain(
            TENANT_DIAGNOSTICS_TABS_IDS.backups,
        );
    });

    test('hides storage usage tab when storage stats capability is unavailable', () => {
        (useCapabilitiesLoaded as jest.Mock).mockReturnValue(false);
        (useStorageStatsAvailable as jest.Mock).mockReturnValue(false);

        const {result} = renderDiagnosticsHook(() =>
            useDiagnosticsPages({
                path: '/local/table',
                database: '/local',
                databaseFullPath: '/local',
                type: EPathType.EPathTypeTable,
                databasePagesDisplay: 'diagnostics',
            }),
        );

        expect(result.current.map((page) => page.id)).not.toContain(
            TENANT_DIAGNOSTICS_TABS_IDS.storageUsage,
        );
    });

    test('hides storage usage tab when new storage view experiment is disabled', () => {
        (useNewStorageViewEnabled as jest.Mock).mockReturnValue(false);

        const {result} = renderDiagnosticsHook(() =>
            useDiagnosticsPages({
                path: '/local/table',
                database: '/local',
                databaseFullPath: '/local',
                type: EPathType.EPathTypeTable,
                databasePagesDisplay: 'diagnostics',
            }),
        );

        expect(result.current.map((page) => page.id)).not.toContain(
            TENANT_DIAGNOSTICS_TABS_IDS.storageUsage,
        );
    });

    test('configures Replications for the database page', () => {
        const badge = {text: 'New', size: 'xs', theme: 'info'} as const;
        const tabs = new Map([
            ['/one', {}],
            ['/two', {badge}],
        ]);
        configureUIFactory({
            replications: {
                renderTabContent: () => null,
                getTabConfig: (_state, database) => tabs.get(database),
            },
        });
        const {result, rerender} = renderHook(
            (database: string) =>
                useDiagnosticsPages({
                    database,
                    path: database,
                    databaseFullPath: database,
                    databasePagesDisplay: 'database',
                }),
            {initialProps: '/two', wrapper},
        );
        const replications = () =>
            result.current.find((tab) => tab.id === TENANT_DIAGNOSTICS_TABS_IDS.replications);
        expect(replications()?.badge).toEqual(badge);

        rerender('/hidden');
        expect(replications()).toBeUndefined();
        rerender('/one');
        expect(replications()).toBeDefined();
        expect(replications()?.badge).toBeUndefined();

        configureUIFactory({replications: undefined});
        rerender('/one');
        expect(replications()).toBeUndefined();
    });
});

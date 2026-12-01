import React from 'react';

import {Flex, Text} from '@gravity-ui/uikit';
import {Helmet} from 'react-helmet-async';

import {CopyableValue} from '../../../components/CopyableValue/CopyableValue';
import {DrawerContextProvider} from '../../../components/Drawer/DrawerContext';
import {Loader} from '../../../components/Loader/Loader';
import {selectDatabaseCapabilities} from '../../../store/reducers/capabilities/capabilities';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../store/reducers/tenant/constants';
import {setDiagnosticsTab, useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {AdditionalTenantsProps} from '../../../types/additionalProps';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useScrollPosition, useTypedDispatch, useTypedSelector} from '../../../utils/hooks';
import i18n from '../i18n';
import {useNavigationV2Enabled} from '../utils/useNavigationV2Enabled';

import type {DatabasePagesDisplay} from './DiagnosticsPages';
import {DiagnosticsTabs} from './DiagnosticsTabs/DiagnosticsTabs';
import {b} from './shared';
import {renderDiagnosticsTabContent} from './tabsContent';
import {useDiagnosticsPages} from './useDiagnosticsPages';

import './Diagnostics.scss';

interface DiagnosticsProps {
    path: string;
    database: string;
    databaseFullPath: string;
    type?: EPathType;
    subType?: EPathSubType;

    databasePagesDisplay?: DatabasePagesDisplay;
    additionalTenantProps?: AdditionalTenantsProps;
}

function Diagnostics({
    path,
    database,
    databaseFullPath,
    type,
    subType,
    databasePagesDisplay,
    additionalTenantProps,
}: DiagnosticsProps) {
    const containerRef = React.useRef<HTMLDivElement>(null);
    const dispatch = useTypedDispatch();
    const {diagnosticsTab = TENANT_DIAGNOSTICS_TABS_IDS.overview} = useTypedSelector(
        (state) => state.tenant,
    );

    const isV2NavigationEnabled = useNavigationV2Enabled();
    const capabilities = useTypedSelector(
        (state) => selectDatabaseCapabilities(state, database).data,
    );

    const {name, id, clusterName, controlPlane, matchedControlPlaneId, metaErrors, isLoading} =
        useTenantBaseInfo(database);
    const showDatabaseId = Boolean(id && (controlPlane || metaErrors?.control_plane));
    const waitingForReplications =
        diagnosticsTab === TENANT_DIAGNOSTICS_TABS_IDS.replications && isLoading;

    const pages = useDiagnosticsPages({
        path,
        database,
        databaseFullPath,
        type,
        subType,
        databasePagesDisplay,
        accessTitle: uiFactory.access?.getTabTitle?.({capabilities}),
        accessBadge: uiFactory.access?.getTabBadge?.({capabilities}),
    });

    const activeTab = React.useMemo(() => {
        if (waitingForReplications) {
            return undefined;
        }

        return pages.find((el) => el.id === diagnosticsTab) ?? pages[0];
    }, [diagnosticsTab, pages, waitingForReplications]);

    React.useEffect(() => {
        if (activeTab && activeTab.id !== diagnosticsTab) {
            dispatch(setDiagnosticsTab(activeTab.id));
        }
    }, [activeTab, diagnosticsTab, dispatch]);

    useScrollPosition(
        containerRef,
        `tenant-diagnostics-${database}-${activeTab?.id}`,
        activeTab?.id === TENANT_DIAGNOSTICS_TABS_IDS.overview,
    );

    if (!activeTab) {
        return waitingForReplications ? <Loader /> : null;
    }

    const renderTabContent = () => {
        return renderDiagnosticsTabContent({
            activeTabId: activeTab.id,
            type,
            database,
            databaseId: matchedControlPlaneId,
            clusterName,
            path,
            databaseFullPath,
            additionalTenantProps,
            scrollContainerRef: containerRef,
        });
    };

    const renderDBName = () => {
        if (isV2NavigationEnabled && databasePagesDisplay === 'database') {
            return (
                <Flex
                    alignItems="center"
                    gap={3}
                    wrap="wrap"
                    className={b('db-name')}
                    qa="database-header"
                >
                    <Text variant="header-1">{name}</Text>
                    {showDatabaseId && (
                        <CopyableValue copyText={id} fieldName={i18n('title_database')}>
                            <Text variant="header-1" color="hint">
                                {id}
                            </Text>
                        </CopyableValue>
                    )}
                </Flex>
            );
        }

        return null;
    };

    return (
        <div className={b()}>
            <Helmet>
                <title>{activeTab.title}</title>
            </Helmet>
            {renderDBName()}
            <DiagnosticsTabs activeTab={activeTab} tabs={pages} />
            <DrawerContextProvider>
                <div className={b('page-wrapper')} ref={containerRef}>
                    {renderTabContent()}
                </div>
            </DrawerContextProvider>
        </div>
    );
}

export default Diagnostics;

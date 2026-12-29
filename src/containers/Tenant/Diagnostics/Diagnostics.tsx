import React from 'react';

import {Flex, Text} from '@gravity-ui/uikit';
import {Helmet} from 'react-helmet-async';

import {CopyableValue} from '../../../components/CopyableValue/CopyableValue';
import {DrawerContextProvider} from '../../../components/Drawer/DrawerContext';
import {selectDatabaseCapabilities} from '../../../store/reducers/capabilities/capabilities';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../store/reducers/tenant/constants';
import {setDiagnosticsTab, useTenantBaseInfo} from '../../../store/reducers/tenant/tenant';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useScrollPosition, useTypedDispatch, useTypedSelector} from '../../../utils/hooks';
import {useClusterNameFromQuery} from '../../../utils/hooks/useDatabaseFromQuery';
import {useDatabaseRuntimeState} from '../DatabaseAvailability/useDatabaseAvailability';
import i18n from '../i18n';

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

    databasePagesDisplay: DatabasePagesDisplay;
}

function Diagnostics({
    path,
    database,
    databaseFullPath,
    type,
    subType,
    databasePagesDisplay,
}: DiagnosticsProps) {
    const containerRef = React.useRef<HTMLDivElement>(null);
    const clusterName = useClusterNameFromQuery();
    const dispatch = useTypedDispatch();
    const {diagnosticsTab = TENANT_DIAGNOSTICS_TABS_IDS.overview} = useTypedSelector(
        (state) => state.tenant,
    );

    const capabilities = useTypedSelector(
        (state) => selectDatabaseCapabilities(state, database).data,
    );

    const {name, id, controlPlane, metaErrors} = useTenantBaseInfo(database);
    const showDatabaseId = Boolean(id && (controlPlane || metaErrors?.control_plane));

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

    const activeTab = pages.find((page) => page.id === diagnosticsTab) ?? pages[0];

    // At a cold start the requested tab may be hidden; it is kept in the URL and opens
    // once the runtime responds.
    const {coldStart} = useDatabaseRuntimeState();
    // Resolving a database ID changes the describe request. Keep the requested tab
    // until the new response identifies the schema object.
    const hasObjectMonitoringRenderer =
        (diagnosticsTab === TENANT_DIAGNOSTICS_TABS_IDS.topicMonitoring &&
            Boolean(uiFactory.renderMonitoring?.topic)) ||
        (diagnosticsTab === TENANT_DIAGNOSTICS_TABS_IDS.streamingQueryMonitoring &&
            Boolean(uiFactory.renderMonitoring?.streamingQuery));
    const waitingForType = hasObjectMonitoringRenderer && path !== databaseFullPath && !type;
    React.useEffect(() => {
        if (!coldStart && !waitingForType && activeTab && activeTab.id !== diagnosticsTab) {
            dispatch(setDiagnosticsTab(activeTab.id));
        }
    }, [activeTab, coldStart, waitingForType, diagnosticsTab, dispatch]);

    const renderTabContent = () => {
        return renderDiagnosticsTabContent({
            activeTabId: activeTab.id,
            clusterName,
            type,
            database,
            path,
            databaseFullPath,
            scrollContainerRef: containerRef,
        });
    };

    useScrollPosition(
        containerRef,
        `tenant-diagnostics-${database}-${activeTab?.id}`,
        activeTab?.id === TENANT_DIAGNOSTICS_TABS_IDS.overview,
    );

    const renderDBName = () => {
        if (databasePagesDisplay === 'database') {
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
            {activeTab ? (
                <Helmet>
                    <title>{activeTab.title}</title>
                </Helmet>
            ) : null}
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

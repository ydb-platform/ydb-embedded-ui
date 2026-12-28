import React from 'react';

import {Helmet} from 'react-helmet-async';
import {Redirect, useLocation} from 'react-router-dom';

import {DrawerContextProvider} from '../../components/Drawer/DrawerContext';
import {LoaderWrapper} from '../../components/LoaderWrapper/LoaderWrapper';
import SplitPane from '../../components/SplitPane';
import {useViewerNodesHandlerHasNetworkStats} from '../../store/reducers/capabilities/hooks';
import {useClusterWithProxy} from '../../store/reducers/cluster/cluster';
import {setHeaderBreadcrumbs} from '../../store/reducers/header/header';
import {useGetOverviewQuery} from '../../store/reducers/overview/overview';
import {useCachedSchemaObject} from '../../store/reducers/schema/schema';
import {resolveDatabasePath} from '../../store/reducers/tenant/availability';
import {
    TENANT_DIAGNOSTICS_TABS_IDS,
    TENANT_PAGE,
    TENANT_PAGES_IDS,
} from '../../store/reducers/tenant/constants';
import {useTenantBaseInfo} from '../../store/reducers/tenant/tenant';
import type {AdditionalTenantsProps} from '../../types/additionalProps';
import {useDatabaseAccessErrorCheck} from '../../uiFactory/useDatabaseAccessErrorCheck';
import {cn} from '../../utils/cn';
import {DEFAULT_IS_TENANT_SUMMARY_COLLAPSED, DEFAULT_SIZE_TENANT_KEY} from '../../utils/constants';
import {useTypedDispatch} from '../../utils/hooks';
import {useSetting} from '../../utils/hooks/useSetting';
import {isAccessError} from '../../utils/response';
import {useAppTitle} from '../App/AppTitleContext';

import Diagnostics from './Diagnostics/Diagnostics';
import ObjectGeneral from './ObjectGeneral/ObjectGeneral';
import {ObjectSummary} from './ObjectSummary/ObjectSummary';
import {TreeKeyProvider} from './ObjectSummary/UpdateTreeContext';
import {TenantAccessError} from './TenantAccessError';
import {TenantContextProvider} from './TenantContext';
import {TenantDrawerWrapper} from './TenantDrawerWrappers';
import {useTenantPage} from './TenantNavigation/useTenantNavigation';
import {TenantTabsGroups} from './TenantPages';
import i18n from './i18n';
import {useTenantQueryParams} from './useTenantQueryParams';
import {getDocumentTableTypeLabel} from './utils';
import {
    PaneVisibilityActionTypes,
    paneVisibilityToggleReducer,
} from './utils/paneVisibilityToggleHelpers';

import './Tenant.scss';

const b = cn('tenant-page');

interface TenantProps {
    /** @deprecated Database links are provided by the header via uiFactory. */
    additionalTenantProps?: AdditionalTenantsProps;
}

export function Tenant(_props: TenantProps) {
    const useMetaProxy = useClusterWithProxy();
    const hasNetworkStats = useViewerNodesHandlerHasNetworkStats();
    const location = useLocation();

    const {database, schema} = useTenantQueryParams();
    if (!database) {
        throw new Error('Tenant name is not defined');
    }

    const {name, path: databasePath, scope, databaseData, error} = useTenantBaseInfo(database);

    const previousTenant = React.useRef<string>();
    React.useEffect(() => {
        if (previousTenant.current !== database) {
            const register = async () => {
                const {registerYQLCompletionItemProvider} = await import(
                    '../../utils/monaco/yql/yql.completionItemProvider'
                );
                registerYQLCompletionItemProvider(database);
            };
            register().catch(console.error);
            previousTenant.current = database;
        }
    }, [database]);

    const checkDatabaseAccessError = useDatabaseAccessErrorCheck(database);
    const showBlockingError = isAccessError(error) || checkDatabaseAccessError?.(error);
    const [shownDatabase, setShownDatabase] = React.useState<{scope: string; path: string}>();
    const waitingForMetadata = !databaseData && !error;
    const sameDatabase = shownDatabase?.scope === scope;
    const initialLoading = waitingForMetadata && !sameDatabase;

    const databaseFullPath =
        (waitingForMetadata && sameDatabase ? shownDatabase.path : databasePath) ?? '';
    if (initialLoading || showBlockingError) {
        if (shownDatabase) {
            setShownDatabase(undefined);
        }
    } else if (!sameDatabase || shownDatabase.path !== databaseFullPath) {
        setShownDatabase({scope, path: databaseFullPath});
    }

    // The name is shown to the user. Requests, extensions and drawers get the canonical path,
    // which stays empty when a control plane record has a display name only.
    const databaseName = name ?? '';

    // Without the runtime only the database itself is shown, see `useTenantPage`. The selected
    // object stays in the context: drawers must never get the database instead of it.
    const path = schema ?? databaseFullPath;

    const dispatch = useTypedDispatch();
    React.useEffect(() => {
        dispatch(setHeaderBreadcrumbs('tenant', {databaseName, database}));
    }, [databaseName, database, dispatch]);

    const databaseAccessPath = resolveDatabasePath(database, databaseFullPath);

    const {tenantPage, coldStart} = useTenantPage();
    const title = (coldStart ? databaseName : path) || i18n('title_database');
    const {appTitle} = useAppTitle();

    const renderContent = () => {
        if (tenantPage === TENANT_PAGES_IDS.database) {
            return (
                <div className={b('main')}>
                    <Diagnostics
                        database={database}
                        path={databaseFullPath}
                        databaseFullPath={databaseFullPath}
                        databasePagesDisplay="database"
                    />
                </div>
            );
        }

        // Only /viewer/nodes can scope Network to an object. /viewer/netinfo always uses the root.
        if (
            tenantPage === TENANT_PAGES_IDS.diagnostics &&
            (!hasNetworkStats || schema === databaseFullPath)
        ) {
            const params = new URLSearchParams(location.search);
            if (
                params.get(TenantTabsGroups.diagnosticsTab) === TENANT_DIAGNOSTICS_TABS_IDS.network
            ) {
                params.set(TENANT_PAGE, TENANT_PAGES_IDS.database);
                return <Redirect to={{...location, search: params.toString()}} />;
            }
        }

        return (
            <TreePagesContent
                path={path}
                database={database}
                databaseName={databaseFullPath}
                useMetaProxy={useMetaProxy}
            />
        );
    };

    return (
        <div className={b()}>
            <Helmet
                defaultTitle={`${title} — ${appTitle}`}
                titleTemplate={`%s — ${title} — ${appTitle}`}
            />
            <LoaderWrapper loading={initialLoading}>
                <DrawerContextProvider>
                    <TenantAccessError
                        error={showBlockingError ? error : undefined}
                        source="database"
                        database={database}
                        path={databaseAccessPath}
                        databaseFullPath={databaseAccessPath}
                    >
                        <TenantContextProvider
                            database={database}
                            path={path}
                            databaseFullPath={databaseFullPath}
                        >
                            <TenantDrawerWrapper>{renderContent()}</TenantDrawerWrapper>
                        </TenantContextProvider>
                    </TenantAccessError>
                </DrawerContextProvider>
            </LoaderWrapper>
        </div>
    );
}

function TreePagesContent({
    path,
    database,
    databaseName,
    useMetaProxy,
}: {
    path: string;
    database: string;
    databaseName: string;
    useMetaProxy?: boolean;
}) {
    const {
        currentData: currentItem,
        error,
        isLoading,
    } = useGetOverviewQuery({
        path,
        database,
        databaseFullPath: databaseName,
        useMetaProxy,
    });

    const [isSummaryCollapsed, setIsSummaryCollapsed] = useSetting<boolean>(
        DEFAULT_IS_TENANT_SUMMARY_COLLAPSED,
        false,
    );
    const [summaryVisibilityState, dispatchSummaryVisibilityAction] = React.useReducer(
        paneVisibilityToggleReducer,
        undefined,
        () => ({
            triggerExpand: false,
            triggerCollapse: false,
            collapsed: isSummaryCollapsed,
        }),
    );

    const onCollapseSummaryHandler = () => {
        setIsSummaryCollapsed(true);
        dispatchSummaryVisibilityAction(PaneVisibilityActionTypes.triggerCollapse);
    };
    const onExpandSummaryHandler = () => {
        setIsSummaryCollapsed(false);
        dispatchSummaryVisibilityAction(PaneVisibilityActionTypes.triggerExpand);
    };

    const onSplitStartDragAdditional = () => {
        setIsSummaryCollapsed(false);
        dispatchSummaryVisibilityAction(PaneVisibilityActionTypes.clear);
    };

    // Prevent loader when changing schema objects
    // Query is called here to check user rights
    // Once they are checked, we can show content
    const [initialLoading, setInitialLoading] = React.useState(true);
    React.useEffect(() => {
        if (!isLoading) {
            setInitialLoading(false);
        }
    }, [isLoading]);

    const preloadedData = useCachedSchemaObject({
        path,
        database,
        databaseFullPath: databaseName,
        useMetaProxy,
    });

    const accessError = isAccessError(error) ? error : undefined;

    // Use preloaded data if there is no current item data yet
    const currentPathType =
        currentItem?.PathDescription?.Self?.PathType ??
        preloadedData?.PathDescription?.Self?.PathType;
    const currentPathSubType =
        currentItem?.PathDescription?.Self?.PathSubType ??
        preloadedData?.PathDescription?.Self?.PathSubType;

    return (
        <LoaderWrapper loading={initialLoading}>
            <TenantAccessError
                error={path === databaseName ? accessError : undefined}
                source="schema-tree"
                database={database}
                databaseFullPath={databaseName}
                path={databaseName}
            >
                <TreeKeyProvider>
                    <SplitPane
                        defaultSizePaneKey={DEFAULT_SIZE_TENANT_KEY}
                        defaultSizes={[25, 75]}
                        triggerCollapse={summaryVisibilityState.triggerCollapse}
                        triggerExpand={summaryVisibilityState.triggerExpand}
                        minSize={[36, 200]}
                        onSplitStartDragAdditional={onSplitStartDragAdditional}
                    >
                        <ObjectSummary
                            type={currentPathType}
                            typeLabel={getDocumentTableTypeLabel(currentItem?.PathDescription)}
                            onCollapseSummary={onCollapseSummaryHandler}
                            onExpandSummary={onExpandSummaryHandler}
                            isCollapsed={summaryVisibilityState.collapsed}
                        />
                        <div className={b('main')}>
                            <ObjectGeneral
                                type={currentPathType}
                                subType={currentPathSubType}
                                diagnosticsAccessError={accessError}
                            />
                        </div>
                    </SplitPane>
                </TreeKeyProvider>
            </TenantAccessError>
        </LoaderWrapper>
    );
}

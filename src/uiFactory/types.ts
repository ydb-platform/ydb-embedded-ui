import type React from 'react';

import type {DrawerWrapper} from '../components/Drawer';
import type {EmptyStateProps} from '../components/EmptyState';
import type {YDBDefinitionListItem} from '../components/YDBDefinitionList/YDBDefinitionList';
import type {Page} from '../containers/Tenant/Diagnostics/DiagnosticsPages';
import type {
    CommonIssueCategory,
    GetHealthcheckViewTitles,
    GetHealthcheckViewsOrder,
} from '../containers/Tenant/Healthcheck/shared';
import type {
    HealthcheckAssistantActionProps,
    HealthcheckAssistantTarget,
} from '../containers/Tenant/Healthcheck/types';
import type {DOCUMENT_ATTRIBUTE_TYPES} from '../containers/Tenant/TableFormDialog/constants';
import type {TenantContextType} from '../containers/Tenant/TenantContext';
import type {DatabasesViewProps} from '../containers/Tenants/types';
import type {RootState} from '../store';
import type {ClusterInfo} from '../store/reducers/cluster/cluster';
import type {PreparedStorageNode} from '../store/reducers/storage/types';
import type {TenantInfoData} from '../store/reducers/tenant/availability';
import type {PreparedTenant} from '../store/reducers/tenants/types';
import type {ClusterLink, DatabaseLink} from '../types/additionalProps';
import type {CapabilitiesResponse} from '../types/api/capabilities';
import type {MetaBaseClusterInfo} from '../types/api/meta';
import type {ETenantType} from '../types/api/tenant';
import type {TUserToken} from '../types/api/whoami';
import type {DatacenterColorIndexes} from '../utils/datacenters';
import type {GetLogsLink} from '../utils/logs';
import type {GetMonitoringClusterLink, GetMonitoringLink} from '../utils/monitoring';

export type IllustrationComponent = React.ComponentType<React.SVGProps<SVGSVGElement>>;
export type CreateGraphLayoutWorker = () => Worker;

export type IllustrationName =
    | 'InternalError'
    | 'AccessDenied'
    | 'Unauthenticated'
    | 'NoSearchResults'
    | 'SuccessOperation';

export interface AccessPageContext {
    database: string;
    databaseFullPath: string;
    path: string;
    capabilities?: CapabilitiesResponse;
}

/**
 * For `source: 'database'`, `path` and `databaseFullPath` may be empty
 * when the full path is unknown. Use `database` to identify the database.
 */
export interface AccessErrorContext extends AccessPageContext {
    source: 'database' | 'schema-tree' | 'schema-object';
    /** Original error passed to getErrorProps. */
    error?: unknown;
}

type AccessDrawerProps = Pick<
    React.ComponentProps<typeof DrawerWrapper>,
    'title' | 'renderDrawerContent' | 'drawerId' | 'headerClassName'
>;

export interface AccessUIConfig {
    /** Return undefined to keep the default tab title. */
    getTabTitle?: (context: Pick<AccessPageContext, 'capabilities'>) => string | undefined;
    /** Return undefined to omit the badge. The host decides when to show it. */
    getTabBadge?: (context: Pick<AccessPageContext, 'capabilities'>) => Page['badge'];
    /** Return null or undefined to render the default access page. */
    renderPage?: (context: AccessPageContext) => React.ReactNode;
    /**
     * Override the access drawer for the current object. Undefined keeps the default drawer.
     * Both variants share the same width setting.
     */
    getDrawerProps?: (
        context: AccessPageContext,
        onCloseDrawer: () => void,
    ) => AccessDrawerProps | undefined;
    /** Classify errors from database-scoped whoami and tenant info requests as access denials. */
    isDatabaseAccessError?: (context: {
        error: unknown;
        capabilities?: CapabilitiesResponse;
    }) => boolean;
    /** Customize an access denial. Actions are appended to the configured defaults. */
    getErrorProps?: (
        context: AccessErrorContext,
    ) => Partial<Pick<EmptyStateProps, 'title' | 'description' | 'actions'>> | undefined;
}

export interface UIFactory<H extends string = CommonIssueCategory, T extends string = string> {
    onCreateDB?: HandleCreateDB;
    onEditDB?: HandleEditDB;
    onDeleteDB?: HandleDeleteDB;
    getAdditionalDatabaseInfoItems?: GetAdditionalDatabaseInfoItems;
    getCreateTableTypes?: GetCreateTableTypes;
    documentTables?: DocumentTableProvider;

    onAddCluster?: HandleAddCluster;
    onEditCluster?: HandleEditCluster;
    onDeleteCluster?: HandleDeleteCluster;

    homePageTitle?: string;

    /**
     * Permanent positive indexes keyed by the full uppercase DC name.
     * Other DCs get session-local indexes after the registry's maximum as responses arrive.
     * Existing assignments are retained; only newly received names are sorted.
     * Invalid indexes remain neutral.
     */
    datacenterColorIndexes?: DatacenterColorIndexes;

    getLogsLink?: GetLogsLink;
    getMonitoringLink?: GetMonitoringLink;
    getMonitoringClusterLink?: GetMonitoringClusterLink;

    getDatabaseLinks?: GetDatabaseLinks;
    getClusterLinks?: GetClusterLinks;

    /** Inline content next to the database status, or next to its name in the legacy overview. */
    renderDatabaseHeaderExtension?: RenderDatabaseExtension;
    /** Content above Queries Activity or the control plane summary on the database overview. */
    renderDatabaseOverviewExtension?: RenderDatabaseExtension;
    renderBackups?: RenderDatabaseTab;
    replications?: {
        renderTabContent: RenderDatabaseTab;
        /**
         * Return undefined to omit the tab for this database.
         * `tenant.availability` describes the data of the tenant response, not the page mode:
         * `'control-plane'` is the control plane record without prepared runtime fields, sent
         * when the response has no runtime data. The page may show control plane data with a
         * `'runtime'` record too, e.g. when only the whoami request of the database fails.
         */
        getTabConfig: (
            state: RootState,
            database: string,
            tenant?: TenantInfoData,
        ) => Pick<Page, 'badge'> | undefined;
    };
    renderEvents?: RenderEvents;
    renderMonitoring?: RenderMonitoring;
    renderNodeTooltipActions?: RenderNodeTooltipActions;
    renderChatPanel?: RenderChatPanel;
    renderQueryAssistantAction?: RenderQueryAssistantAction;
    access?: AccessUIConfig;
    clusterOrDatabaseAccessError?: Partial<EmptyStateProps>;

    /** Defaults to true. Undefined preserves the current value when configuring the UI. */
    enableMultiTabQueryEditor?: boolean;

    /** Creates a fresh computation-graph layout worker for each layout run. */
    createGraphLayoutWorker?: CreateGraphLayoutWorker;

    healthcheck: {
        issueCategories: ReadonlyArray<H>;
        isIssueTypeOfCategory: (type: string, category: H) => boolean;
        getHealthckechViewTitles: GetHealthcheckViewTitles<H>;
        getHealthcheckViewsOrder: GetHealthcheckViewsOrder<H>;
        renderAssistantAction?: RenderHealthcheckAssistantAction;
        /**
         * Renders after the drawer header and before Healthcheck content.
         * Stays mounted while the drawer is open, independent of loading, error or issue state.
         */
        renderDrawerExtension?: (props: HealthcheckDrawerExtensionProps) => React.ReactNode;
    };
    hasAccess: HasAccess;
    hideGrantAccess?: boolean;

    hasDeveloperUi?: boolean;

    useDatabaseId?: boolean;

    emMetaAvailable?: boolean;

    /** Renders a CP operation author. The renderer owns loading and falls back to ID. */
    resolveUser?: ResolveUser;

    useMetaProxy?: boolean;
    useClusterDomain?: boolean;
    clustersDomain?: string;

    settingsBackend?: {
        /**
         * Settings service endpoint (base URL) for `/meta/*` settings contract.
         */
        getEndpoint: () => string | undefined;
        /**
         * User identifier to scope settings in the remote store (Yandex users).
         */
        getUserId: () => string | undefined;
    };

    yaMetricaConfig?: {
        yaMetricaMap: Record<T, number | undefined>;
        goals: UiMetricaGoals;
        getMetricaName: (goalKey: UiMetricaGoal) => T;
    };

    /** Replaces the databases page content, with the shared data and filters already applied. */
    DatabasesView?: React.ComponentType<DatabasesViewProps>;
    databasesEnvironmentsConfig?: DatabasesEnvironmentsConfig;

    getReportProblemUrl?: GetReportProblemUrl;

    isDetailedStorageViewAvailable?: IsDetailedStorageViewAvailable;

    /** Maximum number of disks in a storage group. */
    maxVDisksInStorageGroup?: number;

    illustrations?: Partial<Record<IllustrationName, IllustrationComponent>>;

    /** @deprecated The database navigation announcement has been retired. */
    hideNewFeaturesNotifications?: {
        navigationV2?: boolean;
    };

    /**
     * First URL path segment for Developer UI routes.
     * Must be a single path segment without leading/trailing slashes, for example `devui`.
     * Do not pass `/devui/` or nested paths like `devui/node`.
     */
    developerUiFirstPathSegment?: string;

    /**
     * Documentation configuration.
     * When omitted, documentation links are not rendered.
     */
    docs?: DocsConfig;
}

/**
 * Documentation configuration.
 * Holds the base path for the documentation and paths to specific articles.
 */
export interface DocsConfig {
    /** Base path (URL) for the documentation. */
    basePath: string;

    /** Path to the article about the auto partitioning max partitions count setting. */
    autoPartitioningMaxPartitionsCount?: string;

    /** Path to the distributed storage channel glossary entry. */
    distributedStorageChannel?: string;
}

export type HandleCreateDB = (params: {
    clusterName: string;
    domainRoot?: string;
}) => Promise<boolean>;

export type HandleEditDB = (params: {
    clusterName: string;
    databaseData: PreparedTenant;
}) => Promise<boolean>;

export type HandleDeleteDB = (params: {
    clusterName: string;
    databaseData: PreparedTenant;
}) => Promise<boolean>;

export type GetAdditionalDatabaseInfoItems = (params: {
    databaseData: PreparedTenant;
}) => YDBDefinitionListItem[];

export interface DocumentTableContext extends TenantContextType {
    relativePath: string;
    clusterName?: string;
    environment?: string;
    backend?: string;
    connectionId?: string;
}

export type GetCreateTableTypes = (
    databaseData?: PreparedTenant,
) => readonly ('row' | 'column' | 'document')[];

export interface DocumentTableDefinition {
    attributes: {
        name: string;
        type: (typeof DOCUMENT_ATTRIBUTE_TYPES)[number];
        keyType?: 'partition' | 'sort';
    }[];
    indexes: {
        name: string;
        partitionKey: string;
        sortKey?: string;
    }[];
}

export interface DocumentTableProvider {
    getDatabaseAccess: (database: PreparedTenant) => {
        mayHaveDocumentTables: boolean;
        connectionId?: string;
    };
    create?: (
        context: DocumentTableContext,
        definition: DocumentTableDefinition,
        options: {signal: AbortSignal},
    ) => Promise<void>;
    onDelete?: (params: {
        context: DocumentTableContext;
        isCurrentContext: () => boolean;
    }) => Promise<boolean>;
    getSchema?: GetDocumentTableSchema;
    getPreview?: GetDocumentTablePreview;
}

export interface DocumentTableIndex {
    name: string;
    status?: string;
    partitionKey?: string;
    sortKey?: string;
}

export interface DocumentTableSchema {
    attributes: {
        name: string;
        type?: string;
        keyType?: 'partition' | 'sort';
    }[];
    info?: {
        status?: string;
        itemCount?: number;
        sizeBytes?: number;
        globalSecondaryIndexes?: DocumentTableIndex[];
    };
}

export type GetDocumentTableSchema = (
    context: DocumentTableContext,
    options: {signal: AbortSignal},
) => Promise<DocumentTableSchema | null>;

export interface DocumentTablePreviewData {
    items: Record<string, string>[];
    truncated: boolean;
}

export type GetDocumentTablePreview = (
    context: DocumentTableContext,
    options: {signal: AbortSignal; limit: number},
) => Promise<DocumentTablePreviewData | null>;

export type HandleAddCluster = () => Promise<boolean>;

export type HandleEditCluster = (params: {clusterData: MetaBaseClusterInfo}) => Promise<boolean>;

export type HandleDeleteCluster = (params: {clusterData: MetaBaseClusterInfo}) => Promise<boolean>;

export type GetDatabaseLinks = (params: {
    clusterInfo: ClusterInfo;
    dbName?: string;
    dbType?: ETenantType;
}) => DatabaseLink[];

export type GetClusterLinks = (params: {clusterInfo: ClusterInfo}) => ClusterLink[];

/**
 * Determines whether the Access tab should be shown.
 * Receives the user's permission flags so the visibility can depend on user rights.
 * `userPermissions` is `undefined` while the whoami request is still loading or unavailable.
 */
export type HasAccess = (params: {
    userPermissions?: Pick<
        TUserToken,
        'IsAdministrationAllowed' | 'IsDatabaseAllowed' | 'IsMonitoringAllowed' | 'IsViewerAllowed'
    >;
}) => boolean;

export type IsDetailedStorageViewAvailable = (params: {clusterInfo: ClusterInfo}) => boolean;

/** `database` is the path or ID used to open the page. */
export type RenderDatabaseExtension = (props: {database: string}) => React.ReactNode;

export type RenderDatabaseTab = (props: {
    database: string;
    scrollContainerRef: React.RefObject<HTMLDivElement>;
}) => React.ReactNode;

export type RenderBackups = RenderDatabaseTab;

export type RenderEvents = (props: {
    scrollContainerRef: React.RefObject<HTMLDivElement>;
}) => React.ReactNode;

export interface RenderMonitoring {
    database?: (props: {database: string; databaseFullPath?: string}) => React.ReactNode;
    topic?: (props: TopicMonitoringProps) => React.ReactNode;
    streamingQuery?: (props: StreamingQueryMonitoringProps) => React.ReactNode;
}

interface SchemaObjectMonitoringProps {
    environment?: string;
    clusterName?: string;
    backend?: string;
    database: string;
    databaseFullPath: string;
    /** Full schema path of the selected object, including the database path. */
    path: string;
}

export type StreamingQueryMonitoringProps = SchemaObjectMonitoringProps;

export interface TopicMonitoringProps extends SchemaObjectMonitoringProps {
    /** Topic path relative to the database, without a leading slash. */
    topic: string;
}

export type RenderNodeTooltipActions = (props: {data?: PreparedStorageNode}) => React.ReactNode;

export type RenderChatPanel = () => React.ReactNode;

export type QueryAssistantActionProps = {
    action: 'analyze-error';
    /** Return the whole banner for result-issues; the other placements take only its action. */
    placement: 'placeholder' | 'result-issues' | 'result-response';
    database: string;
    queryText?: string;
    error: unknown;
};

export type RenderQueryAssistantAction = (props: QueryAssistantActionProps) => React.ReactNode;

export interface HealthcheckDrawerExtensionProps {
    target?: HealthcheckAssistantTarget;
}

export type RenderHealthcheckAssistantAction = (
    props: HealthcheckAssistantActionProps,
) => React.ReactNode;

export interface UiMetricaGoals {
    /** Creation attempt after form validation. Params: objectType (row_table, column_table, topic). */
    createObject?: string;
    /** Successful creation response. Params: objectType. */
    createObjectSuccess?: string;
    /** Failed creation. Params: objectType, errorType (ydb, http, network, timeout, cancelled, unknown), httpStatus (HTTP errors only). */
    createObjectError?: string;
    runQuery?: string;
    /** Validated, changed query settings confirmed with Apply; excludes query text and pool names. */
    applyQuerySettings?: string;
    explainAnalyzeQuery?: string;
    stopQuery?: string;
    openManagePartitioning?: string;
    applyManagePartitioning?: string;
    openCompactionDialog?: string;
    startCompaction?: string;
    createQueryTab?: string;
    closeQueryTab?: string;
    duplicateQueryTab?: string;
    renameQueryTab?: string;
    saveQueryFromTab?: string;
}

export type UiMetricaGoal = keyof UiMetricaGoals;

/**
 * Configuration for managing database environments in multi-cluster mode.
 * Affects environments that are shown on Databases tab on HomePage
 */
export interface DatabasesEnvironmentsConfig {
    /** Additional query parameters to clear when leaving the current environment. */
    resetQueryParams?: readonly string[];

    /** The environment to select by default when no environment is specified */
    getDefaultEnvironment?: () => string | undefined;

    /**
     * Environments can work in two modes:
     *
     * 1. **Filtered backend list**: If `getEnvironments` is not provided, the list of environments
     *    is fetched from the backend and filtered by `getSupportedEnvironments`. Only environments
     *    that exist in both the backend response and `getSupportedEnvironments` will be shown.
     *
     * 2. **Determined list**: If `getEnvironments` is provided, it returns the list of
     *    available environments, ignoring the backend response.
     *    Backend response with `getSupportedEnvironments` is used as fallback if function returns nothing
     */
    getSupportedEnvironments: () => string[] | undefined;
    getEnvironments?: () => string[] | undefined;

    /** Custom display title for each environment (falls back to environment name) */
    getEnvironmentTitle?: (env: string) => string | undefined;

    /** If provided, clicking an environment tab will redirect to that domain instead of changing the environment in the current context */
    getEnvironmentDomain?: (env: string) => string | undefined;
}

export type GetReportProblemUrl = (params: {
    errorTitle?: string;
    requestUrl?: string;
    traceId?: string;
}) => string | undefined;

export type ResolveUser = (params: {userId: string; clusterName?: string}) => React.ReactNode;

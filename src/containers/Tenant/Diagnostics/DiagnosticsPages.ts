import type {LabelProps} from '@gravity-ui/uikit';
import {useLocation} from 'react-router-dom';

import {getTenantPath, parseQuery} from '../../../routes';
import {useViewerNodesHandlerHasNetworkStats} from '../../../store/reducers/capabilities/hooks';
import {TENANT_DIAGNOSTICS_TABS_IDS, TENANT_PAGE} from '../../../store/reducers/tenant/constants';
import {tenantPageSchema} from '../../../store/reducers/tenant/types';
import type {TenantDiagnosticsTab} from '../../../store/reducers/tenant/types';
import {EPathSubType, EPathType} from '../../../types/api/schema';
import type {ETenantType} from '../../../types/api/tenant';
import type {TenantQuery} from '../TenantPages';
import {TenantTabsGroups} from '../TenantPages';
import {
    DATABASE_PAGE_DIAGNOSTICS_TABS,
    getTenantPageForDiagnosticsTab,
} from '../utils/diagnosticsNavigation';

import i18n from './i18n';

interface Badge {
    text: string;
    theme?: LabelProps['theme'];
    size?: LabelProps['size'];
}

export type Page = {
    id: TenantDiagnosticsTab;
    title: string;
    badge?: Badge;
};

export type DatabasePagesDisplay = 'database' | 'diagnostics';

interface GetPagesOptions {
    hasTopicData?: boolean;
    hasTopicMonitoring?: boolean;
    hasStreamingQueryMonitoring?: boolean;
    isDatabase?: boolean;
    hasStorageUsage?: boolean;
    hasBackups?: boolean;
    hasReplications?: boolean;
    hasConfigs?: boolean;
    hasAccess?: boolean;
    hasMonitoring?: boolean;
    databaseType?: ETenantType;
    databasePagesDisplay?: DatabasePagesDisplay;
    accessTitle?: string;
    /** Fallback for callers that supply the Access badge directly. */
    accessBadge?: Page['badge'];
    tabBadges?: Partial<Record<TenantDiagnosticsTab, Page['badge']>>;
}

const database = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.database,
    title: i18n('title_database-overview'),
};

const overview = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.overview,
    title: i18n('title_info'),
};

const schema = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.schema,
    title: i18n('title_schema'),
};

const topQueries = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.topQueries,
    title: i18n('title_queries'),
};

const topShards = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.topShards,
    title: i18n('title_top-shards'),
};
const access = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.access,
    title: i18n('title_access'),
};
const backups = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.backups,
    title: i18n('title_backups'),
};
const replications = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.replications,
    title: i18n('title_replications'),
};

const nodes = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.nodes,
    title: i18n('title_nodes'),
};

const tablets = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.tablets,
    title: i18n('title_tablets'),
};
const storageUsage = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.storageUsage,
    title: i18n('title_storage-usage'),
};
const storage = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.storage,
    title: i18n('title_storage'),
};
const network = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.network,
    title: i18n('title_network'),
};

const describe = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.describe,
    title: i18n('title_describe'),
};

const hotKeys = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.hotKeys,
    title: i18n('title_hot-keys'),
};

const graph = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.graph,
    title: i18n('title_graph'),
};

const computationGraph = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.computationGraph,
    title: i18n('title_computation-graph'),
};

const consumers = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.consumers,
    title: i18n('title_consumers'),
};

const partitions = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.partitions,
    title: i18n('title_partitions'),
};
const topicData = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.topicData,
    title: i18n('title_data'),
};
const topicMonitoring = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.topicMonitoring,
    title: i18n('title_monitoring'),
};
const streamingQueryMonitoring = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.streamingQueryMonitoring,
    title: i18n('title_monitoring'),
};

const configs = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.configs,
    title: i18n('title_configs'),
};

const operations = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.operations,
    title: i18n('title_operations'),
};

const monitoring = {
    id: TENANT_DIAGNOSTICS_TABS_IDS.monitoring,
    title: i18n('title_monitoring'),
};

const ASYNC_REPLICATION_PAGES = [overview, tablets, describe, access];

const TRANSFER_PAGES = [overview, tablets, describe, access];

const COLUMN_STORE_PAGES = [
    overview,
    monitoring,
    topQueries,
    topShards,
    nodes,
    tablets,
    storage,
    network,
    describe,
    configs,
    access,
    operations,
    backups,
    replications,
];

const databasePageById = {
    [TENANT_DIAGNOSTICS_TABS_IDS.database]: database,
    [TENANT_DIAGNOSTICS_TABS_IDS.monitoring]: monitoring,
    [TENANT_DIAGNOSTICS_TABS_IDS.topQueries]: topQueries,
    [TENANT_DIAGNOSTICS_TABS_IDS.nodes]: nodes,
    [TENANT_DIAGNOSTICS_TABS_IDS.tablets]: tablets,
    [TENANT_DIAGNOSTICS_TABS_IDS.storage]: storage,
    [TENANT_DIAGNOSTICS_TABS_IDS.network]: network,
    [TENANT_DIAGNOSTICS_TABS_IDS.configs]: configs,
    [TENANT_DIAGNOSTICS_TABS_IDS.operations]: operations,
    [TENANT_DIAGNOSTICS_TABS_IDS.backups]: backups,
    [TENANT_DIAGNOSTICS_TABS_IDS.replications]: replications,
} satisfies Record<(typeof DATABASE_PAGE_DIAGNOSTICS_TABS)[number], Page>;

const DB_PAGES = DATABASE_PAGE_DIAGNOSTICS_TABS.map((id) => databasePageById[id]);

const DIAGNOSTICS_DB_PAGES = [overview, topShards, nodes, tablets, describe, access];

const SERVERLESS_DB_PAGES = [
    database,
    monitoring,
    topQueries,
    tablets,
    configs,
    operations,
    backups,
    replications,
];

const DIAGNOSTICS_SERVERLESS_DB_PAGES = [overview, topShards, tablets, describe, access];

const TABLE_PAGES = [
    overview,
    schema,
    topShards,
    nodes,
    graph,
    tablets,
    storageUsage,
    hotKeys,
    describe,
    access,
];
const COLUMN_TABLE_PAGES = [
    overview,
    schema,
    topShards,
    nodes,
    tablets,
    storageUsage,
    describe,
    access,
];
const SYSTEM_VIEW_PAGES = [overview, schema, nodes, describe, access];

const DIR_PAGES = [overview, topShards, nodes, describe, access];

const CDC_STREAM_PAGES = [overview, consumers, partitions, topicData, nodes, describe, access];
const CDC_STREAM_IMPL_PAGES = [overview, nodes, tablets, describe, access];
const TOPIC_PAGES = [
    overview,
    consumers,
    partitions,
    topicData,
    topicMonitoring,
    nodes,
    tablets,
    describe,
    access,
];

const EXTERNAL_DATA_SOURCE_PAGES = [overview, describe, access];
const EXTERNAL_TABLE_PAGES = [overview, schema, describe, access];

const VIEW_PAGES = [overview, schema, describe, access];

const STREAMING_QUERY_PAGES = [
    overview,
    computationGraph,
    streamingQueryMonitoring,
    describe,
    access,
];
const SECRET_PAGES = [overview, describe, access];

// verbose mapping to guarantee correct tabs for new path types
// TS will error when a new type is added but not mapped here
const pathTypeToPages: Record<EPathType, Page[] | undefined> = {
    [EPathType.EPathTypeInvalid]: undefined,

    [EPathType.EPathTypeSubDomain]: DIAGNOSTICS_DB_PAGES,
    [EPathType.EPathTypeExtSubDomain]: DIAGNOSTICS_DB_PAGES,
    [EPathType.EPathTypeColumnStore]: COLUMN_STORE_PAGES,

    [EPathType.EPathTypeTable]: TABLE_PAGES,
    [EPathType.EPathTypeColumnTable]: COLUMN_TABLE_PAGES,
    [EPathType.EPathTypeSysView]: SYSTEM_VIEW_PAGES,

    [EPathType.EPathTypeDir]: DIR_PAGES,
    [EPathType.EPathTypeTableIndex]: DIR_PAGES,

    [EPathType.EPathTypeCdcStream]: CDC_STREAM_PAGES,

    [EPathType.EPathTypePersQueueGroup]: TOPIC_PAGES,

    [EPathType.EPathTypeExternalDataSource]: EXTERNAL_DATA_SOURCE_PAGES,
    [EPathType.EPathTypeExternalTable]: EXTERNAL_TABLE_PAGES,

    [EPathType.EPathTypeStreamingQuery]: STREAMING_QUERY_PAGES,

    [EPathType.EPathTypeView]: VIEW_PAGES,

    [EPathType.EPathTypeReplication]: ASYNC_REPLICATION_PAGES,
    [EPathType.EPathTypeTransfer]: TRANSFER_PAGES,
    [EPathType.EPathTypeResourcePool]: DIR_PAGES,
    [EPathType.EPathTypeSecret]: SECRET_PAGES,
};
const pathSubTypeToPages: Record<EPathSubType, Page[] | undefined> = {
    [EPathSubType.EPathSubTypeStreamImpl]: CDC_STREAM_IMPL_PAGES,

    [EPathSubType.EPathSubTypeSyncIndexImplTable]: undefined,
    [EPathSubType.EPathSubTypeAsyncIndexImplTable]: undefined,
    [EPathSubType.EPathSubTypeVectorKmeansTreeIndexImplTable]: undefined,
    [EPathSubType.EPathSubTypeFulltextIndexImplTable]: undefined,
    [EPathSubType.EPathSubTypeLocalMinMaxIndex]: undefined,
    [EPathSubType.EPathSubTypeEmpty]: undefined,
};

function computeInitialPages(type?: EPathType, subType?: EPathSubType) {
    const subTypePages = subType ? pathSubTypeToPages[subType] : undefined;
    const typePages = type ? pathTypeToPages[type] : undefined;
    return subTypePages || typePages || DIR_PAGES;
}

function getDatabasePages(databaseType?: ETenantType, display?: DatabasePagesDisplay) {
    if (display === 'database') {
        return databaseType === 'Serverless' ? SERVERLESS_DB_PAGES : DB_PAGES;
    }
    return databaseType === 'Serverless' ? DIAGNOSTICS_SERVERLESS_DB_PAGES : DIAGNOSTICS_DB_PAGES;
}

function applyFilters(pages: Page[], options: GetPagesOptions = {}) {
    const result = pages;

    const removals: TenantDiagnosticsTab[] = [];

    if (!options.hasTopicData) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.topicData);
    }
    if (!options.hasTopicMonitoring) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.topicMonitoring);
    }
    if (!options.hasStreamingQueryMonitoring) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.streamingQueryMonitoring);
    }
    if (!options.hasStorageUsage) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.storageUsage);
    }
    if (!options.hasBackups) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.backups);
    }
    if (!options.hasReplications) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.replications);
    }
    if (!options.hasConfigs) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.configs);
    }
    if (!options.hasAccess) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.access);
    }
    if (!options.hasMonitoring) {
        removals.push(TENANT_DIAGNOSTICS_TABS_IDS.monitoring);
    }

    const accessTitle = options.accessTitle?.trim() ? options.accessTitle : undefined;

    return result
        .filter((p) => !removals.includes(p.id))
        .map((page) => {
            const isAccess = page.id === TENANT_DIAGNOSTICS_TABS_IDS.access;
            const title = isAccess ? accessTitle : undefined;
            const badge =
                options.tabBadges?.[page.id] ?? (isAccess ? options.accessBadge : undefined);
            return title || badge
                ? {...page, title: title ?? page.title, badge: badge ?? page.badge}
                : page;
        });
}

export const getPagesByType = (
    type?: EPathType,
    subType?: EPathSubType,
    options?: GetPagesOptions,
) => {
    const base = computeInitialPages(type, subType);
    const seeded = options?.isDatabase
        ? getDatabasePages(options?.databaseType, options?.databasePagesDisplay)
        : base;

    return applyFilters(seeded, options);
};

export const useDiagnosticsPageLinkGetter = () => {
    const location = useLocation();
    const hasNetworkStats = useViewerNodesHandlerHasNetworkStats();
    const queryParams = parseQuery(location);
    const currentPage = tenantPageSchema.safeParse(queryParams[TENANT_PAGE]).data;

    return (tab: TenantDiagnosticsTab, params?: TenantQuery) =>
        getTenantPath({
            ...queryParams,
            ...params,
            // Set the owning page after params so callers cannot override the tab's destination.
            [TENANT_PAGE]: getTenantPageForDiagnosticsTab(tab, currentPage, hasNetworkStats),
            [TenantTabsGroups.diagnosticsTab]: tab,
        });
};

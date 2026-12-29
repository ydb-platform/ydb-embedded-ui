import {ResponseError} from '../../../components/Errors/ResponseError';
import {resolveDatabasePath} from '../../../store/reducers/tenant/availability';
import {TENANT_DIAGNOSTICS_TABS_IDS} from '../../../store/reducers/tenant/constants';
import type {TenantDiagnosticsTab} from '../../../store/reducers/tenant/types';
import {backend, environment} from '../../../store/runtimeParams';
import type {EPathSubType, EPathType} from '../../../types/api/schema';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {Configs} from '../../Configs/Configs';
import {Heatmap} from '../../Heatmap/Heatmap';
import {Nodes} from '../../Nodes/Nodes';
import {Operations} from '../../Operations/Operations';
import {PaginatedStorage} from '../../Storage/PaginatedStorage';
import {Tablets} from '../../Tablets/Tablets';
import {ControlPlaneInfo} from '../DatabaseAvailability/ControlPlaneInfo';
import {useDatabaseRuntimeState} from '../DatabaseAvailability/useDatabaseAvailability';
import {transformPath} from '../ObjectSummary/transformPath';
import {SchemaViewer} from '../Schema/SchemaViewer/SchemaViewer';

import {AccessPage} from './AccessRights/AccessPage';
import {Consumers} from './Consumers/Consumers';
import Describe from './Describe/Describe';
import {HotKeys} from './HotKeys/HotKeys';
import {NetworkWrapper} from './Network/NetworkWrapper';
import Overview from './Overview/Overview';
import {Partitions} from './Partitions/Partitions';
import {StorageUsage} from './StorageUsage/StorageUsage';
import {StreamingQueryGraph} from './StreamingQueryGraph';
import {TenantOverview} from './TenantOverview/TenantOverview';
import {TopQueries} from './TopQueries/TopQueries';
import {TopShards} from './TopShards/TopShards';
import {TopicData} from './TopicData/TopicData';
import i18n from './i18n';
import {b} from './shared';

interface DiagnosticsTabContentOptions {
    activeTabId: TenantDiagnosticsTab;
    clusterName?: string;
    type?: EPathType;
    subType?: EPathSubType;
    database: string;
    path: string;
    databaseFullPath: string;
    scrollContainerRef: React.RefObject<HTMLDivElement>;
}

type DiagnosticsTabOptions = Omit<DiagnosticsTabContentOptions, 'activeTabId'>;
type DiagnosticsTabRenderer = (options: DiagnosticsTabOptions) => React.ReactNode;

function DatabaseOverview(props: React.ComponentProps<typeof TenantOverview>) {
    const {coldStart} = useDatabaseRuntimeState();
    return coldStart ? (
        <ControlPlaneInfo database={props.database} />
    ) : (
        <TenantOverview {...props} />
    );
}

function DatabaseOperations(props: React.ComponentProps<typeof Operations>) {
    const {coldStart} = useDatabaseRuntimeState();
    return <Operations {...props} controlPlaneOnly={coldStart} />;
}

function wrapMonitoringContent(content: React.ReactNode) {
    return content === null || content === undefined ? (
        content
    ) : (
        <div className={b('monitoring-content')}>{content}</div>
    );
}

function renderSchemaObjectMonitoring(
    kind: 'topic' | 'streamingQuery',
    {path, databaseFullPath, database, clusterName}: DiagnosticsTabOptions,
) {
    const resolvedDatabasePath = resolveDatabasePath(database, databaseFullPath);
    if (!resolvedDatabasePath) {
        return wrapMonitoringContent(
            <ResponseError error={i18n('alert_database-information-not-available')} />,
        );
    }

    const props = {
        environment,
        clusterName,
        backend,
        database,
        databaseFullPath: resolvedDatabasePath,
        path,
    };
    const monitoring = uiFactory.renderMonitoring;
    return wrapMonitoringContent(
        kind === 'topic'
            ? monitoring?.topic?.({...props, topic: transformPath(path, resolvedDatabasePath)})
            : monitoring?.streamingQuery?.(props),
    );
}

const diagnosticsTabRenderers: Record<TenantDiagnosticsTab, DiagnosticsTabRenderer> = {
    [TENANT_DIAGNOSTICS_TABS_IDS.database]: ({database, databaseFullPath}) => (
        <DatabaseOverview database={database} databaseFullPath={databaseFullPath} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.overview]: ({type, database, path, databaseFullPath}) => (
        <Overview type={type} database={database} path={path} databaseFullPath={databaseFullPath} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.schema]: ({path, database, databaseFullPath, type}) => (
        <SchemaViewer
            path={path}
            database={database}
            databaseFullPath={databaseFullPath}
            type={type}
            extended
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.topQueries]: ({database}) => <TopQueries database={database} />,
    [TENANT_DIAGNOSTICS_TABS_IDS.topShards]: ({database, path, databaseFullPath}) => (
        <TopShards database={database} path={path} databaseFullPath={databaseFullPath} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.nodes]: ({
        path,
        databaseFullPath,
        database,
        scrollContainerRef,
    }) => (
        <Nodes
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
            scrollContainerRef={scrollContainerRef}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.access]: ({database, databaseFullPath, path}) => (
        <AccessPage database={database} databaseFullPath={databaseFullPath} path={path} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.tablets]: ({
        scrollContainerRef,
        path,
        databaseFullPath,
        database,
    }) => (
        <Tablets
            scrollContainerRef={scrollContainerRef}
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.storageUsage]: ({path, database, databaseFullPath}) => (
        <StorageUsage path={path} database={database} databaseFullPath={databaseFullPath} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.storage]: ({database, scrollContainerRef}) => (
        <PaginatedStorage database={database} scrollContainerRef={scrollContainerRef} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.network]: ({
        path,
        databaseFullPath,
        database,
        scrollContainerRef,
    }) => (
        <NetworkWrapper
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
            scrollContainerRef={scrollContainerRef}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.describe]: ({
        path,
        databaseFullPath,
        database,
        scrollContainerRef,
    }) => (
        <Describe
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
            scrollContainerRef={scrollContainerRef}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.hotKeys]: ({path, databaseFullPath, database}) => (
        <HotKeys path={path} databaseFullPath={databaseFullPath} database={database} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.graph]: ({path, databaseFullPath, database}) => (
        <Heatmap path={path} databaseFullPath={databaseFullPath} database={database} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.consumers]: ({path, databaseFullPath, database, type}) => (
        <Consumers
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
            type={type}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.partitions]: ({path, databaseFullPath, database}) => (
        <Partitions path={path} databaseFullPath={databaseFullPath} database={database} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.topicData]: ({
        path,
        databaseFullPath,
        database,
        scrollContainerRef,
    }) => (
        <TopicData
            key={path}
            path={path}
            databaseFullPath={databaseFullPath}
            database={database}
            scrollContainerRef={scrollContainerRef}
        />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.topicMonitoring]: (options) =>
        renderSchemaObjectMonitoring('topic', options),
    [TENANT_DIAGNOSTICS_TABS_IDS.streamingQueryMonitoring]: (options) =>
        renderSchemaObjectMonitoring('streamingQuery', options),
    [TENANT_DIAGNOSTICS_TABS_IDS.configs]: ({database, scrollContainerRef}) => (
        <Configs database={database} scrollContainerRef={scrollContainerRef} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.operations]: ({database, scrollContainerRef}) => (
        <DatabaseOperations database={database} scrollContainerRef={scrollContainerRef} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.backups]: ({database, scrollContainerRef}) =>
        uiFactory.renderBackups?.({
            database,
            scrollContainerRef,
        }),
    [TENANT_DIAGNOSTICS_TABS_IDS.replications]: ({database, scrollContainerRef}) =>
        uiFactory.replications?.renderTabContent({database, scrollContainerRef}),
    [TENANT_DIAGNOSTICS_TABS_IDS.computationGraph]: ({database, path}) => (
        <StreamingQueryGraph database={database} path={path} />
    ),
    [TENANT_DIAGNOSTICS_TABS_IDS.monitoring]: ({database, databaseFullPath}) =>
        wrapMonitoringContent(uiFactory.renderMonitoring?.database?.({database, databaseFullPath})),
};

export function renderDiagnosticsTabContent({
    activeTabId,
    ...options
}: DiagnosticsTabContentOptions) {
    const renderTabContent = diagnosticsTabRenderers[activeTabId];

    return renderTabContent?.(options) ?? <div>{i18n('no-data')}</div>;
}

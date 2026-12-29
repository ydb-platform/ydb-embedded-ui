import React from 'react';

import {SparklesFill} from '@gravity-ui/icons';
import {Alert, Button, Icon, Label, Link, Text} from '@gravity-ui/uikit';
import ReactDOM from 'react-dom/client';

import {ResponseError} from '../../src/components/Errors/ResponseError';
import type {
    DatabaseRow,
    DatabasesViewProps,
    QueryAssistantActionProps,
    StreamingQueryMonitoringProps,
    TopicMonitoringProps,
} from '../../src/lib';
import {
    AsideNavigation,
    DatabaseSearch,
    DatabaseTable,
    DatabaseTableLayout,
    MultiClusterApp,
    TableGroup,
    TopicConsumerSelect,
    componentsRegistry,
    useDatabaseTable,
    useTopicConsumers,
} from '../../src/lib';
import {configureStore} from '../../src/store';
import {api} from '../../src/store/reducers/api';
import {useClusterBaseInfo} from '../../src/store/reducers/cluster/cluster';
import {tenantApi} from '../../src/store/reducers/tenant/tenant';
import {backend, environment} from '../../src/store/runtimeParams';
import {configureUIFactory} from '../../src/uiFactory/uiFactory';
import {useDatabaseIdFromQuery} from '../../src/utils/hooks/useDatabaseFromQuery';
import {useDatabasesV2} from '../../src/utils/hooks/useDatabasesV2';

import '../../src/styles/index.scss';

const databasesFixture = new URLSearchParams(window.location.search);
// Only env-a and env-b are registered as route prefixes in configureStore below.
const listEnvironments = databasesFixture.has('multipleEnvironments')
    ? ['env-a', 'env-b', 'local-a', 'local-b']
    : ['env-a'];

// Mirrors package consumers that read tenant data themselves: the database id from the link
// is a part of the request, without it the response is neither shared nor matched by the id.
function ExternalExtension({
    database,
    kind,
    fullPath,
}: {
    database: string;
    kind: string;
    fullPath?: string;
}) {
    const {name: clusterName} = useClusterBaseInfo();
    const isMetaDatabasesAvailable = useDatabasesV2();
    const databaseId = useDatabaseIdFromQuery(database);
    const {data} = tenantApi.useGetTenantInfoQuery({
        database,
        databaseId,
        clusterName,
        isMetaDatabasesAvailable,
        environment,
        backend,
    });
    return (
        <div data-qa={`cp-extension-${kind}`} data-full-path={fullPath}>
            {data?.ControlPlane?.id}:{data?.ControlPlane?.name}
        </div>
    );
}

function renderStreamingQueryMonitoring(props: StreamingQueryMonitoringProps) {
    return <div data-qa="streaming-query-monitoring">{JSON.stringify(props)}</div>;
}

function renderTopicMonitoring(props: TopicMonitoringProps) {
    if (databasesFixture.get('topicMonitoringFixture') === 'context') {
        return <div data-qa="topic-monitoring">{JSON.stringify(props)}</div>;
    }
    return <TopicMonitoringExtension {...props} />;
}

function TopicMonitoringExtension(props: TopicMonitoringProps) {
    const {consumerNames, selectedConsumer, onConsumerChange, hasData, error} =
        useTopicConsumers(props);

    return (
        <div>
            <TopicConsumerSelect
                consumers={consumerNames}
                value={selectedConsumer?.name}
                onChange={onConsumerChange}
            />
            {error ? <ResponseError error={error} /> : null}
            {hasData && (
                <div data-qa="topic-monitoring">
                    {JSON.stringify({...props, consumer: selectedConsumer})}
                </div>
            )}
        </div>
    );
}

function QueryAssistantExtension(props: QueryAssistantActionProps) {
    if (databasesFixture.get('queryAssistantFixture') === 'unavailable') {
        return null;
    }

    const button = (
        <Button
            view={props.placement === 'placeholder' ? 'outlined' : 'normal-contrast'}
            size="m"
            style={{alignSelf: 'flex-start'}}
            onClick={() => window.onAnalyzeQuery?.(props)}
        >
            <Button.Icon>
                <Icon data={SparklesFill} size={16} color="utility" />
            </Button.Icon>
            Analyze the problem
        </Button>
    );
    if (props.placement !== 'result-issues') {
        return button;
    }

    return (
        <Alert
            qa="query-issues-banner"
            theme="danger"
            layout="horizontal"
            align="center"
            icon={<Alert.Icon theme="danger" size={16} />}
            message={
                <Text variant="body-1" color="complementary">
                    An error occurred
                </Text>
            }
            actions={button}
            style={{
                width: 'min(500px, 100%)',
                padding: '11px var(--g-spacing-3)',
                marginBottom: 'var(--g-spacing-2)',
            }}
        />
    );
}

function GroupedDatabasesView(model: DatabasesViewProps) {
    const {columns, tableProps} = useDatabaseTable(model);
    return (
        <DatabaseTableLayout
            model={model}
            count={model.filteredRows.length}
            controls={<DatabaseSearch filters={model.filters} />}
            extraControls={null}
            sortOrder={tableProps.sortOrder}
        >
            {['Busy', 'Idle'].map((title) => {
                const rows = model.filteredRows.filter(
                    (row) => (Number(row.CoresUsed) >= 1 ? 'Busy' : 'Idle') === title,
                );
                return rows.length ? (
                    <TableGroup
                        key={title}
                        title={title}
                        entityName="Databases"
                        count={rows.length}
                        expanded
                        onIsExpandedChange={() => {}}
                    >
                        <DatabaseTable {...tableProps} rows={rows} columns={[columns[0]]} />
                    </TableGroup>
                ) : null;
            })}
        </DatabaseTableLayout>
    );
}

// Exercise the public table hook with a required, host-owned row field.
function ExtendedDatabasesView(model: DatabasesViewProps) {
    type Row = DatabaseRow & {criticality: number};
    const {columns, tableProps} = useDatabaseTable<Row>(model);
    const rows = model.filteredRows.map((row) => ({...row, criticality: 3}));
    return (
        <DatabaseTable<Row>
            {...tableProps}
            rows={rows}
            columns={[
                columns[0],
                {
                    name: 'criticality',
                    header: 'Criticality',
                    render: ({row}) => 'Level ' + row.criticality,
                },
            ]}
        />
    );
}

function DatabasesViewExtension({
    environmentName,
    rows,
    filteredRows,
    filters,
    hasData,
    error,
    openDatabase,
    openHealthcheck,
}: DatabasesViewProps) {
    const {value, update, reset} = filters;
    return (
        <section aria-label="Database list">
            {error ? <ResponseError error={error} /> : null}
            {hasData && (
                <output>
                    {environmentName}: {filteredRows.length} of {rows.length}
                </output>
            )}
            <DatabaseSearch filters={filters} />
            <Button
                selected={value.clusters.includes('beta') && value.databaseType === 'Serverless'}
                onClick={() => update({clusters: ['beta'], databaseType: 'Serverless'})}
            >
                Serverless in beta
            </Button>
            <Button onClick={reset}>Reset filters</Button>
            <ul>
                {filteredRows.map((row) => (
                    <li key={row.Name}>
                        <Button onClick={() => openDatabase(row)}>{row.Name}</Button>
                        {row.canOpenHealthcheck && (
                            <Button onClick={() => openHealthcheck(row)}>Check {row.Name}</Button>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}

configureUIFactory({
    useMetaProxy: databasesFixture.has('healthcheckFixture'),
    DatabasesView: databasesFixture.has('databasesViewFixture')
        ? DatabasesViewExtension
        : undefined,
    databasesEnvironmentsConfig: databasesFixture.has('databasesFixture')
        ? {
              getSupportedEnvironments: () => listEnvironments,
              getEnvironments: () => listEnvironments,
          }
        : undefined,
    emMetaAvailable: true,
    replications: databasesFixture.has('replicationsFixture')
        ? {
              renderTabContent: ({database}) => `Replications for ${database}`,
              getTabConfig: () => ({}),
          }
        : undefined,
    resolveUser: databasesFixture.has('resolveUsers')
        ? ({userId}) => <Link href={`/accounts/${userId}`}>user@example.test</Link>
        : undefined,
    access: databasesFixture.has('accessFixture')
        ? {
              getErrorProps: ({path}) => ({
                  description: `Denied object: ${path}`,
                  actions: [<Button key="request">Request access</Button>],
              }),
              getDrawerProps: ({path}) => ({
                  drawerId: 'test-access',
                  title: 'Access',
                  renderDrawerContent: () => <div data-qa="access-drawer-path">{path}</div>,
              }),
          }
        : undefined,
    clusterOrDatabaseAccessError: {title: 'Request access to the database'},
    renderBackups: ({database}) => <ExternalExtension database={database} kind="backups" />,
    renderMonitoring: {
        database: ({database, databaseFullPath}) => (
            <ExternalExtension database={database} kind="monitoring" fullPath={databaseFullPath} />
        ),
        topic: databasesFixture.has('topicMonitoringFixture') ? renderTopicMonitoring : undefined,
        streamingQuery: databasesFixture.has('streamingQueryMonitoringFixture')
            ? renderStreamingQueryMonitoring
            : undefined,
    },
    renderQueryAssistantAction: databasesFixture.has('queryAssistantFixture')
        ? (props) => <QueryAssistantExtension {...props} />
        : undefined,
    onEditDB: () => {
        throw new Error('Runtime edit callback must not be available without runtime');
    },
    onDeleteDB: () => {
        throw new Error('Runtime delete callback must not be available without runtime');
    },
});

if (databasesFixture.has('groupedTableFixture')) {
    configureUIFactory({DatabasesView: GroupedDatabasesView});
}

if (databasesFixture.has('extendedTableFixture')) {
    configureUIFactory({DatabasesView: ExtendedDatabasesView});
}

function DatabaseHeaderExtension({database}: {database: string}) {
    if (databasesFixture.get('databaseExtensions') === 'empty') {
        return null;
    }
    return (
        <React.Fragment>
            <Label>Scheduled maintenance</Label>
            <Label qa="host-database">{database}</Label>
        </React.Fragment>
    );
}

if (databasesFixture.has('databaseExtensions')) {
    configureUIFactory({
        renderDatabaseHeaderExtension: (props) => <DatabaseHeaderExtension {...props} />,
        renderDatabaseOverviewExtension: ({database}) => (
            <Alert qa="host-overview" message={database} />
        ),
    });
}

if (databasesFixture.has('deferContent')) {
    componentsRegistry.set('AsideNavigation', function DeferredNavigation(props) {
        const [ready, setReady] = React.useState(false);
        const showPage = <button onClick={() => setReady(true)}>Show page</button>;
        return <AsideNavigation {...props} content={ready ? props.content : showPage} />;
    });
}

const {store, history} = configureStore({environments: ['env-a', 'env-b']});

declare global {
    interface Window {
        onAnalyzeQuery?: (props: QueryAssistantActionProps) => void;
        controlPlaneTest: {
            navigate: (path: string) => void;
            refreshWhoami: () => void;
            /** Refetches tenant info the same way the overview polling does */
            refreshTenant: () => Promise<void>;
        };
    }
}

window.controlPlaneTest = {
    navigate: (path) => history.push(path),
    refreshWhoami: () => store.dispatch(api.util.invalidateTags(['UserData'])),
    refreshTenant: async () => {
        const search = new URLSearchParams(window.location.search);
        await store.dispatch(
            tenantApi.endpoints.getTenantInfo.initiate(
                {
                    database: search.get('database') || '',
                    clusterName: search.get('clusterName') || undefined,
                    isMetaDatabasesAvailable: true,
                    environment,
                    backend,
                },
                {forceRefetch: true, subscribe: false},
            ),
        );
    },
};

const root = document.getElementById('root');
if (!root) {
    throw new Error('Missing root');
}
ReactDOM.createRoot(root).render(<MultiClusterApp store={store} history={history} />);

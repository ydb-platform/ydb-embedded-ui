import React from 'react';

import {SparklesFill} from '@gravity-ui/icons';
import {Alert, Button, Icon, Label, Link, Text} from '@gravity-ui/uikit';
import ReactDOM from 'react-dom/client';
import {Redirect, Route} from 'react-router-dom';

import {ResponseError} from '../../src/components/Errors/ResponseError';
import type {QueryAssistantActionProps, TopicMonitoringProps} from '../../src/lib';
import {
    AppSlots,
    AsideNavigation,
    MultiClusterApp,
    TopicConsumerSelect,
    componentsRegistry,
    useTopicConsumers,
} from '../../src/lib';
import {configureStore} from '../../src/store';
import {api} from '../../src/store/reducers/api';
import {useClusterBaseInfo} from '../../src/store/reducers/cluster/cluster';
import {tenantApi} from '../../src/store/reducers/tenant/tenant';
import {backend, environment} from '../../src/store/runtimeParams';
import type {UIFactory} from '../../src/uiFactory/types';
import {configureUIFactory} from '../../src/uiFactory/uiFactory';
import {useDatabaseIdFromQuery} from '../../src/utils/hooks/useDatabaseFromQuery';
import {useDatabasesV2} from '../../src/utils/hooks/useDatabasesV2';

import '../../src/styles/index.scss';

const databasesFixture = new URLSearchParams(window.location.search);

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

configureUIFactory({
    databasesEnvironmentsConfig: databasesFixture.has('databasesFixture')
        ? {getSupportedEnvironments: () => ['env-a'], getEnvironments: () => ['env-a']}
        : undefined,
    resolveCloudName: databasesFixture.has('resolveCloudNames')
        ? window.resolveTestCloudNames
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

if (databasesFixture.has('databaseExtensions')) {
    configureUIFactory({
        renderDatabaseHeaderExtension: ({database}) => (
            <React.Fragment>
                <Label>Scheduled maintenance</Label>
                <Label qa="host-database">{database}</Label>
            </React.Fragment>
        ),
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
        resolveTestCloudNames?: UIFactory['resolveCloudName'];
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
ReactDOM.createRoot(root).render(
    <MultiClusterApp store={store} history={history}>
        <AppSlots.RoutesSlot>
            <Route exact path={['/billing/tenant', '/billing/database']}>
                <div data-qa="billing-page">Billing</div>
            </Route>
            <Redirect exact from="/partner/tenant" to="/billing/tenant" />
        </AppSlots.RoutesSlot>
    </MultiClusterApp>,
);

import React from 'react';

import {Link} from '@gravity-ui/uikit';
import ReactDOM from 'react-dom/client';

import {MultiClusterApp} from '../../src/lib';
import type {ReplicationsTabProps} from '../../src/lib';
import {configureStore} from '../../src/store';
import {selectActiveTabId, setQueryResult} from '../../src/store/reducers/query/query';
import {useTenantBaseInfo} from '../../src/store/reducers/tenant/tenant';
import type {UIFactory} from '../../src/uiFactory/types';
import {configureUIFactory} from '../../src/uiFactory/uiFactory';
import {useClusterNameFromQuery} from '../../src/utils/hooks/useDatabaseFromQuery';

import '../../src/styles/index.scss';

interface TestPanelProps {
    database: string;
    databaseId: string;
    clusterName?: string;
}

function ReplicationsPanel({database, databaseId, clusterName}: TestPanelProps) {
    const [rows, setRows] = React.useState<string[]>();
    React.useEffect(() => {
        let current = true;
        window.listTestReplications?.(clusterName, databaseId).then((result) => {
            if (current) {
                setRows(result);
            }
        });
        return () => {
            current = false;
        };
    }, [clusterName, databaseId]);

    return <div data-qa="replications-panel">{rows?.join(', ') ?? database}</div>;
}

function TestReplicationsTab({database, children}: ReplicationsTabProps) {
    const clusterName = useClusterNameFromQuery();
    const {databaseData, error} = useTenantBaseInfo(database ?? '');
    if (!database) {
        return children(null);
    }
    if (!databaseData && !error) {
        return children('loading');
    }
    if (!databaseData?.Id || error) {
        return children(null);
    }
    const params = new URLSearchParams(window.location.search);
    return children({
        title: params.get('replicationsTitle') ?? 'Replications',
        showInNavigation: !params.has('hideReplicationsMenu'),
        badge: params.has('showNewBadge') ? {text: 'New', size: 'xs', theme: 'info'} : undefined,
        content: (
            <ReplicationsPanel
                key={JSON.stringify([clusterName, databaseData.Id])}
                database={database}
                databaseId={databaseData.Id}
                clusterName={clusterName}
            />
        ),
    });
}

const databasesFixture = new URLSearchParams(window.location.search);
configureUIFactory({
    databasesEnvironmentsConfig: databasesFixture.has('databasesFixture')
        ? {getSupportedEnvironments: () => ['env-a'], getEnvironments: () => ['env-a']}
        : undefined,
    resolveCloudName: databasesFixture.has('resolveCloudNames')
        ? window.resolveTestCloudNames
        : undefined,
    emMetaAvailable: true,
    replicationsTab:
        sessionStorage.getItem('testReplicationsTab') === 'true' ? TestReplicationsTab : undefined,
    resolveUser: databasesFixture.has('resolveUsers')
        ? ({userId}) => <Link href={`/accounts/${userId}`}>user@example.test</Link>
        : undefined,
    hideNewFeaturesNotifications: {navigationV2: true},
});

const {store, history} = configureStore({environments: ['env-a', 'env-b']});

function seedQueryResult() {
    const tabId = selectActiveTabId(store.getState());
    if (!tabId) {
        return false;
    }

    store.dispatch(
        setQueryResult({
            tabId,
            result: {
                type: 'execute',
                executionId: 'test-execution',
                queryId: 'test-query',
                isLoading: false,
                data: {
                    resultSets: ['first', 'second'].map((value) => ({
                        columns: [{name: 'value', type: 'Utf8'}],
                        result: [{value}],
                    })),
                },
            },
        }),
    );
    return true;
}

declare global {
    interface Window {
        resolveTestCloudNames?: UIFactory['resolveCloudName'];
        listTestReplications?: (
            clusterName: string | undefined,
            databaseId: string,
        ) => Promise<string[]>;
        controlPlaneTest: {
            navigate: (path: string) => void;
            seedQueryResult: typeof seedQueryResult;
        };
    }
}

window.controlPlaneTest = {navigate: (path) => history.push(path), seedQueryResult};

const root = document.getElementById('root');
if (!root) {
    throw new Error('Missing root');
}
ReactDOM.createRoot(root).render(<MultiClusterApp store={store} history={history} />);

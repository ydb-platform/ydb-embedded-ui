import React from 'react';

import {Link} from '@gravity-ui/uikit';
import ReactDOM from 'react-dom/client';

import {MultiClusterApp} from '../../src/lib';
import type {ReplicationsTabProps} from '../../src/lib';
import {configureStore} from '../../src/store';
import type {UIFactory} from '../../src/uiFactory/types';
import {configureUIFactory} from '../../src/uiFactory/uiFactory';

import '../../src/styles/index.scss';

function ReplicationsPanel({database, databaseId, clusterName}: ReplicationsTabProps) {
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

const databasesFixture = new URLSearchParams(window.location.search);
configureUIFactory({
    databasesEnvironmentsConfig: databasesFixture.has('databasesFixture')
        ? {getSupportedEnvironments: () => ['env-a'], getEnvironments: () => ['env-a']}
        : undefined,
    resolveCloudName: databasesFixture.has('resolveCloudNames')
        ? window.resolveTestCloudNames
        : undefined,
    emMetaAvailable: true,
    replicationsTab: {
        render: (props) => <ReplicationsPanel {...props} />,
    },
    resolveUser: databasesFixture.has('resolveUsers')
        ? ({userId}) => <Link href={`/accounts/${userId}`}>user@example.test</Link>
        : undefined,
    hideNewFeaturesNotifications: {navigationV2: true},
});

const {store, history} = configureStore({environments: ['env-a', 'env-b']});

declare global {
    interface Window {
        resolveTestCloudNames?: UIFactory['resolveCloudName'];
        listTestReplications?: (
            clusterName: string | undefined,
            databaseId: string,
        ) => Promise<string[]>;
        controlPlaneTest: {navigate: (path: string) => void};
    }
}

window.controlPlaneTest = {navigate: (path) => history.push(path)};

const root = document.getElementById('root');
if (!root) {
    throw new Error('Missing root');
}
ReactDOM.createRoot(root).render(<MultiClusterApp store={store} history={history} />);

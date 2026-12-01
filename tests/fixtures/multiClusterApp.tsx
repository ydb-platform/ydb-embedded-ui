import ReactDOM from 'react-dom/client';

import {MultiClusterApp, configureStore, configureUIFactory} from '../../src/lib';
import {capabilitiesApi} from '../../src/store/reducers/capabilities/capabilities';
import {configureZod} from '../../src/utils/zod/configureZod';

import '../../src/styles/index.scss';

configureZod();
configureUIFactory({
    emMetaAvailable: new URLSearchParams(window.location.search).get('emMetaAuth') !== '0',
    useMetaProxy: true,
    hideNewFeaturesNotifications: {navigationV2: true},
});
const {store, history} = configureStore({singleClusterMode: false});
const container = document.getElementById('root');
if (!container) {
    throw new Error('Missing test app root');
}
if (new URLSearchParams(window.location.search).has('testDatabaseInfo')) {
    configureUIFactory({
        getAdditionalDatabaseInfoItems: ({metaCapabilities}) =>
            metaCapabilities?.['/meta/test_database_info']
                ? [{name: 'Additional details', content: 'Available'}]
                : [],
    });
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry Meta capabilities';
    retry.addEventListener('click', () => {
        store.dispatch(
            capabilitiesApi.endpoints.getMetaCapabilities.initiate(
                {},
                {forceRefetch: true, subscribe: false},
            ),
        );
    });
    container.before(retry);
}
ReactDOM.createRoot(container).render(<MultiClusterApp store={store} history={history} />);

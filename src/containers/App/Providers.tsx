import React from 'react';

import * as NiceModal from '@ebay/nice-modal-react';
import {ThemeProvider, ToasterComponent, ToasterProvider} from '@gravity-ui/uikit';
import type {Store} from '@reduxjs/toolkit';
import type {History} from 'history';
import {HelmetProvider} from 'react-helmet-async';
import {Provider} from 'react-redux';
import {Router, useHistory} from 'react-router-dom';
import type {QueryParamAdapterComponent} from 'use-query-params';
import {QueryParamProvider} from 'use-query-params';
import {ReactRouter5Adapter} from 'use-query-params/adapters/react-router-5';

import {ComponentsProvider} from '../../components/ComponentsProvider/ComponentsProvider';
import {componentsRegistry as defaultComponentsRegistry} from '../../components/ComponentsProvider/componentsRegistry';
import type {ComponentsRegistry} from '../../components/ComponentsProvider/componentsRegistry';
import {checkIsTenantPage} from '../../routes';
import {SETTING_KEYS} from '../../store/reducers/settings/constants';
import {YDB_TOASTER_CLASS_NAME} from '../../utils/constants';
import {toaster} from '../../utils/createToast';
import {useSetting} from '../../utils/hooks';

import {AppTitleProvider} from './AppTitleContext';

// The React Router 5 adapter passes only the search string to history.replace.
// Keep database deep-link fragments when tabs populate their default query params.
const QueryParamAdapter: QueryParamAdapterComponent = ({children}) => {
    const history = useHistory();
    return (
        <ReactRouter5Adapter>
            {(adapter) =>
                children({
                    get location() {
                        return adapter.location;
                    },
                    push: adapter.push,
                    replace(next) {
                        const {pathname, hash} = history.location;
                        if (hash && checkIsTenantPage(pathname)) {
                            history.replace({
                                pathname,
                                search: next.search,
                                hash,
                                state: next.state,
                            });
                        } else {
                            adapter.replace(next);
                        }
                    },
                })
            }
        </ReactRouter5Adapter>
    );
};

interface ProvidersProps {
    store: Store;
    history: History;
    componentsRegistry?: ComponentsRegistry;
    children: React.ReactNode;
    appTitle: string;
}

export function Providers({
    store,
    history,
    componentsRegistry = defaultComponentsRegistry,
    children,
    appTitle,
}: ProvidersProps) {
    return (
        <HelmetProvider>
            <Provider store={store}>
                <Router history={history}>
                    <QueryParamProvider adapter={QueryParamAdapter}>
                        <AppTitleProvider appTitle={appTitle}>
                            <Theme>
                                <ToasterProvider toaster={toaster}>
                                    <ComponentsProvider registry={componentsRegistry}>
                                        <NiceModal.Provider>{children}</NiceModal.Provider>
                                        <ToasterComponent className={YDB_TOASTER_CLASS_NAME} />
                                    </ComponentsProvider>
                                </ToasterProvider>
                            </Theme>
                        </AppTitleProvider>
                    </QueryParamProvider>
                </Router>
            </Provider>
        </HelmetProvider>
    );
}

function Theme({children}: {children: React.ReactNode}) {
    const [theme] = useSetting<string | undefined>(SETTING_KEYS.THEME);

    return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}

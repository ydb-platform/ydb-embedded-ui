import React from 'react';

import type {Store} from '@reduxjs/toolkit';
import type {History} from 'history';
import {Helmet} from 'react-helmet-async';
import type {RedirectProps, RouteProps} from 'react-router-dom';
import {Redirect, matchPath, useLocation} from 'react-router-dom';

import {FullscreenProvider} from '../../components/Fullscreen/FullscreenContext';
import {useSlots} from '../../components/slots';
import routes from '../../routes';
import {SETTING_KEYS} from '../../store/reducers/settings/constants';
import {getSettingValue} from '../../store/reducers/settings/settings';
import {uiFactory} from '../../uiFactory/uiFactory';
import {useTypedSelector} from '../../utils/hooks/useTypedSelector';
import {DatabaseRouteContext} from '../Tenant/TenantContext';
import type {YDBEmbeddedUISettings} from '../UserSettings/settings';

import {useAppTitle} from './AppTitleContext';
import ContentWrapper, {Content} from './Content';
import {NavigationWrapper} from './NavigationWrapper';
import {Providers} from './Providers';
import {RoutesSlot} from './appSlots';
import {getDatabaseRedirect} from './legacyRedirects';

import './App.scss';

const defaultAppTitle = 'YDB Monitoring';

export interface AppProps {
    store: Store;
    history: History;
    userSettings?: YDBEmbeddedUISettings;
    children?: React.ReactNode;
    appTitle?: string;
}

function App({store, history, children, userSettings, appTitle = defaultAppTitle}: AppProps) {
    const ChatPanel = uiFactory.renderChatPanel;

    return (
        <Providers store={store} history={history} appTitle={appTitle}>
            <AppContent userSettings={userSettings}>{children}</AppContent>
            {ChatPanel && <ChatPanel />}
        </Providers>
    );
}

// Match the same Route and Redirect children as the Switch in Content before
// normalizing a database URL. A host can own a path such as /billing/tenant.
function matchesHostRoute(pathname: string, children: React.ReactNode) {
    return React.Children.toArray(children).some((route) => {
        if (!React.isValidElement<RouteProps & Pick<RedirectProps, 'from'>>(route)) {
            return false;
        }
        const path = route.props.path || route.props.from;
        return !path || Boolean(matchPath(pathname, {...route.props, path}));
    });
}

function AppContent({
    userSettings,
    children,
}: {
    userSettings?: YDBEmbeddedUISettings;
    children?: React.ReactNode;
}) {
    const {appTitle} = useAppTitle();
    const singleClusterMode = useTypedSelector((state) => state.singleClusterMode);
    const fullscreenRootRef = React.useRef<HTMLDivElement>(null);
    const slots = useSlots({children});
    const location = useLocation();
    const initialPage = useTypedSelector((state) =>
        getSettingValue(state, SETTING_KEYS.TENANT_INITIAL_PAGE),
    );
    const isHostRoute = matchesHostRoute(location.pathname, slots.get(RoutesSlot)?.rendered);
    const redirect = isHostRoute ? undefined : getDatabaseRedirect(location, initialPage);
    const page = !isHostRoute && matchPath(location.pathname, routes.tenant) ? 'database' : 'other';

    return (
        <React.Fragment>
            <Helmet defaultTitle={appTitle} titleTemplate={`%s — ${appTitle}`}>
                {singleClusterMode && (
                    <link
                        rel="stylesheet"
                        href="https://fonts.googleapis.com/css2?family=Rubik&display=swap"
                    />
                )}
            </Helmet>
            <FullscreenProvider fullscreenRootRef={fullscreenRootRef}>
                <DatabaseRouteContext.Provider value={redirect ? 'redirect' : page}>
                    {/* Keep the sidebar mounted even when the host defers rendering its content. */}
                    {redirect && <Redirect to={{...redirect, state: location.state}} />}
                    <ContentWrapper>
                        <NavigationWrapper
                            singleClusterMode={singleClusterMode}
                            userSettings={userSettings}
                        >
                            {!redirect && (
                                <Content singleClusterMode={singleClusterMode} slots={slots} />
                            )}
                            <div ref={fullscreenRootRef}></div>
                        </NavigationWrapper>
                    </ContentWrapper>
                </DatabaseRouteContext.Provider>
            </FullscreenProvider>
        </React.Fragment>
    );
}

export default App;

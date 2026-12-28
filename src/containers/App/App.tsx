import React from 'react';

import type {Store} from '@reduxjs/toolkit';
import type {History} from 'history';
import {Helmet} from 'react-helmet-async';
import {Redirect, useLocation} from 'react-router-dom';

import {FullscreenProvider} from '../../components/Fullscreen/FullscreenContext';
import {checkIsTenantPage} from '../../routes';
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
    const location = useLocation();
    const initialPage = useTypedSelector((state) =>
        getSettingValue(state, SETTING_KEYS.TENANT_INITIAL_PAGE),
    );
    const redirect = getDatabaseRedirect(location, initialPage);
    const page = checkIsTenantPage(location.pathname) ? 'database' : 'other';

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
                                <Content singleClusterMode={singleClusterMode}>{children}</Content>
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

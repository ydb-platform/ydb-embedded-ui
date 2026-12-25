import {RuntimeUnavailableLabel} from '../Tenant/DatabaseAvailability/RuntimeUnavailableLabel';

import {HeaderBreadcrumbs} from './HeaderBreadcrumbs';
import {HeaderLeftControls} from './HeaderLeftControls';
import {HeaderRightControls} from './HeaderRightControls';
import {PDiskLeftControls} from './PDiskLeftControls';
import {StorageGroupLeftControls} from './StorageGroupLeftControls';
import {VDiskLeftControls} from './VDiskLeftControls';
import {b} from './constants';
import {useHeaderBreadcrumbs} from './hooks/useHeaderBreadcrumbs';
import {useHeaderData} from './hooks/useHeaderData';
import {useHeaderPageContext} from './hooks/useHeaderPageContext';

import './Header.scss';

export function Header() {
    const {
        metaCapabilitiesLoaded,
        page,
        pageBreadcrumbsOptions,
        singleClusterMode,
        isViewerUser,
        databasesPageAvailable,
        isV2NavigationEnabled,
        savedHomePageTab,
        savedDatabasesEnvironment,
        homePageTabFromPath,
        database,
        clusterName,
        isDatabasePage,
        isClusterPage,
        isHomePage,
        isDatabasesHomePage,
        isClustersHomePage,
    } = useHeaderPageContext();

    const {
        clusterTitle,
        isAddClusterAvailable,
        handleEditCluster,
        handleDeleteCluster,
        databaseData,
        canRenderDatabaseExtension,
        isDatabaseDataLoading,
        isRuntimeUnavailable,
        clusterLinks,
        databaseLinks,
        prepareTenantBackend,
    } = useHeaderData({
        metaCapabilitiesLoaded,
        database,
        clusterName,
        isDatabasePage,
        isClustersHomePage,
    });

    const breadcrumbItems = useHeaderBreadcrumbs({
        page,
        pageBreadcrumbsOptions,
        singleClusterMode,
        isViewerUser,
        isV2NavigationEnabled,
        homePageTabFromPath,
        savedHomePageTab,
        savedDatabasesEnvironment,
        databasesPageAvailable,
        clusterTitle,
        isClustersHomePage,
        isDatabasesHomePage,
    });

    if (!metaCapabilitiesLoaded) {
        return null;
    }

    const renderLeftControls = () => {
        if (page === 'storageGroup') {
            return <StorageGroupLeftControls />;
        }
        if (page === 'vDisk') {
            return <VDiskLeftControls />;
        }
        if (page === 'pDisk') {
            return <PDiskLeftControls />;
        }
        if (!database || !isDatabasePage) {
            return null;
        }
        if (isV2NavigationEnabled) {
            return (
                <HeaderLeftControls
                    database={database}
                    databaseData={databaseData}
                    canRenderDatabaseExtension={canRenderDatabaseExtension}
                    isDatabaseDataLoading={isDatabaseDataLoading}
                    isRuntimeUnavailable={isRuntimeUnavailable}
                />
            );
        }
        // The previous navigation has no database controls here, the outage is still reported
        return isRuntimeUnavailable ? (
            <div className={b('left-controls')}>
                <RuntimeUnavailableLabel />
            </div>
        ) : null;
    };

    return (
        <header className={b()}>
            <HeaderBreadcrumbs
                breadcrumbItems={breadcrumbItems}
                endContent={renderLeftControls()}
            />

            <HeaderRightControls
                clusterName={clusterName}
                database={database}
                databaseData={databaseData}
                isDatabasePage={isDatabasePage}
                isClusterPage={isClusterPage}
                isHomePage={isHomePage}
                isClustersHomePage={isClustersHomePage}
                isDatabaseDataLoading={isDatabaseDataLoading}
                isAddClusterAvailable={isAddClusterAvailable}
                isV2NavigationEnabled={isV2NavigationEnabled}
                isViewerUser={isViewerUser}
                prepareTenantBackend={prepareTenantBackend}
                clusterLinks={clusterLinks}
                databaseLinks={databaseLinks}
                handleEditCluster={handleEditCluster}
                handleDeleteCluster={handleDeleteCluster}
            />
        </header>
    );
}

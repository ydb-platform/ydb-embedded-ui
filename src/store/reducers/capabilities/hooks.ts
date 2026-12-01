import {useRouteMatch} from 'react-router-dom';

import routes from '../../../routes';
import type {
    Capability,
    FeatureSetting,
    MetaCapability,
    SecuritySetting,
} from '../../../types/api/capabilities';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useSetting, useTypedSelector} from '../../../utils/hooks';
import {useDatabaseFromQuery} from '../../../utils/hooks/useDatabaseFromQuery';
import {useClusterBaseInfo} from '../cluster/cluster';
import {SETTING_KEYS} from '../settings/constants';

import {
    capabilitiesApi,
    selectBridgeModeEnabled,
    selectCapabilityVersion,
    selectDatabaseCapabilities,
    selectFeatureSetting,
    selectGraphShardExists,
    selectMetaCapabilities,
    selectMetaCapabilityVersion,
    selectSecuritySetting,
} from './capabilities';

export function useCapabilitiesQuery() {
    const database = useDatabaseFromQuery();

    return capabilitiesApi.useGetClusterCapabilitiesQuery({database});
}

export function useCapabilitiesLoaded() {
    const database = useDatabaseFromQuery();

    const {data, error} = useTypedSelector((state) => selectDatabaseCapabilities(state, database));

    // If capabilities endpoint is not available, request finishes with error
    // That means no new features are available
    return Boolean(data || error);
}

export function useAllCapabilitiesLoaded() {
    // It is always true if there is no meta, since request finishes with an error
    const metaCapabilitiesLoaded = useMetaCapabilitiesLoaded();
    const capabilitiesLoaded = useCapabilitiesLoaded();

    return metaCapabilitiesLoaded && capabilitiesLoaded;
}

const useGetFeatureVersion = (feature: Capability) => {
    const database = useDatabaseFromQuery();

    return useTypedSelector((state) => selectCapabilityVersion(state, feature, database) || 0);
};

export const useGetMetaFeatureVersion = (feature: MetaCapability) => {
    return useTypedSelector((state) => selectMetaCapabilityVersion(state, feature) || 0);
};

export const useSchemaTopicDataAvailable = () => {
    return useGetMetaFeatureVersion('/meta/schema_topic_data') >= 1;
};

export const useOidcAvailable = () => {
    const authorizeAvailable = useGetMetaFeatureVersion('/meta/oidc/authorize') >= 1;
    const callbackAvailable = useGetMetaFeatureVersion('/meta/oidc/callback') >= 1;

    return authorizeAvailable && callbackAvailable;
};

export const useCreateDirectoryFeatureAvailable = () => {
    return useGetFeatureVersion('/scheme/directory') > 0;
};

export const useDiskPagesAvailable = () => {
    // New PDisk (info, restart) and VDisk (evict) handlers was made at the same time
    // It's enough to check only pdisk handler
    return useGetFeatureVersion('/pdisk/info') > 0;
};

export const useTracingLevelOptionAvailable = () => {
    return useGetFeatureVersion('/viewer/query') > 2;
};

export const useStorageStatsAvailable = () => {
    return useGetFeatureVersion('/viewer/storage_stats') > 0;
};

export const useDetailedStorageViewAvailable = () => {
    const clusterInfo = useClusterBaseInfo();

    return uiFactory.isDetailedStorageViewAvailable?.({clusterInfo});
};

export const useNewStorageViewEnabled = () => {
    const [enabled] = useSetting(SETTING_KEYS.ENABLE_NEW_STORAGE_VIEW, false);
    const detailedStorageViewAvailable = useDetailedStorageViewAvailable();

    return enabled && detailedStorageViewAvailable;
};

export const useBlobIndexStatWithVdiskId = () => {
    return useGetFeatureVersion('/vdisk/blobindexstat') > 1;
};

export const useStorageGroupsHandlerHasGrouping = () => {
    return useGetFeatureVersion('/storage/groups') > 4;
};

export const useStorageGroupsHandlerHasBridgeSyncStatus = () => {
    return useGetFeatureVersion('/storage/groups') >= 17;
};

export const useStorageGroupsHandlerHasBridgeMode = () => {
    return useGetFeatureVersion('/storage/groups') >= 18;
};

const useStorageGroupsHandlerV19 = () => {
    return useGetFeatureVersion('/storage/groups') >= 19;
};

export const useStorageGroupsHandlerHasBridgeModeSorting = useStorageGroupsHandlerV19;

export const useStorageGroupsHandlerHasBridgeSyncDetails = useStorageGroupsHandlerV19;

export const useViewerTenantInfoHasBridgeFields = () => {
    return useGetFeatureVersion('/viewer/tenantinfo') >= 7;
};

export const useViewerNodesAliveFilterAvailable = () => {
    return useGetFeatureVersion('/viewer/nodes/alive') >= 1;
};

export const useViewerNodesHandlerHasGrouping = () => {
    return useGetFeatureVersion('/viewer/nodes') > 6;
};

export const useViewerNodesHandlerHasGroupingBySystemState = () => {
    return useGetFeatureVersion('/viewer/nodes') > 11;
};

export const useViewerNodesHandlerHasNetworkStats = () => {
    return useGetFeatureVersion('/viewer/nodes') > 13;
};

// Before this version handler has very big response size if nodes quantity is more than 100
// Response size could be up to 20-30MB, it loads very long and freezes UI
// It is not very common for databases, but an often case for clusters
export const useNodesHandlerHasWorkingClusterNetworkStats = () => {
    return useGetFeatureVersion('/viewer/nodes') >= 16;
};

// From this version the handler adds `filter-not-applied` to Problems when it drops a filter.
// Before it a dropped storage filter can only be guessed from the `bsc-storage-*` problems
export const useViewerNodesHandlerReportsDroppedFilters = () => {
    return useGetFeatureVersion('/viewer/nodes') >= 23;
};

export const useViewerPeersHandlerAvailable = () => {
    return useGetFeatureVersion('/viewer/peers') > 0;
};

export const useFeatureFlagsAvailable = () => {
    return useGetFeatureVersion('/viewer/feature_flags') > 1;
};
export const useClusterDashboardAvailable = () => {
    return useGetFeatureVersion('/viewer/cluster') > 4;
};

export const useSnapshotReadWriteAvailable = () => {
    return useGetFeatureVersion('/viewer/query') >= 11;
};

export const useExecuteQueryAndForgetAvailable = () => {
    return useGetFeatureVersion('/viewer/query') >= 12;
};

export const useStreamingAvailable = () => {
    return useGetFeatureVersion('/viewer/query') >= 8;
};
export const useBaseConfigAvailable = () => {
    return useGetFeatureVersion('/viewer/config') >= 1;
};

export const useConfigAvailable = () => {
    const isBaseConfigsAvailable = useBaseConfigAvailable();
    const isFeaturesAvailable = useFeatureFlagsAvailable();
    return isBaseConfigsAvailable || isFeaturesAvailable;
};

export const useEditAccessAvailable = () => {
    return useGetFeatureVersion('/viewer/acl') >= 2 && !uiFactory.hideGrantAccess;
};

const ACL_NON_DEFAULT_INHERITANCE_REVOCATION_VERSION = 3;

export const useNonDefaultAclInheritanceRevocationAvailable = () => {
    return useGetFeatureVersion('/viewer/acl') >= ACL_NON_DEFAULT_INHERITANCE_REVOCATION_VERSION;
};

export const useViewerTopicDataAvailable = () => {
    return useGetFeatureVersion('/viewer/topic_data') >= 1;
};

export const useTopicDataAvailable = () => {
    const schemaTopicDataAvailable = useSchemaTopicDataAvailable();
    const viewerTopicDataAvailable = useViewerTopicDataAvailable();

    return schemaTopicDataAvailable || viewerTopicDataAvailable;
};

const useGetSecuritySetting = (feature: SecuritySetting) => {
    const database = useDatabaseFromQuery();

    return useTypedSelector((state) => selectSecuritySetting(state, feature, database));
};

const useGetFeatureSetting = (feature: FeatureSetting) => {
    const database = useDatabaseFromQuery();

    return useTypedSelector((state) => selectFeatureSetting(state, feature, database));
};

export const useAnalyzeOperationAvailable = () => {
    const operationListVersion = useGetFeatureVersion('/operation/list');
    const analyzeLongRunningOperationEnabled = useGetFeatureSetting(
        'EnableAnalyzeLongRunningOperation',
    );

    return operationListVersion >= 2 && Boolean(analyzeLongRunningOperationEnabled);
};

export const useTabletDevUiSecurePath = () => {
    const database = useDatabaseFromQuery();

    return useTypedSelector((state) => {
        const {data, isError} = selectDatabaseCapabilities(state, database);
        return !isError && data?.Settings?.Features?.EnableTabletDevUiSecurePath === true;
    });
};

export const useGraphShardExists = () => {
    const database = useDatabaseFromQuery();

    return useTypedSelector((state) => selectGraphShardExists(state, database));
};

export const useBridgeModeEnabled = () => {
    const database = useDatabaseFromQuery();
    const enabled = useTypedSelector((state) => selectBridgeModeEnabled(state, database));
    return Boolean(enabled);
};

export const useStorageGroupsBridgeModeEnabled = () => {
    const database = useDatabaseFromQuery();
    const databasePage = useRouteMatch({path: routes.database, exact: true});

    return useTypedSelector((state) => {
        const databaseFlag =
            database && databasePage
                ? selectDatabaseCapabilities(state, database).data?.Settings?.Database
                      ?.BridgeModeEnabled
                : undefined;
        return Boolean(databaseFlag ?? selectBridgeModeEnabled(state, database));
    });
};

export const useNodesBridgePileGroupingAvailable = () => {
    const bridgeModeEnabled = useBridgeModeEnabled();
    const viewerNodesVersion = useGetFeatureVersion('/viewer/nodes');
    return bridgeModeEnabled && viewerNodesVersion >= 18;
};

export const useClusterWithoutAuthInUI = () => {
    return useGetSecuritySetting('UseLoginProvider') === false;
};

export const useLoginWithDatabase = () => {
    return useGetSecuritySetting('DomainLoginOnly') === false;
};

export function useMetaCapabilitiesQuery() {
    capabilitiesApi.useGetMetaCapabilitiesQuery({});
}

export function useMetaCapabilitiesLoaded() {
    const {data, error} = useTypedSelector(selectMetaCapabilities);

    // If capabilities endpoint is not available, request finishes with error
    // That means no new features are available
    return Boolean(data || error);
}

export const useMetaEnvironmentsAvailable = () => {
    return Boolean(uiFactory.databasesEnvironmentsConfig);
};

export const useMultiTabQueryEditorEnabled = () => {
    return Boolean(uiFactory.enableMultiTabQueryEditor);
};

export const useEmMetaAvailable = () => {
    return Boolean(uiFactory.emMetaAvailable);
};

export const useBlobStorageCapacityMetricsAvailable = () => {
    const hasStorageGroups = useGetFeatureVersion('/storage/groups') >= 10;
    const hasViewerNodes = useGetFeatureVersion('/viewer/nodes') >= 20;

    return hasStorageGroups && hasViewerNodes;
};

export const useBlobStorageCapacityMetricsEnabled = () => {
    const available = useBlobStorageCapacityMetricsAvailable();
    const [enabled] = useSetting(SETTING_KEYS.ENABLE_BLOB_STORAGE_CAPACITY_METRICS, false);

    return enabled && available;
};

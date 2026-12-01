import {
    usePageBridgeModeEnabled,
    useStorageGroupsHandlerHasBridgeSyncStatus,
} from '../../../store/reducers/capabilities/hooks';

export function useStorageGroupsBridgeGrouping() {
    const bridgeModeEnabled = usePageBridgeModeEnabled();
    const handlerHasBridgeSyncStatus = useStorageGroupsHandlerHasBridgeSyncStatus();
    return {
        bridgeModeEnabled,
        bridgeSyncGroupingAvailable: bridgeModeEnabled && handlerHasBridgeSyncStatus,
    };
}

import {
    useStorageGroupsBridgeModeEnabled,
    useStorageGroupsHandlerHasBridgeSyncStatus,
} from '../../../store/reducers/capabilities/hooks';

export function useStorageGroupsBridgeGrouping() {
    const bridgeModeEnabled = useStorageGroupsBridgeModeEnabled();
    const handlerHasBridgeSyncStatus = useStorageGroupsHandlerHasBridgeSyncStatus();
    return {
        bridgeModeEnabled,
        bridgeSyncGroupingAvailable: bridgeModeEnabled && handlerHasBridgeSyncStatus,
    };
}

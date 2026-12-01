import React from 'react';

import {
    useBlobStorageCapacityMetricsEnabled,
    useBridgeModeEnabled,
    useStorageGroupsHandlerHasBridgeMode,
    useStorageGroupsHandlerHasBridgeModeSorting,
    useStorageGroupsHandlerHasBridgeSyncStatus,
} from '../../../../store/reducers/capabilities/hooks';
import {VISIBLE_ENTITIES} from '../../../../store/reducers/storage/constants';
import {
    useIsUserAllowedToMakeChanges,
    useIsViewerUser,
} from '../../../../utils/hooks/useIsUserAllowedToMakeChanges';
import {useSelectedColumns} from '../../../../utils/hooks/useSelectedColumns';
import {useIsStorageExpertMode} from '../../useStorageQueryParams';

import {getStorageGroupsColumns} from './columns';
import type {StorageGroupsColumnId} from './constants';
import {
    CAPACITY_METRICS_USER_SETTINGS_COLUMNS_IDS,
    DEFAULT_STORAGE_GROUPS_COLUMNS,
    MONITORING_USER_COLUMNS_IDS,
    REQUIRED_STORAGE_GROUPS_COLUMNS,
    STORAGE_GROUPS_COLUMNS_IDS,
    STORAGE_GROUPS_COLUMNS_TITLES,
    STORAGE_GROUPS_SELECTED_COLUMNS_LS_KEY,
    VIEWER_USER_COLUMNS_IDS,
} from './constants';
import type {GetStorageGroupsColumnsParams} from './types';

export function useStorageGroupsSelectedColumns({
    visibleEntities,
    viewContext,
}: GetStorageGroupsColumnsParams) {
    const isUserAllowedToMakeChanges = useIsUserAllowedToMakeChanges();
    const isViewerUser = useIsViewerUser();
    const bridgeModeEnabled = useBridgeModeEnabled();
    const handlerHasBridgeModeSorting = useStorageGroupsHandlerHasBridgeModeSorting();
    const bridgeModeSortingAvailable = bridgeModeEnabled && handlerHasBridgeModeSorting;
    const handlerHasBridgeMode = useStorageGroupsHandlerHasBridgeMode();
    const handlerHasBridgeSyncStatus = useStorageGroupsHandlerHasBridgeSyncStatus();
    const blobMetricsEnabled = useBlobStorageCapacityMetricsEnabled();
    const isStorageExpertMode = useIsStorageExpertMode();
    const isVDisksPDisksColumnAvailable = Boolean(isUserAllowedToMakeChanges);

    const bridgeColumns = React.useMemo(
        () => [
            {
                id: STORAGE_GROUPS_COLUMNS_IDS.BridgeMode,
                available: bridgeModeEnabled && handlerHasBridgeMode,
            },
            {id: STORAGE_GROUPS_COLUMNS_IDS.PileName, available: bridgeModeEnabled},
            {
                id: STORAGE_GROUPS_COLUMNS_IDS.BridgeSyncStatus,
                available: bridgeModeEnabled && handlerHasBridgeSyncStatus,
            },
        ],
        [bridgeModeEnabled, handlerHasBridgeMode, handlerHasBridgeSyncStatus],
    );

    const skippedColumnIds = React.useMemo(() => {
        const skipped: StorageGroupsColumnId[] = bridgeColumns
            .filter(({available}) => !available)
            .map(({id}) => id);

        if (!blobMetricsEnabled) {
            skipped.push(...CAPACITY_METRICS_USER_SETTINGS_COLUMNS_IDS);
        }

        if (blobMetricsEnabled) {
            skipped.push(STORAGE_GROUPS_COLUMNS_IDS.Usage);
        }

        if (!isUserAllowedToMakeChanges) {
            skipped.push(...MONITORING_USER_COLUMNS_IDS);

            if (!isViewerUser) {
                skipped.push(...VIEWER_USER_COLUMNS_IDS);
            }
        }

        return skipped;
    }, [bridgeColumns, blobMetricsEnabled, isUserAllowedToMakeChanges, isViewerUser]);

    const columns = React.useMemo(() => {
        const allColumns = getStorageGroupsColumns({
            viewContext,
            isAllVDisksLayout,
            isAllPDisksLayout,
            bridgeModeSortingAvailable,
        });

        return allColumns.filter((column) => !skippedColumnIds.some((id) => id === column.name));
    }, [
        bridgeModeSortingAvailable,
        isAllPDisksLayout,
        isAllVDisksLayout,
        skippedColumnIds,
        viewContext,
    ]);

    const stickyColumns = React.useMemo(() => {
        const sticky = [...REQUIRED_STORAGE_GROUPS_COLUMNS];

        if (visibleEntities === VISIBLE_ENTITIES.missing) {
            sticky.push(STORAGE_GROUPS_COLUMNS_IDS.Degraded);
        }

        if (visibleEntities === VISIBLE_ENTITIES.space && !blobMetricsEnabled) {
            sticky.push(STORAGE_GROUPS_COLUMNS_IDS.DiskSpace);
        }

        return sticky;
    }, [blobMetricsEnabled, visibleEntities]);

    const requiredColumns = React.useMemo(() => {
        const required = [...REQUIRED_STORAGE_GROUPS_COLUMNS];

        if (visibleEntities === VISIBLE_ENTITIES.missing) {
            required.push(STORAGE_GROUPS_COLUMNS_IDS.Degraded);
        }

        if (visibleEntities === VISIBLE_ENTITIES.space) {
            required.push(STORAGE_GROUPS_COLUMNS_IDS.DiskSpace);
        }

        return required;
    }, [visibleEntities]);

    const defaultColumns = React.useMemo(() => {
        const defaultStorageGroupsColumns = isStorageExpertMode
            ? [...DEFAULT_STORAGE_GROUPS_COLUMNS, STORAGE_GROUPS_COLUMNS_IDS.VDisksPDisks]
            : DEFAULT_STORAGE_GROUPS_COLUMNS;

        return [
            ...defaultStorageGroupsColumns,
            ...bridgeColumns.filter(({available}) => available).map(({id}) => id),
        ];
    }, [bridgeColumns, isStorageExpertMode]);

    const selectedColumns = useSelectedColumns(
        columns,
        STORAGE_GROUPS_SELECTED_COLUMNS_LS_KEY,
        STORAGE_GROUPS_COLUMNS_TITLES,
        defaultColumns,
        requiredColumns,
    );

    const shouldUseExpertDisksColumn =
        isStorageExpertMode &&
        isVDisksPDisksColumnAvailable &&
        selectedColumns.columnsToShow.some(
            ({name}) => name === STORAGE_GROUPS_COLUMNS_IDS.VDisksPDisks,
        );
    const shouldHideVDisksSelectorOption =
        isStorageExpertMode &&
        isVDisksPDisksColumnAvailable &&
        (!selectedColumns.columnsToShow.some(
            ({name}) => name === STORAGE_GROUPS_COLUMNS_IDS.VDisks,
        ) ||
            shouldUseExpertDisksColumn);

    return React.useMemo(() => {
        if (!shouldUseExpertDisksColumn && !shouldHideVDisksSelectorOption) {
            return selectedColumns;
        }

        return {
            ...selectedColumns,
            columnsToShow: shouldUseExpertDisksColumn
                ? selectedColumns.columnsToShow.filter(
                      ({name}) => name !== STORAGE_GROUPS_COLUMNS_IDS.VDisks,
                  )
                : selectedColumns.columnsToShow,
            columnsToSelect: shouldHideVDisksSelectorOption
                ? selectedColumns.columnsToSelect.filter(
                      ({id}) => id !== STORAGE_GROUPS_COLUMNS_IDS.VDisks,
                  )
                : selectedColumns.columnsToSelect,
        };
    }, [selectedColumns, shouldHideVDisksSelectorOption, shouldUseExpertDisksColumn]);
}

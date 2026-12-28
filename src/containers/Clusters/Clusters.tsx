import React from 'react';

import {Magnifier} from '@gravity-ui/icons';
import DataTable from '@gravity-ui/react-data-table';
import {Flex, Icon, Select, Text} from '@gravity-ui/uikit';

import {ResponseError} from '../../components/Errors/ResponseError';
import {ResizeableDataTable} from '../../components/ResizeableDataTable/ResizeableDataTable';
import {TableColumnSetup} from '../../components/TableColumnSetup/TableColumnSetup';
import {TableWithControlsLayout} from '../../components/TableWithControlsLayout/TableWithControlsLayout';
import {useEmMetaAvailable} from '../../store/reducers/capabilities/hooks';
import {changeClustersFilters, clustersApi} from '../../store/reducers/clusters/clusters';
import {
    filterClusters,
    filterClustersByAvailability,
    selectAvailabilityFilter,
    selectGalaxyFilter,
    selectServiceFilter,
    selectStatusFilter,
    selectVersionFilter,
} from '../../store/reducers/clusters/selectors';
import type {ClusterAvailability, PreparedCluster} from '../../store/reducers/clusters/types';
import {uiFactory} from '../../uiFactory/uiFactory';
import {DEFAULT_TABLE_SETTINGS, EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';
import {useAutoRefreshInterval, useTypedDispatch, useTypedSelector} from '../../utils/hooks';
import {useIsUserAllowedToMakeChanges} from '../../utils/hooks/useIsUserAllowedToMakeChanges';
import {useSelectedColumns} from '../../utils/hooks/useSelectedColumns';
import {getMinorVersion} from '../../utils/versions';
import {HomePageSearch} from '../HomePage/HomePageSearch';

import {ClusterDrawerHealthcheck} from './ClusterDrawerHealthcheck';
import {CLUSTERS_COLUMNS_WIDTH_LS_KEY, getClustersColumns} from './columns';
import {
    CLUSTERS_SELECTED_COLUMNS_KEY,
    COLUMNS_NAMES,
    COLUMNS_TITLES,
    DEFAULT_COLUMNS,
} from './constants';
import i18n from './i18n';
import {b} from './shared';
import {useClustersQueryParams} from './useClustersQueryParams';
import {calculateClusterPath} from './utils';

import './Clusters.scss';

interface FilterOption {
    value: string;
    content: string;
}

function toFilterOptions(values: Iterable<string>, selected: string[]): FilterOption[] {
    // Keep selected values in options so they stay visible and can be unchecked
    // even if no cluster matching current availability filter has them
    const uniqValues = new Set(values);
    selected.forEach((value) => uniqValues.add(value));

    return Array.from(uniqValues).map((value) => ({value, content: value}));
}

interface ClustersProps {
    scrollContainerRef: React.RefObject<HTMLElement>;
}

export function Clusters({scrollContainerRef}: ClustersProps) {
    const [autoRefreshInterval] = useAutoRefreshInterval();
    const query = clustersApi.useGetClustersListQuery(undefined, {
        pollingInterval: autoRefreshInterval,
    });
    // The full list waits for every cluster to respond, so it could be slow.
    // Until it is loaded, render the table with clusters from meta database
    const baseQuery = clustersApi.useGetClustersBaseListQuery(undefined, {
        skip: query.data !== undefined,
    });
    const clusters = query.data ?? baseQuery.data;
    // query.error is preserved during refetch, so cells do not blink on retries after an error
    const isDetailsLoading = query.data === undefined && !query.error;

    const dispatch = useTypedDispatch();

    const emMetaAvailable = useEmMetaAvailable();
    const isMonitoringAllowed = useIsUserAllowedToMakeChanges();
    const healthcheckAvailable = !emMetaAvailable || isMonitoringAllowed;
    const isEditClusterAvailable = emMetaAvailable && uiFactory.onEditCluster !== undefined;
    const isDeleteClusterAvailable = emMetaAvailable && uiFactory.onDeleteCluster !== undefined;

    const {search, handleSearchChange} = useClustersQueryParams();
    const status = useTypedSelector(selectStatusFilter);
    const service = useTypedSelector(selectServiceFilter);
    const version = useTypedSelector(selectVersionFilter);
    const galaxy = useTypedSelector(selectGalaxyFilter);
    const availability = useTypedSelector(selectAvailabilityFilter);

    const changeStatus = (value: string[]) => {
        dispatch(changeClustersFilters({status: value}));
    };
    const changeService = (value: string[]) => {
        dispatch(changeClustersFilters({service: value}));
    };
    const changeVersion = (value: string[]) => {
        dispatch(changeClustersFilters({version: value}));
    };
    const changeGalaxy = (value: string[]) => {
        dispatch(changeClustersFilters({galaxy: value}));
    };
    const changeAvailability = (value: string[]) => {
        dispatch(
            changeClustersFilters({
                availability: value.filter(
                    (item): item is ClusterAvailability =>
                        item === 'available' || item === 'unavailable',
                ),
            }),
        );
    };

    const [healthcheckClusterName, setHealthcheckClusterName] = React.useState<string | undefined>(
        undefined,
    );
    const handleStatusClick = React.useCallback((row: {name?: string}) => {
        if (row.name) {
            setHealthcheckClusterName(row.name);
        }
    }, []);
    const handleDrawerClose = React.useCallback(() => {
        setHealthcheckClusterName(undefined);
    }, []);
    const openCluster = React.useCallback((row: PreparedCluster) => {
        window.location.assign(calculateClusterPath(row));
    }, []);
    const rawColumns = React.useMemo(() => {
        return getClustersColumns({
            healthcheckAvailable: Boolean(healthcheckAvailable),
            isEditClusterAvailable,
            isDeleteClusterAvailable,
            onStatusClick: healthcheckAvailable ? handleStatusClick : undefined,
            isDetailsLoading,
        });
    }, [
        isDeleteClusterAvailable,
        isEditClusterAvailable,
        handleStatusClick,
        healthcheckAvailable,
        isDetailsLoading,
    ]);

    const hasUnavailableClusters = clusters?.some(
        (cluster) => cluster.settings?.unavailable === true,
    );
    const showAvailabilityFilter =
        hasUnavailableClusters || availability.length !== 1 || availability[0] !== 'available';
    const availabilityOptions = [
        {value: 'available', content: i18n('value_available')},
        {value: 'unavailable', content: i18n('value_unavailable')},
    ];
    const availabilitySummary =
        availability.length === availabilityOptions.length
            ? i18n('controls_select-placeholder')
            : availabilityOptions.find((option) => option.value === availability[0])?.content;

    // Check which columns have data across all clusters
    const {hasAnyStatus, hasAnyService, hasAnyGalaxy} = React.useMemo(() => {
        if (!clusters || clusters.length === 0) {
            return {hasAnyStatus: true, hasAnyService: true, hasAnyGalaxy: true};
        }

        return {
            hasAnyStatus: clusters.some((cluster) => cluster.status),
            hasAnyService: clusters.some((cluster) => cluster.service),
            hasAnyGalaxy: clusters.some((cluster) => cluster.galaxy),
        };
    }, [clusters]);

    const {columnsToShow, columnsToSelect, setColumns, selectedColumnIds} = useSelectedColumns(
        rawColumns,
        CLUSTERS_SELECTED_COLUMNS_KEY,
        COLUMNS_TITLES,
        DEFAULT_COLUMNS,
        [COLUMNS_NAMES.TITLE],
    );

    // Filter out empty columns that user has NOT explicitly selected
    // This hides them from both the table and the column selector
    const filteredColumnsToSelect = React.useMemo(() => {
        return columnsToSelect.filter((column) => {
            // If user explicitly selected this column, always show it
            if (selectedColumnIds.has(column.id)) {
                return true;
            }

            // Otherwise, hide empty columns
            if (column.id === COLUMNS_NAMES.STATUS && !hasAnyStatus) {
                return false;
            }
            if (column.id === COLUMNS_NAMES.SERVICE && !hasAnyService) {
                return false;
            }
            if (column.id === COLUMNS_NAMES.GALAXY && !hasAnyGalaxy) {
                return false;
            }
            return true;
        });
    }, [columnsToSelect, selectedColumnIds, hasAnyStatus, hasAnyService, hasAnyGalaxy]);

    // Filter columns to show based on filtered selector
    const filteredColumnsToShow = React.useMemo(() => {
        const allowedColumnIds = new Set(filteredColumnsToSelect.map((col) => col.id));
        return columnsToShow.filter((column) => allowedColumnIds.has(column.name));
    }, [columnsToShow, filteredColumnsToSelect]);

    // Filter options are built only from clusters matching selected availability,
    // so e.g. values of unavailable clusters are not offered when only available ones are shown
    const clustersForFilterOptions = React.useMemo(() => {
        return filterClustersByAvailability(clusters ?? [], availability);
    }, [clusters, availability]);

    const {servicesToSelect, versions, galaxiesToSelect} = React.useMemo(() => {
        const clustersServices = new Set<string>();
        const uniqVersions = new Set<string>();
        const clustersGalaxies = new Set<string>();

        clustersForFilterOptions.forEach((cluster) => {
            if (cluster.service) {
                clustersServices.add(cluster.service);
            }
            if (cluster.galaxy) {
                clustersGalaxies.add(cluster.galaxy);
            }
            cluster.cluster?.Versions?.forEach((v) => {
                uniqVersions.add(getMinorVersion(v));
            });
        });

        return {
            servicesToSelect: toFilterOptions(clustersServices, service),
            versions: toFilterOptions(uniqVersions, version),
            galaxiesToSelect: toFilterOptions(clustersGalaxies, galaxy),
        };
    }, [clustersForFilterOptions, service, version, galaxy]);

    const filteredClusters = React.useMemo(() => {
        return filterClusters(
            clusters ?? [],
            {
                status,
                service,
                version,
                galaxy,
                availability,
            },
            search,
        );
    }, [search, clusters, service, status, version, galaxy, availability]);

    // Without rows there is nothing to show in advance. It also covers filters by live data
    // (versions, hosts), that cannot match anything until the full list is loaded.
    // If the full list fails first, wait for meta database before reporting that there is no data
    const isTableLoading =
        (isDetailsLoading || baseQuery.isLoading) && filteredClusters.length === 0;

    const statuses = React.useMemo(() => {
        const clustersStatuses = clustersForFilterOptions
            .map((cluster) => cluster.status)
            .filter((value): value is string => Boolean(value));

        return toFilterOptions(clustersStatuses, status).sort((left, right) =>
            left.value > right.value ? 1 : -1,
        );
    }, [clustersForFilterOptions, status]);

    const renderControls = () => {
        return (
            <React.Fragment>
                <HomePageSearch
                    list="clusters"
                    placeholder={i18n('controls_search-placeholder')}
                    endContent={<Icon data={Magnifier} className={b('search-icon')} />}
                    onChange={handleSearchChange}
                    value={search}
                    className={b('search')}
                />
                {galaxiesToSelect.length > 0 || galaxy.length > 0 ? (
                    <Select
                        multiple
                        filterable
                        hasClear
                        placeholder={i18n('controls_select-placeholder')}
                        label={i18n('controls_galaxy-select-label')}
                        value={galaxy}
                        options={galaxiesToSelect}
                        onUpdate={changeGalaxy}
                        width={200}
                    />
                ) : null}
                {statuses.length > 0 || status.length > 0 ? (
                    <Select
                        multiple
                        filterable
                        hasClear
                        placeholder={i18n('controls_select-placeholder')}
                        label={i18n('controls_status-select-label')}
                        value={status}
                        options={statuses}
                        onUpdate={changeStatus}
                        width={200}
                    />
                ) : null}
                {servicesToSelect.length > 0 || service.length > 0 ? (
                    <Select
                        multiple
                        filterable
                        hasClear
                        placeholder={i18n('controls_select-placeholder')}
                        label={i18n('controls_service-select-label')}
                        value={service}
                        options={servicesToSelect}
                        onUpdate={changeService}
                        width={200}
                    />
                ) : null}
                {versions.length > 0 || version.length > 0 ? (
                    <Select
                        multiple
                        filterable
                        hasClear
                        placeholder={i18n('controls_select-placeholder')}
                        label={i18n('controls_version-select-label')}
                        value={version}
                        options={versions}
                        onUpdate={changeVersion}
                        width={200}
                    />
                ) : null}
                {showAvailabilityFilter ? (
                    <Select
                        multiple
                        label={i18n('controls_availability-select-label')}
                        placeholder={i18n('value_none')}
                        value={availability}
                        options={availabilityOptions}
                        onUpdate={changeAvailability}
                        width={200}
                        popupWidth={280}
                        popupClassName={b('availability-popup')}
                        hasCounter={false}
                        qa="clusters-availability"
                        getOptionHeight={(option) => (option.value === 'unavailable' ? 56 : 36)}
                        renderOption={(option) => (
                            <Flex direction="column">
                                <Text>{option.content}</Text>
                                {option.value === 'unavailable' ? (
                                    <Text color="secondary" variant="body-1">
                                        {i18n('context_unavailable-admin')}
                                    </Text>
                                ) : null}
                            </Flex>
                        )}
                        renderSelectedOption={(_option, index) => (
                            <React.Fragment>
                                {index === 0 ? availabilitySummary : null}
                            </React.Fragment>
                        )}
                    />
                ) : null}
            </React.Fragment>
        );
    };

    const renderColumnSetup = () => {
        return (
            <TableColumnSetup
                popupWidth={242}
                items={filteredColumnsToSelect}
                showStatus
                onUpdate={setColumns}
            />
        );
    };

    const renderClustersCount = () => {
        if (isTableLoading) {
            return null;
        }
        return (
            <Text variant="body-1" color="hint" className={b('clusters-count')}>
                {i18n('clusters-count', {count: filteredClusters.length})}
            </Text>
        );
    };

    const renderContent = () => {
        return (
            <div>
                <ResizeableDataTable
                    onKeyboardActivate={openCluster}
                    getKeyboardRowKey={(cluster) => cluster.name}
                    getKeyboardRowLabel={(cluster) =>
                        cluster.title || cluster.name || EMPTY_DATA_PLACEHOLDER
                    }
                    isLoading={isTableLoading}
                    columnsWidthLSKey={CLUSTERS_COLUMNS_WIDTH_LS_KEY}
                    wrapperClassName={b('table')}
                    data={filteredClusters}
                    columns={filteredColumnsToShow}
                    settings={{...DEFAULT_TABLE_SETTINGS, dynamicRender: false}}
                    initialSortOrder={{
                        columnId: COLUMNS_NAMES.TITLE,
                        order: DataTable.ASCENDING,
                    }}
                />
            </div>
        );
    };

    return (
        <ClusterDrawerHealthcheck
            clusterName={healthcheckClusterName}
            isVisible={Boolean(healthcheckAvailable && healthcheckClusterName)}
            onClose={handleDrawerClose}
        >
            <div>
                <TableWithControlsLayout
                    fullHeight
                    className={b(null)}
                    keyboardNavigationResetKey={JSON.stringify([
                        status,
                        service,
                        version,
                        galaxy,
                        availability,
                    ])}
                >
                    <TableWithControlsLayout.Controls
                        className={b('controls')}
                        renderExtraControls={renderColumnSetup}
                    >
                        {renderControls()}
                    </TableWithControlsLayout.Controls>
                    {query.isError ? <ResponseError error={query.error} /> : null}
                    {renderClustersCount()}
                    <TableWithControlsLayout.Table
                        scrollContainerRef={scrollContainerRef}
                        className={b('table-wrapper')}
                    >
                        <div>{renderContent()}</div>
                    </TableWithControlsLayout.Table>
                </TableWithControlsLayout>
            </div>
        </ClusterDrawerHealthcheck>
    );
}

import escapeRegExp from 'lodash/escapeRegExp';

import {getKeyboardLayoutVariants} from '../../../utils/keyboardLayout';

import type {
    ClusterAvailability,
    ClustersFilters,
    ClustersStateSlice,
    PreparedCluster,
} from './types';

// ==== Simple selectors ====

export const selectStatusFilter = (state: ClustersStateSlice) => state.clusters.status;
export const selectServiceFilter = (state: ClustersStateSlice) => state.clusters.service;
export const selectVersionFilter = (state: ClustersStateSlice) => state.clusters.version;
export const selectGalaxyFilter = (state: ClustersStateSlice) => state.clusters.galaxy;
export const selectAvailabilityFilter = (state: ClustersStateSlice) => state.clusters.availability;

// ==== Filters ====

const isMatchesByAvailability = (
    clusterData: PreparedCluster,
    selectedAvailability: ClusterAvailability[],
) => {
    return selectedAvailability.includes(
        clusterData.settings?.unavailable === true ? 'unavailable' : 'available',
    );
};

export function filterClustersByAvailability(
    clusters: PreparedCluster[],
    availability: ClusterAvailability[],
) {
    return clusters.filter((cluster) => isMatchesByAvailability(cluster, availability));
}

const isMatchesByStatus = (clusterData: PreparedCluster, selectedStatuses: string[]) => {
    return (
        selectedStatuses.length === 0 ||
        (clusterData.status && selectedStatuses.includes(clusterData.status))
    );
};

const isMatchesByService = (clusterData: PreparedCluster, selectedServices: string[]) => {
    return (
        selectedServices.length === 0 ||
        (clusterData.service && selectedServices.includes(clusterData.service))
    );
};

const isMatchesByGalaxy = (clusterData: PreparedCluster, selectedGalaxies: string[]) => {
    return (
        selectedGalaxies.length === 0 ||
        (clusterData.galaxy && selectedGalaxies.includes(clusterData.galaxy))
    );
};

const isMatchesByVersion = (clusterData: PreparedCluster, selectedVersions: string[]) => {
    return (
        selectedVersions.length === 0 ||
        selectedVersions.some((selectedVersion) => {
            return clusterData.cluster?.Versions?.some((clusterVersion) =>
                clusterVersion.startsWith(selectedVersion),
            );
        })
    );
};

export const splitNameIntoParts = (name: string | undefined): string[] => {
    return name?.toLowerCase().match(/[a-zA-Z]+|\d+/g) || [];
};

function createClusterSearch(search = '') {
    const query = search.trim().toLowerCase();
    if (!query) {
        return () => true;
    }

    const variants = getKeyboardLayoutVariants(query).map((text) => ({
        text,
        tokens: text.split(' ').map((token) => ({
            token,
            prefix: new RegExp(`(?:^|[^a-zA-Z0-9])${escapeRegExp(token)}`, 'i'),
        })),
    }));

    return (cluster: PreparedCluster) => {
        const parts = splitNameIntoParts(cluster.title);
        const domain = cluster.domain?.toLowerCase();
        return variants.some(({text, tokens}) => {
            // Both '03' and 'vla03' should match 'YDB DEV VLA03'.
            const matchesName = tokens.every(
                ({token, prefix}) =>
                    (cluster.title && prefix.test(cluster.title)) ||
                    parts.some((part) => part.startsWith(token)),
            );
            return (
                matchesName ||
                cluster.preparedVersions.some(({version}) => version.includes(text)) ||
                (cluster.hosts && Object.hasOwn(cluster.hosts, text) && cluster.hosts[text]) ||
                domain?.includes(text)
            );
        });
    };
}

export function filterClusters(
    clusters: PreparedCluster[],
    filters: ClustersFilters,
    search?: string,
) {
    const matchesSearch = createClusterSearch(search);
    return clusters.filter((cluster) => {
        return (
            isMatchesByAvailability(cluster, filters.availability) &&
            isMatchesByGalaxy(cluster, filters.galaxy) &&
            isMatchesByStatus(cluster, filters.status) &&
            isMatchesByService(cluster, filters.service) &&
            isMatchesByVersion(cluster, filters.version) &&
            matchesSearch(cluster)
        );
    });
}

import React from 'react';

import {Card, DefinitionList, Divider, Flex, Label, Text} from '@gravity-ui/uikit';

import {ResponseError} from '../../../components/Errors/ResponseError';
import {LinkWithIcon} from '../../../components/LinkWithIcon/LinkWithIcon';
import {Skeleton} from '../../../components/Skeleton/Skeleton';
import type {ClusterGroupsStats} from '../../../store/reducers/cluster/types';
import type {AdditionalClusterProps} from '../../../types/additionalProps';
import type {TBridgePile, TClusterInfo} from '../../../types/api/cluster';
import {isClusterInfoV5} from '../../../types/api/cluster';
import type {IResponseError} from '../../../types/api/error';
import {useClusterLinks} from '../../../utils/clusterLinks/useClusterLinks';
import {formatNumber} from '../../../utils/dataFormatters/dataFormatters';
import {parseOptionalNonNegativeNumber} from '../../../utils/utils';
import {BridgeInfoTable} from '../ClusterOverview/components/BridgeInfoTable';
import i18n from '../i18n';

import {StorageGroupStats} from './components/DiskGroupsStatsBars/DiskGroupsStats';
import {prepareClusterGroupsStats} from './components/DiskGroupsStatsBars/utils';
import {b} from './shared';

import './ClusterInfo.scss';

interface ClusterInfoProps {
    cluster?: TClusterInfo;
    clusterName?: string;
    loading?: boolean;
    error?: IResponseError | string;
    additionalClusterProps?: AdditionalClusterProps;
    groupStats?: ClusterGroupsStats;
    bridgePiles?: TBridgePile[];
}

export const ClusterInfo = ({
    cluster,
    clusterName,
    loading,
    error,
    additionalClusterProps = {},
    groupStats,
    bridgePiles,
}: ClusterInfoProps) => {
    const {info = [], links = []} = additionalClusterProps;

    const clusterLinks = useClusterLinks(links);
    const preparedGroupStats = React.useMemo(
        () => prepareClusterGroupsStats(groupStats ?? {}),
        [groupStats],
    );

    const bridgeInfo = isClusterInfoV5(cluster) ? cluster.BridgeInfo : undefined;
    const bridgeDatabases = parseOptionalNonNegativeNumber(bridgeInfo?.BridgeDatabases);
    const nonBridgeDatabases = parseOptionalNonNegativeNumber(bridgeInfo?.NonBridgeDatabases);
    const hasDatabaseCounts = bridgeDatabases !== undefined || nonBridgeDatabases !== undefined;
    const noDetails =
        (error && !cluster) || (!info.length && !clusterLinks.length && !hasDatabaseCounts);

    const renderDetailSection = () => {
        if (loading) {
            return (
                <InfoSection className={b('detail-section')}>
                    <Skeleton className={b('skeleton-title')} />
                    <Skeleton className={b('skeleton-section')} />
                </InfoSection>
            );
        }

        if (noDetails) {
            return null;
        }

        return (
            <InfoSection className={b('detail-section')} dataQa="cluster-details">
                <Text as="div" variant="subheader-2" className={b('section-title')}>
                    {i18n('title_details')}
                </Text>
                <Card view="outlined" className={b('section')}>
                    <Flex direction="column" gap={3}>
                        {(info.length > 0 || hasDatabaseCounts) && (
                            <DefinitionList nameMaxWidth={200} className={b('details')}>
                                {info.map(({label, value}) => {
                                    return (
                                        <DefinitionList.Item key={label} name={label}>
                                            <div className={b('details-value')}>{value}</div>
                                        </DefinitionList.Item>
                                    );
                                })}
                                {hasDatabaseCounts && (
                                    <DefinitionList.Item
                                        name={i18n('field_databases')}
                                        qa="cluster-database-counts"
                                    >
                                        <Flex gap={1} alignItems="center" wrap>
                                            {nonBridgeDatabases !== undefined && (
                                                <Label
                                                    theme="normal"
                                                    size="xs"
                                                    qa="non-bridge-databases-count"
                                                >
                                                    {i18n('value_non-bridge-databases', {
                                                        count: formatNumber(nonBridgeDatabases),
                                                    })}
                                                </Label>
                                            )}
                                            {bridgeDatabases !== undefined && (
                                                <Label
                                                    theme="utility"
                                                    size="xs"
                                                    qa="bridge-databases-count"
                                                >
                                                    {i18n('value_bridge-databases', {
                                                        count: formatNumber(bridgeDatabases),
                                                    })}
                                                </Label>
                                            )}
                                        </Flex>
                                    </DefinitionList.Item>
                                )}
                            </DefinitionList>
                        )}
                        {clusterLinks.length > 0 && (
                            <Flex direction="row" gap={3} wrap="wrap">
                                {clusterLinks.map(({title, url, icon, description}, index) => {
                                    const delimiter =
                                        index < clusterLinks.length - 1 ? (
                                            <Divider orientation="vertical" />
                                        ) : (
                                            ''
                                        );
                                    return (
                                        <Flex gap={3} wrap="wrap" key={`${title}-${index}`}>
                                            <LinkWithIcon
                                                title={title}
                                                url={url}
                                                icon={icon}
                                                description={description}
                                            />
                                            {delimiter}
                                        </Flex>
                                    );
                                })}
                            </Flex>
                        )}
                    </Flex>
                </Card>
            </InfoSection>
        );
    };

    const renderStorageGroupsSection = () => {
        if (loading || preparedGroupStats.disks.length === 0) {
            return null;
        }
        return (
            <InfoSection className={b('storage-section')} dataQa="cluster-storage-groups">
                <StorageGroupStats stats={preparedGroupStats} />
            </InfoSection>
        );
    };

    const renderBridgePilesSection = () => {
        if (loading || !bridgePiles?.length) {
            return null;
        }
        return (
            <InfoSection className={b('bridge-section')}>
                <Text as="div" variant="subheader-2" className={b('section-title')}>
                    {i18n('title_bridge')}{' '}
                    <Text variant="subheader-2" color="secondary">
                        {formatNumber(bridgePiles.length)}
                    </Text>
                </Text>
                <BridgeInfoTable
                    piles={bridgePiles}
                    bridgeInfo={bridgeInfo}
                    database={cluster?.Domain}
                    clusterName={clusterName}
                />
            </InfoSection>
        );
    };

    return (
        <Flex gap={4} direction="column" className={b()}>
            {error ? <ResponseError error={error} className={b('error')} /> : null}
            <div className={b('sections', {'no-details': !loading && noDetails})}>
                {renderDetailSection()}
                {renderStorageGroupsSection()}
                {renderBridgePilesSection()}
            </div>
        </Flex>
    );
};

interface InfoSectionProps {
    children: React.ReactNode;
    className?: string;
    dataQa?: string;
}

function InfoSection({children, className, dataQa}: InfoSectionProps) {
    return (
        <Flex direction="column" gap={2} className={className} qa={dataQa}>
            {children}
        </Flex>
    );
}

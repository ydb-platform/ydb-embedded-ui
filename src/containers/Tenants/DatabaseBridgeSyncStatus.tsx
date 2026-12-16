import React from 'react';

import {Button, DefinitionList, Flex, Icon, Label, Text} from '@gravity-ui/uikit';

import {
    BridgeSyncStatusLabel,
    getBridgeSyncStatusPresentation,
} from '../../components/BridgeSyncStatusLabel';
import {HoverPopup} from '../../components/HoverPopup/HoverPopup';
import {InternalLinkButton} from '../../components/InternalLinkButton/InternalLinkButton';
import type {getTenantLink} from '../../components/TenantNameWrapper/utils';
import {STORAGE_TYPES} from '../../store/reducers/storage/constants';
import {TENANT_DIAGNOSTICS_TABS_IDS, TENANT_PAGE} from '../../store/reducers/tenant/constants';
import {BridgeSyncStatus} from '../../types/api/cluster';
import type {TBridgeDatabaseSyncInfo} from '../../types/api/tenant';
import {cn} from '../../utils/cn';
import {BRAND_BUTTON_CLASS, EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';
import {formatNumber} from '../../utils/dataFormatters/dataFormatters';
import {formatMetricBytes} from '../../utils/storageMetrics';
import {formatDurationToShortTimeFormat} from '../../utils/timeParsers';
import {parseOptionalNonNegativeNumber} from '../../utils/utils';
import {TenantTabsGroups} from '../Tenant/TenantPages';
import {getTenantPageForDiagnosticsTab} from '../Tenant/utils/diagnosticsNavigation';
import {useNavigationV2Enabled} from '../Tenant/utils/useNavigationV2Enabled';

import i18n from './i18n';

import './DatabaseBridgeSyncStatus.scss';

const b = cn('ydb-database-bridge-sync');

const metricPopoverProps = {className: b('metric-popover')};

type DatabaseLink = ReturnType<typeof getTenantLink>;

const GROUP_SYNC_STATUSES = [
    BridgeSyncStatus.SYNCED,
    BridgeSyncStatus.SYNCING,
    BridgeSyncStatus.PENDING,
    BridgeSyncStatus.UNKNOWN,
];

function DatabaseStorageGroupsButton({link, onClose}: {link: DatabaseLink; onClose: VoidFunction}) {
    const isV2Enabled = useNavigationV2Enabled();
    const tab = TENANT_DIAGNOSTICS_TABS_IDS.storage;
    const href = link.getHref({
        [TENANT_PAGE]: getTenantPageForDiagnosticsTab(tab, isV2Enabled),
        [TenantTabsGroups.diagnosticsTab]: tab,
        type: STORAGE_TYPES.groups,
    });
    const title = i18n('action_open-storage-groups');
    if (link.isExternalLink) {
        return (
            <Button
                view="action"
                size="m"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={BRAND_BUTTON_CLASS}
                onClick={onClose}
            >
                {title}
            </Button>
        );
    }
    return (
        <InternalLinkButton
            view="action"
            size="m"
            href={href}
            className={BRAND_BUTTON_CLASS}
            onClick={onClose}
        >
            {title}
        </InternalLinkButton>
    );
}

function DatabaseBridgeSyncDetails({
    sync,
    databaseLink,
    onClose,
}: {
    sync: TBridgeDatabaseSyncInfo;
    databaseLink?: DatabaseLink;
    onClose: VoidFunction;
}) {
    const metricId = React.useId();
    const counts = GROUP_SYNC_STATUSES.flatMap((status) => {
        const count = parseOptionalNonNegativeNumber(sync.GroupCountsBySyncStatus?.[status]);
        const presentation = getBridgeSyncStatusPresentation(status);
        return count !== undefined && presentation?.icon
            ? [{status, count, presentation, icon: presentation.icon}]
            : [];
    });
    const remaining = parseOptionalNonNegativeNumber(sync.BytesRemaining);
    const rate = parseOptionalNonNegativeNumber(sync.BytesPerSecond);
    const secondsLeft = parseOptionalNonNegativeNumber(sync.SecondsLeft);

    return (
        <Flex
            className={b()}
            direction="column"
            gap={4}
            qa="database-bridge-sync-details"
            onClick={(event) => event.stopPropagation()}
        >
            <Text variant="subheader-2">{i18n('title_sync-details')}</Text>
            <DefinitionList nameMaxWidth={200} className={b('metrics')}>
                <DefinitionList.Item
                    name={<span id={`${metricId}-remaining`}>{i18n('field_sync-remaining')}</span>}
                    note={{
                        'aria-labelledby': `${metricId}-remaining`,
                        children: i18n('context_sync-remaining'),
                        popoverProps: metricPopoverProps,
                    }}
                >
                    {formatMetricBytes(remaining)}
                </DefinitionList.Item>
                <DefinitionList.Item
                    name={<span id={`${metricId}-rate`}>{i18n('field_sync-rate')}</span>}
                    note={{
                        'aria-labelledby': `${metricId}-rate`,
                        children: i18n('context_sync-rate'),
                        popoverProps: metricPopoverProps,
                    }}
                >
                    {rate === undefined
                        ? EMPTY_DATA_PLACEHOLDER
                        : i18n('value_sync-rate', {size: formatMetricBytes(rate)})}
                </DefinitionList.Item>
                <DefinitionList.Item
                    name={<span id={`${metricId}-eta`}>{i18n('field_sync-eta')}</span>}
                    note={{
                        'aria-labelledby': `${metricId}-eta`,
                        children: i18n('context_sync-eta'),
                        popoverProps: metricPopoverProps,
                    }}
                >
                    {secondsLeft === undefined
                        ? EMPTY_DATA_PLACEHOLDER
                        : i18n('value_sync-eta', {
                              duration: formatDurationToShortTimeFormat(secondsLeft * 1000, 1, {
                                  compact: true,
                              }),
                          })}
                </DefinitionList.Item>
                {counts.length > 0 && (
                    <DefinitionList.Item name={i18n('field_sync-storage-groups')}>
                        <Flex direction="column" alignItems="flex-start" gap={1}>
                            {counts.map(({status, count, presentation, icon}) => (
                                <Label
                                    key={status}
                                    size="xs"
                                    theme={presentation.theme}
                                    icon={<Icon data={icon} size={12} />}
                                >
                                    {i18n('value_sync-group-count', {
                                        status: presentation.label(),
                                        count: formatNumber(count),
                                    })}
                                </Label>
                            ))}
                        </Flex>
                    </DefinitionList.Item>
                )}
            </DefinitionList>
            {databaseLink?.database && (
                <Flex>
                    <DatabaseStorageGroupsButton link={databaseLink} onClose={onClose} />
                </Flex>
            )}
        </Flex>
    );
}

export function DatabaseBridgeSyncStatus({
    status,
    sync,
    databaseLink,
}: {
    status?: BridgeSyncStatus;
    sync?: TBridgeDatabaseSyncInfo;
    databaseLink?: DatabaseLink;
}) {
    if (!sync || !getBridgeSyncStatusPresentation(status)?.icon) {
        return <BridgeSyncStatusLabel status={status} width="auto" />;
    }

    return (
        <HoverPopup
            placement={['right-start', 'left-start', 'bottom-start']}
            offset={{mainAxis: 2, crossAxis: 0}}
            renderPopupContent={({onClose}) => (
                <DatabaseBridgeSyncDetails
                    sync={sync}
                    databaseLink={databaseLink}
                    onClose={onClose}
                />
            )}
        >
            <BridgeSyncStatusLabel status={status} width="auto" withInfo interactive />
        </HoverPopup>
    );
}

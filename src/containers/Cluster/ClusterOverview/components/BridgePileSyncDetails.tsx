import React from 'react';

import {DefinitionList, Flex, Text} from '@gravity-ui/uikit';

import type {TBridgePileSyncInfo} from '../../../../types/api/cluster';
import {cn} from '../../../../utils/cn';
import {EMPTY_DATA_PLACEHOLDER} from '../../../../utils/constants';
import {formatMetricBytes} from '../../../../utils/storageMetrics';
import {formatDurationToShortTimeFormat} from '../../../../utils/timeParsers';
import {parseOptionalNonNegativeNumber} from '../../../../utils/utils';
import i18n from '../../../Tenants/i18n';

import './BridgePileSyncDetails.scss';

const b = cn('ydb-bridge-pile-sync-details');

interface BridgePileSyncDetailsProps {
    title?: string;
    description?: string;
    sync?: TBridgePileSyncInfo;
}

export function BridgePileSyncDetails({title, description, sync}: BridgePileSyncDetailsProps) {
    const metricId = React.useId();
    const remaining = parseOptionalNonNegativeNumber(sync?.BytesRemaining);
    const rate = parseOptionalNonNegativeNumber(sync?.BytesPerSecond);
    const secondsLeft = parseOptionalNonNegativeNumber(sync?.SecondsLeft);
    const metrics = [
        {
            id: `${metricId}-remaining`,
            name: i18n('field_sync-remaining'),
            note: i18n('context_sync-remaining'),
            value: formatMetricBytes(remaining),
        },
        {
            id: `${metricId}-rate`,
            name: i18n('field_sync-rate'),
            note: i18n('context_sync-rate'),
            value:
                rate === undefined
                    ? EMPTY_DATA_PLACEHOLDER
                    : i18n('value_sync-rate', {size: formatMetricBytes(rate)}),
        },
        {
            id: `${metricId}-eta`,
            name: i18n('field_sync-eta'),
            note: i18n('context_sync-eta'),
            value:
                secondsLeft === undefined
                    ? EMPTY_DATA_PLACEHOLDER
                    : i18n('value_sync-eta', {
                          duration: formatDurationToShortTimeFormat(secondsLeft * 1000, 1, {
                              compact: true,
                          }),
                      }),
        },
    ];

    return (
        <Flex direction="column" gap={4} className={b()} qa="bridge-pile-sync-details">
            <Flex direction="column" gap={1}>
                {title && <Text variant="subheader-2">{title}</Text>}
                {description && <Text color="complementary">{description}</Text>}
            </Flex>
            {sync && (
                <DefinitionList responsive nameMaxWidth={200} className={b('metrics')}>
                    {metrics.map(({id, name, note, value}) => (
                        <DefinitionList.Item
                            key={id}
                            name={<span id={id}>{name}</span>}
                            note={{'aria-labelledby': id, children: note}}
                        >
                            {value}
                        </DefinitionList.Item>
                    ))}
                </DefinitionList>
            )}
        </Flex>
    );
}

import type React from 'react';

import type {TBridgeDatabaseSyncInfo} from '../../types/api/tenant';
import {EMPTY_DATA_PLACEHOLDER} from '../../utils/constants';
import {formatMetricBytes} from '../../utils/storageMetrics';
import {formatDurationToShortTimeFormat} from '../../utils/timeParsers';
import {parseOptionalNonNegativeNumber} from '../../utils/utils';

import i18n from './i18n';

/** Shows an explicitly reported zero, the placeholder is for missing values only */
export function renderOptionalNumber(value: unknown, format: (value: number) => React.ReactNode) {
    const parsed = parseOptionalNonNegativeNumber(value);
    return parsed === undefined ? EMPTY_DATA_PLACEHOLDER : format(parsed);
}

export function formatBridgeSyncRemaining(sync?: TBridgeDatabaseSyncInfo) {
    return renderOptionalNumber(sync?.BytesRemaining, (bytes) => {
        const size = formatMetricBytes(bytes);
        return sync?.BytesRemainingComplete === false ? `≥ ${size}` : size;
    });
}

export function formatBridgeSyncRate(sync?: TBridgeDatabaseSyncInfo) {
    return renderOptionalNumber(sync?.BytesPerSecond, (rate) =>
        i18n('value_sync-rate', {size: formatMetricBytes(rate)}),
    );
}

export function formatBridgeSyncEta(sync?: TBridgeDatabaseSyncInfo) {
    return renderOptionalNumber(sync?.SecondsLeft, (seconds) =>
        i18n('value_sync-eta', {
            duration: formatDurationToShortTimeFormat(seconds * 1000, 1, {compact: true}),
        }),
    );
}

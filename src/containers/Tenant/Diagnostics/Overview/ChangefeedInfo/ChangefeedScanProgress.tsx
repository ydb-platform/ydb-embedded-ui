import {Flex, Progress} from '@gravity-ui/uikit';

import type {TCdcStreamScanProgress} from '../../../../../types/api/schema';
import {cn} from '../../../../../utils/cn';
import {parseOptionalNonNegativeNumber} from '../../../../../utils/utils';

import i18n from './i18n';

import './ChangefeedInfo.scss';

const b = cn('ydb-diagnostics-changefeed-info');

export interface PreparedScanProgress {
    completed: number;
    total: number;
    percentage: number;
}

/** Returns undefined when counters are missing or there is nothing to scan */
export function prepareScanProgress(
    scanProgress?: TCdcStreamScanProgress,
): PreparedScanProgress | undefined {
    const total = parseOptionalNonNegativeNumber(scanProgress?.ShardsTotal);
    if (total === undefined || total === 0) {
        return undefined;
    }

    const completed = parseOptionalNonNegativeNumber(scanProgress?.ShardsCompleted) ?? 0;

    return {
        completed,
        total,
        percentage: Math.min(100, Math.round((completed / total) * 100)),
    };
}

interface ChangefeedScanProgressProps {
    progress: PreparedScanProgress;
}

export function ChangefeedScanProgress({progress}: ChangefeedScanProgressProps) {
    const {completed, total, percentage} = progress;

    return (
        <Flex
            gap={2}
            alignItems="center"
            className={b('scan-progress')}
            qa="changefeed-scan-progress"
        >
            <div
                className={b('scan-progress-bar')}
                role="progressbar"
                aria-label={i18n('field_initial-scan')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percentage}
            >
                <Progress value={percentage} theme="info" size="s" />
            </div>
            <span>{i18n('value_shards-scanned', {completed, total})}</span>
        </Flex>
    );
}

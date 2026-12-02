import {formatObject} from '../../../../../components/InfoViewer';
import {formatCdcStreamItem} from '../../../../../components/InfoViewer/formatters';
import type {YDBDefinitionListItem} from '../../../../../components/YDBDefinitionList/YDBDefinitionList';
import {ECdcStreamState} from '../../../../../types/api/schema';
import type {TEvDescribeSchemeResult} from '../../../../../types/api/schema';
import {TopicStats} from '../TopicStats';

import {ChangefeedScanProgress, prepareScanProgress} from './ChangefeedScanProgress';
import {ChangefeedState} from './ChangefeedState';
import i18n from './i18n';

export function prepareChangefeedInfo(
    changefeedData?: TEvDescribeSchemeResult,
): YDBDefinitionListItem[] {
    if (!changefeedData) {
        return [];
    }

    const streamDescription = changefeedData.PathDescription?.CdcStreamDescription;
    const {Mode, Format, State, ScanProgress} = streamDescription || {};

    const items: YDBDefinitionListItem[] = [
        {
            name: i18n('field_state'),
            content: <ChangefeedState state={State} />,
        },
    ];

    // ScanProgress is valid only during the initial scan
    const scanProgress =
        State === ECdcStreamState.ECdcStreamStateScan
            ? prepareScanProgress(ScanProgress)
            : undefined;
    if (scanProgress) {
        items.push({
            name: i18n('field_initial-scan'),
            content: <ChangefeedScanProgress progress={scanProgress} />,
        });
    }

    formatObject(formatCdcStreamItem, {Mode, Format}).forEach(({label, value}) => {
        if (value !== undefined && value !== null && value !== '') {
            items.push({name: String(label), content: value});
        }
    });

    return items;
}

interface ChangefeedProps {
    path: string;
    databaseFullPath: string;
    database: string;
    data?: TEvDescribeSchemeResult;
    topic?: TEvDescribeSchemeResult;
}

/** Displays overview for CDCStream EPathType */
export const ChangefeedInfo = ({path, database, data, databaseFullPath}: ChangefeedProps) => {
    if (!data) {
        return null;
    }

    return <TopicStats path={path} databaseFullPath={databaseFullPath} database={database} />;
};

import {ChevronRight} from '@gravity-ui/icons';
import {ActionTooltip, Flex, Icon, Label} from '@gravity-ui/uikit';

import {SELF_CHECK_RESULT_CONFIG} from '../../../../../components/HealthcheckStatus/config';
import {healthcheckApi} from '../../../../../store/reducers/healthcheckInfo/healthcheckInfo';
import {SelfCheckResult} from '../../../../../types/api/healthcheck';
import {cn} from '../../../../../utils/cn';
import {useAutoRefreshInterval} from '../../../../../utils/hooks';
import {useClusterNameFromQuery} from '../../../../../utils/hooks/useDatabaseFromQuery';
import {isEnumMember} from '../../../../../utils/typecheckers';
import {HEALTHCHECK_RESULT_TO_TEXT} from '../../../constants';
import {useTenantQueryParams} from '../../../useTenantQueryParams';

import i18n from './i18n';

import './HealthcheckPreview.scss';

const b = cn('ydb-healthcheck-preview');

interface HealthcheckPreviewProps {
    database: string;
}

export function HealthcheckPreview({database}: HealthcheckPreviewProps) {
    const clusterName = useClusterNameFromQuery();
    const [autoRefreshInterval] = useAutoRefreshInterval();

    const {handleShowHealthcheckChange} = useTenantQueryParams();

    const {currentData: data, isFetching} = healthcheckApi.useGetHealthcheckInfoQuery(
        {database, clusterName},
        {
            pollingInterval: autoRefreshInterval,
        },
    );

    if (isFetching && data === undefined) {
        return null;
    }

    const apiSelfCheckResult = data?.self_check_result;
    const selfCheckResult = isEnumMember(SelfCheckResult, apiSelfCheckResult)
        ? apiSelfCheckResult
        : SelfCheckResult.UNSPECIFIED;
    const statusConfig = SELF_CHECK_RESULT_CONFIG[selfCheckResult];

    const modifier = selfCheckResult.toLowerCase();

    const issuesCount = data?.issue_log?.filter((issue) => !issue.reason).length ?? 0;

    return (
        <ActionTooltip title={HEALTHCHECK_RESULT_TO_TEXT[selfCheckResult]}>
            <Label
                className={b('compact-status', {emergency: statusConfig.emergency})}
                theme={statusConfig.labelTheme}
                icon={
                    <Icon
                        size={12}
                        data={statusConfig.icon}
                        className={b('icon', {[modifier]: true})}
                    />
                }
                onClick={() => {
                    handleShowHealthcheckChange(true);
                }}
            >
                <Flex alignItems={'center'} gap={1}>
                    {statusConfig.title}: {i18n('issues-count', {count: issuesCount})}
                    <Icon data={ChevronRight} size={12} />
                </Flex>
            </Label>
        </ActionTooltip>
    );
}

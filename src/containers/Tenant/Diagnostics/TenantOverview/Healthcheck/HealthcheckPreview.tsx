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

    const {
        currentData: data,
        isFetching,
        error,
    } = healthcheckApi.useGetHealthcheckInfoQuery(
        {database, clusterName},
        {
            pollingInterval: autoRefreshInterval,
        },
    );

    if (isFetching && !data && !error) {
        return null;
    }

    const apiSelfCheckResult = data?.self_check_result;
    const selfCheckResult =
        !error && isEnumMember(SelfCheckResult, apiSelfCheckResult)
            ? apiSelfCheckResult
            : SelfCheckResult.UNSPECIFIED;
    const statusConfig = SELF_CHECK_RESULT_CONFIG[selfCheckResult];

    const modifier = selfCheckResult.toLowerCase();

    const issuesCount = data?.issue_log?.filter((issue) => !issue.reason).length ?? 0;

    const {label, tooltip} = error
        ? {label: i18n('value_unavailable'), tooltip: i18n('description_no-data')}
        : {
              label: `${statusConfig.title}: ${i18n('issues-count', {count: issuesCount})}`,
              tooltip: HEALTHCHECK_RESULT_TO_TEXT[selfCheckResult],
          };

    return (
        <ActionTooltip title={tooltip}>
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
                    {label}
                    <Icon data={ChevronRight} size={12} />
                </Flex>
            </Label>
        </ActionTooltip>
    );
}

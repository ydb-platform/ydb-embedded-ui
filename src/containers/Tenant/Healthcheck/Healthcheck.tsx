import React from 'react';

import {Flex, Icon} from '@gravity-ui/uikit';

import {useDrawerContextInternal} from '../../../components/Drawer/DrawerContext';
import {ResponseError} from '../../../components/Errors/ResponseError';
import {Fullscreen} from '../../../components/Fullscreen/Fullscreen';
import {HealthcheckStatus} from '../../../components/HealthcheckStatus/HealthcheckStatus';
import {Loader} from '../../../components/Loader';
import type {IssuesTree} from '../../../store/reducers/healthcheckInfo/types';
import {getRouteEnvironment} from '../../../store/runtimeParams';
import {SelfCheckResult} from '../../../types/api/healthcheck';
import type {ETenantType} from '../../../types/api/tenant';
import {uiFactory} from '../../../uiFactory/uiFactory';
import {useTypedSelector} from '../../../utils/hooks';
import {getIllustration} from '../../../utils/illustrations';
import {HEALTHCHECK_RESULT_TO_TEXT} from '../constants';

import {HealthcheckContext} from './HealthcheckContext';
import {HealthcheckFilter} from './components/HealthcheckFilter';
import {Issues} from './components/HealthcheckIssues';
import {HealthcheckRefresh} from './components/HealthcheckRefresh';
import {HealthcheckView} from './components/HealthcheckView';
import i18n from './i18n';
import {b} from './shared';
import type {HealthcheckAssistantSnapshot, HealthcheckAssistantTarget} from './types';
import {useClusterHealthcheck, useHealthcheck} from './useHealthcheck';
import {
    countHealthcheckIssuesByCategory,
    getDatabaseHealthcheckAssistantTarget,
    getHealthcheckAssistantContext,
} from './utils';

import cryCatIcon from '../../../assets/icons/cry-cat.svg';

import './Healthcheck.scss';

type HealthcheckDetailsProps = (
    | {
          database: string;
          clusterName?: string;
          databaseType?: ETenantType;
          reportKey?: string;
          environmentName?: string;
          scope?: 'cluster' | 'database';
      }
    | {
          clusterName: string;
          database?: undefined;
          databaseType?: undefined;
          scope?: 'cluster';
      }
) & {
    targetIssueId?: string;
    targetLeafIssueId?: string;
    targetLeafIssueRef?: React.Ref<HTMLDivElement>;
};

export function Healthcheck(props: HealthcheckDetailsProps) {
    if (props.database !== undefined) {
        return (
            <HealthcheckContext.Provider
                value={{
                    database: props.database,
                    clusterName: props.clusterName,
                    environment: getRouteEnvironment(props.environmentName),
                }}
            >
                <DatabaseHealthcheckInner
                    database={props.database}
                    clusterName={props.clusterName}
                    databaseType={props.databaseType}
                    reportKey={props.reportKey}
                    environmentName={props.environmentName}
                    scope={props.scope}
                    targetIssueId={props.targetIssueId}
                    targetLeafIssueId={props.targetLeafIssueId}
                    targetLeafIssueRef={props.targetLeafIssueRef}
                />
            </HealthcheckContext.Provider>
        );
    }

    return (
        <HealthcheckContext.Provider value={{clusterName: props.clusterName}}>
            <ClusterHealthcheckInner clusterName={props.clusterName} />
        </HealthcheckContext.Provider>
    );
}

function DatabaseHealthcheckInner({
    database,
    clusterName,
    databaseType,
    reportKey,
    environmentName,
    scope = 'database',
    targetIssueId,
    targetLeafIssueId,
    targetLeafIssueRef,
}: {
    database: string;
    clusterName?: string;
    databaseType?: ETenantType;
    reportKey?: string;
    environmentName?: string;
    scope?: 'cluster' | 'database';
    targetIssueId?: string;
    targetLeafIssueId?: string;
    targetLeafIssueRef?: React.Ref<HTMLDivElement>;
}) {
    const healthcheck = useHealthcheck(database, {
        clusterName,
        databaseType,
        reportKey,
        environmentName,
    });
    const target = getDatabaseHealthcheckAssistantTarget({
        database,
        clusterName,
        scope,
        environmentName,
    });

    return (
        <HealthcheckContent
            healthcheck={healthcheck}
            target={target}
            targetIssueId={targetIssueId}
            targetLeafIssueId={targetLeafIssueId}
            targetLeafIssueRef={targetLeafIssueRef}
        />
    );
}

function ClusterHealthcheckInner({clusterName}: {clusterName: string}) {
    const healthcheck = useClusterHealthcheck(clusterName);
    return (
        <HealthcheckContent
            healthcheck={healthcheck}
            target={{scope: 'cluster', request: {clusterName}}}
        />
    );
}

interface HealthcheckResult {
    leavesIssues: IssuesTree[];
    issues: HealthcheckAssistantSnapshot['issues'];
    loading: boolean;
    successful: boolean;
    error?: unknown;
    refetch: () => void;
    selfCheckResult: SelfCheckResult;
    fulfilledTimeStamp?: number;
}

function HealthcheckContent({
    healthcheck,
    target,
    targetIssueId,
    targetLeafIssueId,
    targetLeafIssueRef,
}: {
    healthcheck: HealthcheckResult;
    target: HealthcheckAssistantTarget;
    targetIssueId?: string;
    targetLeafIssueId?: string;
    targetLeafIssueRef?: React.Ref<HTMLDivElement>;
}) {
    const SuccessImage = getIllustration('SuccessOperation');
    const renderAssistantAction = uiFactory.healthcheck.renderAssistantAction;
    const healthcheckContext = React.useContext(HealthcheckContext);
    const {visibleRightInset} = useDrawerContextInternal();

    const fullscreen = useTypedSelector((state) => state.fullscreen);
    const [filterResetVersion, resetFilter] = React.useReducer((version: number) => version + 1, 0);
    const {
        loading,
        successful,
        error,
        selfCheckResult,
        fulfilledTimeStamp,
        leavesIssues,
        issues,
        refetch,
    } = healthcheck;
    const snapshot = React.useMemo<HealthcheckAssistantSnapshot>(
        () => ({
            selfCheckResult,
            issues,
            fulfilledAt: fulfilledTimeStamp,
        }),
        [fulfilledTimeStamp, issues, selfCheckResult],
    );

    const issuesCount = React.useMemo(
        () => countHealthcheckIssuesByCategory(leavesIssues),
        [leavesIssues],
    );
    const assistant = getHealthcheckAssistantContext({
        renderAction: renderAssistantAction,
        successful,
        target,
        snapshot,
    });

    const renderControls = () => (
        <React.Fragment>
            <Flex justifyContent="space-between" gap={2}>
                <Flex gap={2} alignItems="center">
                    <HealthcheckStatus status={selfCheckResult} />
                    {assistant && issues.length > 0
                        ? assistant.renderAction({
                              action: 'diagnostics',
                              target: assistant.target,
                              snapshot: assistant.snapshot,
                          })
                        : null}
                </Flex>
                <HealthcheckRefresh lastFullfiled={fulfilledTimeStamp} refresh={refetch} />
            </Flex>
            <HealthcheckView issuesCount={issuesCount} onResetFilter={resetFilter} />
        </React.Fragment>
    );

    const renderPlaceholder = () => {
        if (error) {
            return (
                <Flex direction="column" gap={1} className={b('stub-wrapper')}>
                    <ResponseError error={error} defaultMessage={i18n('description_no-data')} />
                    <Icon data={cryCatIcon} size={100} />
                </Flex>
            );
        }

        if (loading) {
            return <Loader size="m" />;
        }

        if (selfCheckResult === SelfCheckResult.GOOD && (!leavesIssues || !leavesIssues.length)) {
            return (
                <Flex direction="column" gap={1} className={b('stub-wrapper')}>
                    <SuccessImage width={200} height={200} />
                    {HEALTHCHECK_RESULT_TO_TEXT[selfCheckResult]}
                </Flex>
            );
        }

        return null;
    };

    const placeholder = renderPlaceholder();
    return (
        <HealthcheckContext.Provider value={{...healthcheckContext, assistant}}>
            <Fullscreen rightInset={visibleRightInset}>
                <Flex className={b()} grow={1}>
                    <Flex direction="column" grow={1}>
                        <Flex
                            direction="column"
                            gap={3}
                            className={placeholder ? undefined : b('controls', {fullscreen})}
                        >
                            {placeholder ? null : renderControls()}
                            <HealthcheckFilter
                                visible={!placeholder}
                                resetVersion={filterResetVersion}
                            />
                        </Flex>
                        {placeholder ?? (
                            <Flex direction="column" gap={4} grow={1} className={b('issues')}>
                                <Issues
                                    issues={leavesIssues}
                                    targetIssueId={targetIssueId}
                                    targetLeafIssueId={targetLeafIssueId}
                                    targetLeafIssueRef={targetLeafIssueRef}
                                />
                            </Flex>
                        )}
                    </Flex>
                </Flex>
            </Fullscreen>
        </HealthcheckContext.Provider>
    );
}

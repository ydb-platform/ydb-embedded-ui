import {Button, Flex, Label, Text} from '@gravity-ui/uikit';

import {YDBDefinitionList} from '../../../../../components/YDBDefinitionList/YDBDefinitionList';
import type {ReplicationPhase} from '../../../../../types/api/managedReplicationOverview';
import {formatDateTime} from '../../../../../utils/dataFormatters/dataFormatters';

import i18n from './i18n';
import {useManagedReplication} from './useManagedReplication';

const phaseLabels = {
    CREATING: 'phase_creating',
    CONFIGURED: 'phase_configured',
    SWITCHING: 'phase_switching',
    SWITCHED: 'phase_switched',
    DELETING: 'phase_deleting',
    NEEDS_ATTENTION: 'phase_needs-attention',
    PHASE_UNSPECIFIED: 'phase_unknown',
} as const satisfies Record<ReplicationPhase, string>;

export function ManagedReplication({database}: {database: string}) {
    const {currentData, isError, isFetching, refetch} = useManagedReplication(database);

    if (isError) {
        return (
            <Flex direction="column" gap={3} qa="managed-replication">
                <Text as="h2" variant="subheader-2">
                    {i18n('title')}
                </Text>
                <Flex gap={2} alignItems="center" wrap="wrap">
                    <Text>{i18n('error_loading')}</Text>
                    <Button disabled={isFetching} onClick={() => refetch()}>
                        {i18n('action_retry')}
                    </Button>
                </Flex>
            </Flex>
        );
    }

    const replication = currentData?.replication;
    if (!replication) {
        return null;
    }

    const {role, phase, confirmed_route: route} = replication;
    return (
        <Flex direction="column" gap={3} qa="managed-replication">
            <Flex gap={2} alignItems="center" wrap="wrap">
                <Text as="h2" variant="subheader-2">
                    {i18n('title')}
                </Text>
                <Label size="s">
                    {i18n(role === 'SOURCE' ? 'role_source' : 'role_destination')}
                </Label>
                <Label size="s" theme={phase === 'NEEDS_ATTENTION' ? 'warning' : 'info'}>
                    {i18n(phaseLabels[phase])}
                </Label>
            </Flex>
            {phase === 'SWITCHED' && route ? (
                <YDBDefinitionList
                    items={[
                        {
                            name: i18n('label_confirmed-route'),
                            content: (
                                <Flex direction="column" gap={1}>
                                    <Text>
                                        {i18n(
                                            route.relation === 'FROM_THIS_DATABASE'
                                                ? 'route_from'
                                                : 'route_to',
                                        )}
                                    </Text>
                                    <Text color="secondary" variant="caption-2">
                                        {i18n('route_checked', {
                                            time: formatDateTime(Date.parse(route.observed_at), {
                                                withTimeZone: true,
                                            }),
                                        })}
                                    </Text>
                                </Flex>
                            ),
                        },
                    ]}
                />
            ) : null}
        </Flex>
    );
}

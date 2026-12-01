import type React from 'react';

import {Flex} from '@gravity-ui/uikit';

import {ControlPlaneInfo} from '../../DatabaseAvailability/ControlPlaneInfo';
import {useDatabaseRuntimeState} from '../../DatabaseAvailability/useDatabaseAvailability';

import {ManagedReplication} from './ManagedReplication/ManagedReplication';
import {TenantOverview} from './TenantOverview';

export function DatabaseOverview(props: React.ComponentProps<typeof TenantOverview>) {
    const {coldStart} = useDatabaseRuntimeState();

    return (
        <Flex direction="column" gap={4}>
            {coldStart ? <ControlPlaneInfo database={props.database} /> : null}
            <ManagedReplication database={props.database} />
            {coldStart ? null : <TenantOverview {...props} />}
        </Flex>
    );
}

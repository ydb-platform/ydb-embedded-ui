import {PlugConnection} from '@gravity-ui/icons';
import {ActionTooltip, Button, ClipboardButton, Flex, Icon} from '@gravity-ui/uikit';

import {getConnectToDBDialog} from '../../components/ConnectToDB/ConnectToDBDialog';
import {ServerlessDBLabel} from '../../components/ServerlessDBLabel/ServerlessDBLabel';
import type {PreparedTenant} from '../../store/reducers/tenants/types';
import {uiFactory} from '../../uiFactory/uiFactory';
import {useDatabaseHealthcheckAvailable} from '../../utils/hooks/useDatabaseHealthcheckAvailable';
import {RuntimeUnavailableLabel} from '../Tenant/DatabaseAvailability/RuntimeUnavailableLabel';
import {HealthcheckPreview} from '../Tenant/Diagnostics/TenantOverview/Healthcheck/HealthcheckPreview';

import {b} from './constants';
import {headerKeyset} from './i18n';

interface HeaderLeftControlsProps {
    database: string;
    databaseData?: PreparedTenant;
    canRenderDatabaseExtension: boolean;
    isDatabaseDataLoading: boolean;
    isRuntimeUnavailable?: boolean;
}

export function HeaderLeftControls({
    database,
    databaseData,
    canRenderDatabaseExtension,
    isDatabaseDataLoading,
    isRuntimeUnavailable,
}: HeaderLeftControlsProps) {
    const healthcheckAvailable = useDatabaseHealthcheckAvailable(databaseData?.Type);
    const showCopyButton = Boolean(databaseData?.Name);
    const isServerless = databaseData?.Type === 'Serverless';
    const showHealthcheck = healthcheckAvailable && !isDatabaseDataLoading && !isRuntimeUnavailable;
    const extension =
        canRenderDatabaseExtension && uiFactory.renderDatabaseHeaderExtension?.({database});
    const className = b('left-controls', {extended: Boolean(extension)});

    return (
        <Flex direction="row" alignItems="center" gap={2} className={className}>
            <Flex direction="row" alignItems={'center'}>
                {showCopyButton && databaseData?.Name ? (
                    <ClipboardButton
                        view="flat-secondary"
                        text={databaseData.Name}
                        color="secondary"
                        size="s"
                        tooltipInitialText={headerKeyset('action_copy-path')}
                    />
                ) : null}
                <ActionTooltip title={headerKeyset('description_connect-to-db')}>
                    <Button
                        view="flat-secondary"
                        size="s"
                        onClick={() => getConnectToDBDialog({database})}
                    >
                        <Icon data={PlugConnection} />
                    </Button>
                </ActionTooltip>
            </Flex>
            <Flex direction="row" alignItems={'center'} gap={2}>
                {isServerless ? <ServerlessDBLabel /> : null}
                {showHealthcheck ? <HealthcheckPreview database={database} compact /> : null}
                {isRuntimeUnavailable ? <RuntimeUnavailableLabel /> : null}
                {extension}
            </Flex>
        </Flex>
    );
}

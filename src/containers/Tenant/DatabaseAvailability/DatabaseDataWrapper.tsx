import React from 'react';

import {Button} from '@gravity-ui/uikit';

import {DrawerContextProvider} from '../../../components/Drawer/DrawerContext';
import {PageError} from '../../../components/Errors/PageError/PageError';
import {LoaderWrapper} from '../../../components/LoaderWrapper/LoaderWrapper';
import {useMetaCapabilitiesQuery} from '../../../store/reducers/capabilities/hooks';
import type {DatabaseAvailability} from '../../../store/reducers/tenant/availability';
import {setRuntimeSeenScope} from '../../../store/reducers/tenant/tenant';
import {useTypedDispatch} from '../../../utils/hooks';
import {useDatabaseFromQuery} from '../../../utils/hooks/useDatabaseFromQuery';
import {DataWrapper} from '../../App/DataWrapper';
import {TenantAccessError} from '../TenantAccessError';

import i18n from './i18n';
import {useDatabaseRuntimeState, useIsMetaDatabaseCandidate} from './useDatabaseAvailability';

export function DatabaseDataWrapper({children}: {children: React.ReactNode}) {
    const candidate = useIsMetaDatabaseCandidate();

    return candidate ? (
        <MetaDatabaseDataWrapper>{children}</MetaDatabaseDataWrapper>
    ) : (
        <DataWrapper>{children}</DataWrapper>
    );
}

function MetaDatabaseDataWrapper({children}: {children: React.ReactNode}) {
    useMetaCapabilitiesQuery();
    const {availability, retry, scope, runtimeUnavailable, coldStart, databasePath} =
        useDatabaseRuntimeState();
    const runtimeResponded = availability.status === 'runtime' && Boolean(availability.tenant);
    useTrackRuntimeSeen(availability.status, runtimeResponded, scope);
    const database = useDatabaseFromQuery() ?? '';
    // The link may have the database id instead of the path. An unknown path stays empty:
    // the control plane display name is not a path.
    const databaseAccessPath = databasePath || (database.startsWith('/') ? database : '');

    if (availability.status === 'loading') {
        return (
            <LoaderWrapper loading size="l">
                {null}
            </LoaderWrapper>
        );
    }
    // The regular page reports a denied whoami or capabilities request itself. A denied database
    // is reported here: the regular page would show an operational whoami error instead of it.
    if (availability.status === 'access-error' && availability.source === 'tenant') {
        return (
            <DrawerContextProvider>
                <TenantAccessError
                    error={availability.error}
                    source="database"
                    database={database}
                    path={databaseAccessPath}
                    databaseFullPath={databaseAccessPath}
                />
            </DrawerContextProvider>
        );
    }
    // Neither the runtime nor the control plane can be shown
    if (availability.status === 'unavailable' && coldStart) {
        return (
            <PageError
                error={availability.error}
                size="l"
                actions={[
                    <Button key="retry" onClick={retry}>
                        {i18n('action_retry')}
                    </Button>,
                ]}
            />
        );
    }

    // The regular page is rendered in every other case. Without the runtime it shows control
    // plane data, so an operational whoami failure must not replace it.
    return <DataWrapper runtimeUnavailable={runtimeUnavailable}>{children}</DataWrapper>;
}

/** Remembers that the runtime responded for the current database while the page is open. */
function useTrackRuntimeSeen(
    status: DatabaseAvailability['status'],
    runtimeResponded: boolean,
    scope: string,
) {
    const dispatch = useTypedDispatch();

    React.useEffect(() => {
        // A failed composite request also keeps the regular page, but proves nothing
        if (runtimeResponded) {
            dispatch(setRuntimeSeenScope(scope));
        } else if (status === 'loading' || status === 'access-error') {
            dispatch(setRuntimeSeenScope(undefined));
        }
    }, [dispatch, status, runtimeResponded, scope]);

    React.useEffect(() => {
        return () => {
            dispatch(setRuntimeSeenScope(undefined));
        };
    }, [dispatch]);
}

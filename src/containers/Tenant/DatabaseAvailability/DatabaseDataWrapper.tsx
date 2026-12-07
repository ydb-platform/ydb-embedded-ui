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
    const {availability, retry, scope, runtimeSeen, runtimeUnavailable, coldStart, databasePath} =
        useDatabaseRuntimeState();
    useResetRuntimeSeen(availability.status, scope);
    const database = useDatabaseFromQuery() ?? '';
    // The link may have the database id instead of the path. An unknown path stays empty:
    // the control plane display name is not a path.
    const databaseAccessPath = databasePath || (database.startsWith('/') ? database : '');

    if (availability.status === 'loading' && !runtimeSeen) {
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
    return (
        <DataWrapper runtimeUnavailable={runtimeUnavailable}>
            <TrackRegularPage
                shown={availability.status === 'runtime' || availability.status === 'legacy'}
                scope={scope}
            />
            {children}
        </DataWrapper>
    );
}

/**
 * Remembers that the regular page of the current database is shown. An outage after that leaves
 * the page as it is: the user may have unsaved work there. It is rendered next to the page, so
 * a page that still waits for whoami or capabilities, or shows their error, is not counted.
 */
function TrackRegularPage({shown, scope}: {shown: boolean; scope: string}) {
    const dispatch = useTypedDispatch();

    React.useEffect(() => {
        if (shown) {
            dispatch(setRuntimeSeenScope(scope));
        }
    }, [dispatch, shown, scope]);

    return null;
}

/** Forgets the shown page when access is denied or the user leaves this database. */
function useResetRuntimeSeen(status: DatabaseAvailability['status'], scope: string) {
    const dispatch = useTypedDispatch();

    React.useEffect(() => {
        if (status === 'access-error') {
            dispatch(setRuntimeSeenScope(undefined));
        }
    }, [dispatch, status]);

    React.useEffect(() => {
        return () => {
            dispatch(setRuntimeSeenScope(undefined));
        };
    }, [dispatch, scope]);
}

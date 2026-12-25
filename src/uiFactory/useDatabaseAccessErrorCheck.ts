import {authenticationApi} from '../store/reducers/authentication/authentication';
import {selectDatabaseCapabilities} from '../store/reducers/capabilities/capabilities';
import {getDatabaseAccessError} from '../store/reducers/tenant/availability';
import {useTypedSelector} from '../utils/hooks/useTypedSelector';

import {uiFactory} from './uiFactory';

export function useDatabaseAccessErrorCheck(database?: string) {
    const check = uiFactory.access?.isDatabaseAccessError;
    const capabilities = useTypedSelector((state) =>
        database && check ? selectDatabaseCapabilities(state, database).data : undefined,
    );

    return database && check
        ? (error: unknown) => Boolean(error && check({error, capabilities}))
        : undefined;
}

// Cached tenant data can outlive a denial, especially in the header outside DataWrapper.
export function useCanRenderDatabaseExtension(
    database: string | undefined,
    tenantError: unknown,
    hasData: boolean,
) {
    const skip =
        !hasData ||
        !database ||
        (!uiFactory.renderDatabaseHeaderExtension && !uiFactory.renderDatabaseOverviewExtension);
    const whoami = authenticationApi.endpoints.whoami.useQueryState({database}, {skip});
    const capabilitiesError = useTypedSelector((state) =>
        skip ? undefined : selectDatabaseCapabilities(state, database).error,
    );
    const isDatabaseAccessError = useDatabaseAccessErrorCheck(skip ? undefined : database);

    return (
        !skip &&
        !getDatabaseAccessError({
            whoamiError: whoami.error,
            capabilitiesError,
            tenantError,
            isDatabaseAccessError,
        })
    );
}

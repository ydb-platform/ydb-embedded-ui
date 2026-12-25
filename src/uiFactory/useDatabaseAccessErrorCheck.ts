import {authenticationApi} from '../store/reducers/authentication/authentication';
import {selectDatabaseCapabilities} from '../store/reducers/capabilities/capabilities';
import {useTypedSelector} from '../utils/hooks/useTypedSelector';
import {isAccessError} from '../utils/response';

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
    const capabilitiesDenied = useTypedSelector(
        (state) => !skip && isAccessError(selectDatabaseCapabilities(state, database).error),
    );
    const checkDatabaseAccessError = useDatabaseAccessErrorCheck(skip ? undefined : database);
    const denied = (error: unknown) => isAccessError(error) || checkDatabaseAccessError?.(error);

    return !skip && !capabilitiesDenied && !denied(whoami.error) && !denied(tenantError);
}

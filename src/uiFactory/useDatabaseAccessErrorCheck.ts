import {selectDatabaseCapabilities} from '../store/reducers/capabilities/capabilities';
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

import {SETTING_KEYS} from '../../store/reducers/settings/constants';

import {useSetting} from './useSetting';

export const useQueryStreamingSetting = (): [boolean, (value: boolean) => void] => {
    const [value, setValue] = useSetting<boolean>(SETTING_KEYS.ENABLE_QUERY_STREAMING);

    return [value, setValue];
};

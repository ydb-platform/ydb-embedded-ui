import {useHomePageSearch} from '../HomePage/useHomePageSearch';

export function useClustersQueryParams() {
    return useHomePageSearch('clusters');
}

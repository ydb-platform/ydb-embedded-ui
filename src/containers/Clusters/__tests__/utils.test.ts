import type {PreparedCluster} from '../../../store/reducers/clusters/types';
import {calculateClusterPath} from '../utils';

describe('calculateClusterPath', () => {
    const cluster = {name: 'atlas', preparedBackend: ''} as PreparedCluster;

    test('should add auth_service as environment', () => {
        const path = calculateClusterPath({...cluster, settings: {auth_service: 'preprod'}});

        expect(path).toContain('/preprod/cluster');
        expect(path).toContain('clusterName=atlas');
    });
    test('should build the same path for empty and missing auth_service', () => {
        const expected = calculateClusterPath(cluster);

        expect(expected).toContain('/cluster');
        expect(expected).toContain('clusterName=atlas');
        expect(calculateClusterPath({...cluster, settings: {auth_service: ''}})).toBe(expected);
        expect(
            calculateClusterPath({
                ...cluster,
                settings: {auth_service: null as unknown as undefined},
            }),
        ).toBe(expected);
    });
});

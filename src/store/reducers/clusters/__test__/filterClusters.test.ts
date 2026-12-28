import {filterClusters, filterClustersByAvailability} from '../selectors';
import type {ClustersFilters} from '../types';
import {prepareClustersData} from '../utils';

const defaultFilters: ClustersFilters = {
    status: [],
    service: [],
    version: [],
    galaxy: [],
    availability: ['available'],
};
const clusters = prepareClustersData({
    clusters: [
        {name: 'available'},
        {name: 'explicitly-available', settings: {unavailable: false}},
        {name: 'unavailable-object', settings: {unavailable: true}},
        {name: 'unavailable-json', settings: '{"unavailable":true}'},
    ],
});

describe('filterClusters', () => {
    test('keeps literal and alternate layout matches in order without duplicates', () => {
        const rows = prepareClustersData({
            clusters: [
                {name: 'test'},
                {name: 'еуые'},
                {name: 'test-еуые'},
                {name: 'contest'},
                {name: 'test-hidden', settings: {unavailable: true}},
            ],
        });

        expect(filterClusters(rows, defaultFilters, ' ЕУЫЕ ').map(({name}) => name)).toEqual([
            'test',
            'еуые',
            'test-еуые',
        ]);
    });

    test('preserves token and numeric prefix matching in the alternate layout', () => {
        const rows = prepareClustersData({
            clusters: [{name: 'YDB DEV VLA03'}, {name: 'YDB VLA02'}],
        });
        expect(filterClusters(rows, defaultFilters, '03 нви')).toEqual([rows[0]]);
    });

    test('still matches hosts exactly and domains by substring in the alternate layout', () => {
        const rows = prepareClustersData({
            clusters: [
                {name: 'one', hosts: {'test.dev': 1}},
                {name: 'two', domain: 'test.dev'},
            ],
        });
        expect(filterClusters(rows, defaultFilters, 'еуые.dev')).toEqual(rows);
        expect(filterClusters(rows, defaultFilters, 'еуые')).toEqual([rows[1]]);
        expect(filterClusters(rows, defaultFilters, 'сщтыекгсещк')).toEqual([]);
    });

    test('hides unavailable clusters by default for object and JSON settings', () => {
        expect(filterClusters(clusters, defaultFilters).map(({name}) => name)).toEqual([
            'available',
            'explicitly-available',
        ]);
    });

    test('shows all clusters when both availability states are selected', () => {
        expect(
            filterClusters(clusters, {
                ...defaultFilters,
                availability: ['available', 'unavailable'],
            }).map(({name}) => name),
        ).toEqual(['available', 'explicitly-available', 'unavailable-object', 'unavailable-json']);
    });

    test('keeps unavailable clusters hidden when they match the search', () => {
        expect(filterClusters(clusters, defaultFilters, 'unavailable')).toEqual([]);
    });

    test('applies the search when only unavailable clusters are selected', () => {
        expect(
            filterClusters(
                clusters,
                {...defaultFilters, availability: ['unavailable']},
                'json',
            ).map(({name}) => name),
        ).toEqual(['unavailable-json']);
    });

    test('shows only unavailable clusters for object and JSON settings', () => {
        expect(
            filterClusters(clusters, {...defaultFilters, availability: ['unavailable']}).map(
                ({name}) => name,
            ),
        ).toEqual(['unavailable-object', 'unavailable-json']);
    });

    test('shows no clusters when no availability states are selected', () => {
        expect(filterClusters(clusters, {...defaultFilters, availability: []})).toEqual([]);
    });
});

describe('filterClustersByAvailability', () => {
    test('returns only available clusters', () => {
        expect(filterClustersByAvailability(clusters, ['available']).map(({name}) => name)).toEqual(
            ['available', 'explicitly-available'],
        );
    });

    test('returns only unavailable clusters', () => {
        expect(
            filterClustersByAvailability(clusters, ['unavailable']).map(({name}) => name),
        ).toEqual(['unavailable-object', 'unavailable-json']);
    });

    test('returns all clusters when both availability states are selected', () => {
        expect(filterClustersByAvailability(clusters, ['available', 'unavailable'])).toHaveLength(
            4,
        );
    });
});

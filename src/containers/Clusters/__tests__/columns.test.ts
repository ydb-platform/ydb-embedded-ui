import React from 'react';

import {renderToStaticMarkup} from 'react-dom/server';

import type {PreparedCluster} from '../../../store/reducers/clusters/types';
import type {PreparedVersion} from '../../../utils/versions/types';
import {getClustersColumns, getFirstVersion} from '../columns';
import {COLUMNS_NAMES} from '../constants';

describe('getFirstVersion', () => {
    it('should sort versions with multi-digit components correctly', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.46', count: 1},
            {version: '24.3.1.9', count: 1},
            {version: '24.3.1.100', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping major version (24.), should be: 3.1.9, 3.1.46, 3.1.100
        expect(result).toBe('3.1.9');
    });

    it('should handle versions with different component counts', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1', count: 1},
            {version: '24.3.1.5', count: 1},
            {version: '24.3', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3, 3.1, 3.1.5 -> should return 3
        expect(result).toBe('3');
    });

    it('should handle single version', () => {
        const preparedVersions: PreparedVersion[] = [{version: '24.3.1.46', count: 1}];

        const result = getFirstVersion(preparedVersions);

        expect(result).toBe('3.1.46');
    });

    it('should return undefined for empty array', () => {
        const preparedVersions: PreparedVersion[] = [];

        const result = getFirstVersion(preparedVersions);

        expect(result).toBeUndefined();
    });

    it('should sort patch versions correctly (regression test)', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.2', count: 1},
            {version: '24.3.1.10', count: 1},
            {version: '24.3.1.1', count: 1},
            {version: '24.3.1.20', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.1, 3.1.2, 3.1.10, 3.1.20
        expect(result).toBe('3.1.1');
    });

    it('should handle versions with large numbers', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.999', count: 1},
            {version: '24.3.1.1000', count: 1},
            {version: '24.3.1.99', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.99, 3.1.999, 3.1.1000
        expect(result).toBe('3.1.99');
    });

    it('should handle minor version differences', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.10.1', count: 1},
            {version: '24.3.2.1', count: 1},
            {version: '24.3.9.1', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.2.1, 3.9.1, 3.10.1
        expect(result).toBe('3.2.1');
    });

    it('should handle versions with text suffixes (hotfix builds)', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '25.3.1.25-hotfixblobstorage-1', count: 1},
            {version: '25.3.1.9', count: 1},
            {version: '25.3.1.46', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.9, 3.1.25-hotfixblobstorage-1, 3.1.46
        // Numeric parts: 3.1.9 < 3.1.25 < 3.1.46
        expect(result).toBe('3.1.9');
    });

    it('should handle ydb-stable prefix versions', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: 'ydb-stable-25-3-1-25-hotfixblobstorage-1', count: 1},
            {version: 'ydb-stable-25-3-1-9', count: 1},
            {version: 'ydb-stable-25-3-1-100', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // These versions don't start with a digit, so no stripping occurs
        // Should compare: ydb (same), stable (same), 25 (same), 3 (same), 1 (same), then 9 < 25 < 100
        expect(result).toBe('ydb-stable-25-3-1-9');
    });

    it('should handle mixed numeric and text components', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.alpha', count: 1},
            {version: '24.3.1.beta', count: 1},
            {version: '24.3.1.10', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.10, 3.1.alpha, 3.1.beta
        // Numeric 10 should come before text (alpha, beta)
        expect(result).toBe('3.1.10');
    });

    it('should handle versions with numeric prefixes in text (edge case)', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.10a', count: 1},
            {version: '24.3.1.10b', count: 1},
            {version: '24.3.1.10', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.10, 3.1.10a, 3.1.10b
        // With regex check, '10' is purely numeric, '10a' and '10b' are not
        // Numeric should come first, then lexicographic: 10 < 10a < 10b
        expect(result).toBe('3.1.10');
    });

    it('should distinguish between versions with same numeric prefix but different suffixes', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.10rc1', count: 1},
            {version: '24.3.1.10rc2', count: 1},
            {version: '24.3.1.10', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.10, 3.1.10rc1, 3.1.10rc2
        // '10' is purely numeric, '10rc1' and '10rc2' are not
        // Should return the purely numeric version first
        expect(result).toBe('3.1.10');
    });

    it('should handle git commit hash versions', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: 'cuttablethistory.8a4298b', count: 1},
            {version: 'group-status-2dc.8b9e273', count: 1},
            {version: 'fix-disk-space-coding.fa93a44', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping first component (none starts with digit, so no stripping):
        // Lexicographic sort: cuttablethistory < fix-disk-space-coding < group-status-2dc
        expect(result).toBe('cuttablethistory.8a4298b');
    });

    it('should handle mixed standard versions and git hash versions', () => {
        const preparedVersions: PreparedVersion[] = [
            {version: '24.3.1.46', count: 1},
            {version: 'fix-disk-space.fa93a44', count: 1},
            {version: '24.3.1.9', count: 1},
        ];

        const result = getFirstVersion(preparedVersions);

        // After stripping: 3.1.9, 3.1.46, fix-disk-space.fa93a44
        // Numeric components come first: 3 < fix (lexicographically)
        expect(result).toBe('3.1.9');
    });
});

describe('getClustersColumns', () => {
    const row = {
        name: 'cluster',
        status: 'PRESTABLE',
        galaxy: 'main',
        preparedVersions: [],
        preparedComputeVersions: [],
        preparedStorageVersions: [],
    } as unknown as PreparedCluster;

    const renderCell = (isDetailsLoading: boolean, columnName: string) => {
        const column = getClustersColumns({isDetailsLoading}).find(({name}) => name === columnName);

        return renderToStaticMarkup(
            React.createElement(
                React.Fragment,
                null,
                column?.render?.({
                    row,
                    value: undefined,
                    index: 0,
                    footer: false,
                    headerData: false,
                }),
            ),
        );
    };

    it('should render skeletons in columns with live cluster data while it is loading', () => {
        const liveColumns = [
            COLUMNS_NAMES.VERSIONS,
            COLUMNS_NAMES.COMPUTE_NODES_VERSIONS,
            COLUMNS_NAMES.STORAGE_NODES_VERSIONS,
            COLUMNS_NAMES.DC,
            COLUMNS_NAMES.NODES,
            COLUMNS_NAMES.LOAD,
            COLUMNS_NAMES.STORAGE,
            COLUMNS_NAMES.HOSTS,
            COLUMNS_NAMES.TENANTS,
        ];

        liveColumns.forEach((columnName) => {
            expect(renderCell(true, columnName)).toContain('clusters-cell-skeleton');
            expect(renderCell(false, columnName)).not.toContain('clusters-cell-skeleton');
        });
    });

    it('should render meta database fields while live cluster data is loading', () => {
        expect(renderCell(true, COLUMNS_NAMES.STATUS)).toContain('PRESTABLE');
        expect(renderCell(true, COLUMNS_NAMES.GALAXY)).toContain('main');
        expect(renderCell(true, COLUMNS_NAMES.DESCRIPTION)).not.toContain('clusters-cell-skeleton');
    });

    it('should keep columns set and sorting the same while live cluster data is loading', () => {
        const loadingColumns = getClustersColumns({isDetailsLoading: true});
        const columns = getClustersColumns({isDetailsLoading: false});

        expect(loadingColumns.map(({name}) => name)).toEqual(columns.map(({name}) => name));
        // Title column is created on every call, so its accessor is not the same function
        expect(loadingColumns.slice(1).map(({sortAccessor}) => sortAccessor)).toEqual(
            columns.slice(1).map(({sortAccessor}) => sortAccessor),
        );
    });
});

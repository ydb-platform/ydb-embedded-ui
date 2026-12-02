import {render, screen} from '@testing-library/react';

import type {TEvDescribeSchemeResult} from '../../../../../../types/api/schema';
import {prepareChangefeedInfo} from '../ChangefeedInfo';
import {prepareScanProgress} from '../ChangefeedScanProgress';

function prepareData(description: Record<string, unknown>) {
    return {
        PathDescription: {CdcStreamDescription: description},
    } as TEvDescribeSchemeResult;
}

function renderItems(description: Record<string, unknown>) {
    const items = prepareChangefeedInfo(prepareData(description));
    render(
        <div>
            {items.map(({name, content}) => (
                <div key={name}>{content}</div>
            ))}
        </div>,
    );

    return items.map(({name}) => name);
}

describe('prepareScanProgress', () => {
    test('calculates the share of completed shards', () => {
        expect(prepareScanProgress({ShardsCompleted: 3, ShardsTotal: 10})).toEqual({
            completed: 3,
            total: 10,
            percentage: 30,
        });
    });

    test('rounds the percentage to an integer', () => {
        expect(prepareScanProgress({ShardsCompleted: 1, ShardsTotal: 3})?.percentage).toBe(33);
    });

    test('keeps zero completed shards as an empty bar', () => {
        expect(prepareScanProgress({ShardsCompleted: 0, ShardsTotal: 10})?.percentage).toBe(0);
        expect(prepareScanProgress({ShardsTotal: 10})?.completed).toBe(0);
    });

    test('caps the bar when completed exceeds total', () => {
        expect(prepareScanProgress({ShardsCompleted: 12, ShardsTotal: 10})?.percentage).toBe(100);
    });

    test('returns undefined without a positive total', () => {
        expect(prepareScanProgress(undefined)).toBeUndefined();
        expect(prepareScanProgress({ShardsCompleted: 1})).toBeUndefined();
        expect(prepareScanProgress({ShardsCompleted: 0, ShardsTotal: 0})).toBeUndefined();
    });
});

describe('prepareChangefeedInfo', () => {
    test('returns nothing without data', () => {
        expect(prepareChangefeedInfo(undefined)).toEqual([]);
    });

    test('shows state and scan progress before mode and format while scanning', () => {
        const names = renderItems({
            State: 'ECdcStreamStateScan',
            ScanProgress: {ShardsCompleted: 3, ShardsTotal: 10},
            Mode: 'ECdcStreamModeKeysOnly',
            Format: 'ECdcStreamFormatJson',
        });

        expect(names).toEqual(['State', 'Initial scan', 'Mode', 'Format']);
        expect(screen.getByText('Scanning')).toBeInTheDocument();
        expect(screen.getByText('3 of 10 shards scanned')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', {name: 'Initial scan'})).toHaveAttribute(
            'aria-valuenow',
            '30',
        );
    });

    test('keeps the scanning state when counters are unavailable', () => {
        const names = renderItems({State: 'ECdcStreamStateScan'});

        expect(names).toEqual(['State']);
        expect(screen.getByText('Scanning')).toBeInTheDocument();
    });

    test.each([
        ['ECdcStreamStateReady', 'Ready'],
        ['ECdcStreamStateDisabled', 'Disabled'],
        ['ECdcStreamStateFromFuture', 'Unknown'],
        [undefined, 'Unknown'],
    ])('hides scan progress for %s', (State, label) => {
        const names = renderItems({
            State,
            ScanProgress: {ShardsCompleted: 3, ShardsTotal: 10},
            Mode: 'ECdcStreamModeKeysOnly',
        });

        expect(names).toEqual(['State', 'Mode']);
        expect(screen.getByText(label)).toBeInTheDocument();
        expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
});

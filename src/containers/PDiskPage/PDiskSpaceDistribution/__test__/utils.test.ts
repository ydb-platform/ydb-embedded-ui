import type {SlotItem} from '../../../../store/reducers/pdisk/types';
import {getSlotSizes} from '../utils';

const GB = 1_000_000_000;

describe('getSlotSizes', () => {
    const partialWhiteboardSlot: SlotItem<'vDisk'> = {
        SlotType: 'vDisk',
        Used: GB,
        Total: 4 * GB,
        UsagePercent: 25,
        SlotData: {
            AllocatedSize: GB,
            SizeLimit: 4 * GB,
            DisplaySize: {AllocatedSize: GB, SizeLimit: 4 * GB},
            WhiteboardSize: {AllocatedSize: GB},
        },
    };

    test('uses merged data when capacity metrics are disabled', () => {
        expect(getSlotSizes(partialWhiteboardSlot, {capacityMetricsEnabled: false})).toEqual({
            used: GB,
            limit: 4 * GB,
            total: 4 * GB,
            usagePercent: 25,
        });
    });

    test('keeps unknown Whiteboard limit when capacity metrics are enabled', () => {
        expect(getSlotSizes(partialWhiteboardSlot, {capacityMetricsEnabled: true})).toEqual({
            used: GB,
            limit: undefined,
        });
    });

    test('uses used size as total when it exceeds the limit', () => {
        const slot: SlotItem<'vDisk'> = {
            SlotType: 'vDisk',
            SlotData: {DisplaySize: {AllocatedSize: 20 * GB, SizeLimit: 15 * GB}},
        };

        expect(getSlotSizes(slot, {capacityMetricsEnabled: false})).toEqual({
            used: 20 * GB,
            limit: 15 * GB,
            total: 20 * GB,
            usagePercent: 133,
        });
    });

    test('keeps relative size of a slot with a known zero limit', () => {
        const slot: SlotItem<'vDisk'> = {
            SlotType: 'vDisk',
            SlotData: {DisplaySize: {AllocatedSize: 150 * GB, SizeLimit: 0}},
        };

        expect(getSlotSizes(slot, {capacityMetricsEnabled: false})).toEqual({
            used: 150 * GB,
            limit: 0,
            total: 150 * GB,
            usagePercent: undefined,
        });
    });

    test('keeps log and empty slots sizes as is', () => {
        const slot: SlotItem<'empty'> = {SlotType: 'empty', Total: 15 * GB, SlotData: {Size: 15}};

        expect(getSlotSizes(slot, {capacityMetricsEnabled: true})).toEqual({
            used: undefined,
            limit: 15 * GB,
            total: 15 * GB,
            usagePercent: undefined,
        });
    });
});

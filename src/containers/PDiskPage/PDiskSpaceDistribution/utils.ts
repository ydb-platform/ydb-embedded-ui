import type {SlotItem, SlotItemType} from '../../../store/reducers/pdisk/types';
import {getVDiskDisplaySize} from '../../../utils/disks/prepareDisks';

export function isVDiskSlot(slot: SlotItem<SlotItemType>): slot is SlotItem<'vDisk'> {
    return slot.SlotType === 'vDisk';
}

export function isLogSlot(slot: SlotItem<SlotItemType>): slot is SlotItem<'log'> {
    return slot.SlotType === 'log';
}

export function isEmptySlot(slot: SlotItem<SlotItemType>): slot is SlotItem<'empty'> {
    return slot.SlotType === 'empty';
}

export interface SlotSizes {
    used?: number;
    limit?: number;
    /** Size that defines slot height relative to other slots */
    total?: number;
    usagePercent?: number;
}

/**
 * Sizes to render a slot.
 *
 * VDisk slots use the same size source as VDisk popup, so slot label, fill
 * and height do not contradict the popup when Whiteboard and merged data differ.
 */
export function getSlotSizes(
    slot: SlotItem<SlotItemType>,
    {capacityMetricsEnabled}: {capacityMetricsEnabled: boolean},
): SlotSizes {
    if (!isVDiskSlot(slot)) {
        return {
            used: slot.Used,
            limit: slot.Total,
            total: slot.Total,
            usagePercent: slot.UsagePercent,
        };
    }

    const {AllocatedSize: used, SizeLimit: limit} = getVDiskDisplaySize(slot.SlotData, {
        capacityMetricsEnabled,
    });

    if (limit === undefined) {
        // Unknown limit: no fill and base slot height
        return {used, limit};
    }

    const hasUsagePercent = used !== undefined && limit > 0;

    return {
        used,
        limit,
        // In case used size is more than limit
        // use used size as total to show correct slot relative size
        total: Math.max(limit, used ?? 0),
        // Zero limit is a known value, but usage percent is unknown for it
        usagePercent: hasUsagePercent ? Math.floor((used * 100) / limit) : undefined,
    };
}

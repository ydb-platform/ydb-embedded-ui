import {isNil} from 'lodash';

import type {TPDiskInfo, TPDiskStateInfo} from '../../types/api/pdisk';
import type {TVDiskStateInfo, TVSlotId} from '../../types/api/vdisk';
import {stringifyVdiskId} from '../dataFormatters/dataFormatters';
import {isNumeric, parseOptionalNonNegativeNumber} from '../utils';

import {calculatePDiskSeverity} from './calculatePDiskSeverity';
import {calculateVDiskSeverity} from './calculateVDiskSeverity';
import {getPDiskType} from './getPDiskType';
import {getPDiskId, isFullVDiskData, makeVDiskLocationKey} from './helpers';
import type {PreparedPDisk, PreparedVDisk} from './types';

/** Slot data of the PDisk the VDisk is located on, for VDisks without nested PDisk data */
export interface VDiskHostPDiskSlot {
    /** Slot size merged from all sources, used for regular size limit */
    slotSize?: string | number;
    /** Slot size reported by Whiteboard only, used for WhiteboardSize */
    whiteboardSlotSize?: string | number;
    slotSizeInUnits?: number;
}

// hostPDiskSlot is used as size limit fallback source
// when VDisk data has no nested PDisk (e.g. in /pdisk/info response)
export function prepareWhiteboardVDiskData(
    vDiskState: TVDiskStateInfo | TVSlotId = {},
    hostPDiskSlot?: VDiskHostPDiskSlot,
): PreparedVDisk {
    const hasWhiteboardData =
        ('HasWhiteboardData' in vDiskState ? vDiskState.HasWhiteboardData : undefined) ??
        (isFullVDiskData(vDiskState) && Boolean(vDiskState.VDiskId));

    if (!isFullVDiskData(vDiskState)) {
        const {NodeId, PDiskId, VSlotId, ...restVDiskFields} = vDiskState;

        const StringifiedId = makeVDiskLocationKey(NodeId, PDiskId, VSlotId) ?? '';

        return {
            ...restVDiskFields,
            HasWhiteboardData: hasWhiteboardData,
            StringifiedId,
            NodeId,
            PDiskId,
            // Replace VSlotId with VDiskSlotId to match with PreparedVDisk type
            VDiskSlotId: VSlotId,
        };
    }

    const {
        PDisk,
        PDiskId,
        VDiskId,
        NodeId,
        Donors,
        AvailableSize: _availableSize,
        AllocatedSize: _allocatedSize,
        ...restVDiskFields
    } = vDiskState;

    // Prepare PDisk only if it is present
    const preparedPDisk = PDisk
        ? prepareWhiteboardPDiskData({...PDisk, NodeId: PDisk?.NodeId ?? NodeId})
        : undefined;

    const actualPDiskId = PDiskId ?? preparedPDisk?.PDiskId;

    const {vDiskSizeFields, WhiteboardSize} = prepareWhiteboardVDiskSizes(
        vDiskState,
        hasWhiteboardData,
        hostPDiskSlot,
    );

    const Severity = calculateVDiskSeverity(vDiskState);

    const StringifiedId = stringifyVdiskId(
        VDiskId ??
            (!isNil(NodeId) && !isNil(actualPDiskId) && !isNil(vDiskState.VDiskSlotId)
                ? {NodeId, PDiskId: actualPDiskId, VSlotId: vDiskState.VDiskSlotId}
                : undefined),
    );

    const preparedDonors = Donors?.map((donor) => {
        // Handle both TVDiskStateInfo and TVSlotId donor types
        if (isFullVDiskData(donor)) {
            // Full VDisk data
            return prepareWhiteboardVDiskData({...donor, DonorMode: true});
        } else {
            // TVSlotId data - create a minimal PreparedVDisk
            const {NodeId: dNodeId, PDiskId: dPDiskId, VSlotId: vSlotId} = donor;
            const stringifiedId =
                !isNil(dNodeId) && !isNil(dPDiskId) && !isNil(vSlotId)
                    ? `${dNodeId}-${dPDiskId}-${vSlotId}`
                    : '';

            return {
                NodeId: dNodeId,
                PDiskId: dPDiskId,
                VDiskSlotId: vSlotId,
                StringifiedId: stringifiedId,
                DonorMode: true,
            };
        }
    });

    return {
        ...restVDiskFields,
        ...vDiskSizeFields,
        WhiteboardSize,
        HasWhiteboardData: hasWhiteboardData,

        VDiskId,
        NodeId,
        PDiskId: actualPDiskId,
        PDisk: preparedPDisk,
        Donors: preparedDonors,

        Severity,
        StringifiedId,
    };
}

function prepareWhiteboardVDiskSizes(
    vDiskState: TVDiskStateInfo,
    hasWhiteboardData: boolean,
    hostPDiskSlot: VDiskHostPDiskSlot = {},
) {
    const {PDisk, AvailableSize, AllocatedSize, GroupSizeInUnits} = vDiskState;

    const weight = getVDiskOwnerWeight(
        GroupSizeInUnits,
        PDisk?.SlotSizeInUnits ?? hostPDiskSlot.slotSizeInUnits,
    );
    // Nested PDisk is Whiteboard data, so it is a valid source for both sizes
    const nestedSlotSize = PDisk?.EnforcedDynamicSlotSize;

    const vDiskSizeFields = prepareVDiskSizeFields({
        AvailableSize,
        AllocatedSize,
        SlotSize: getVDiskSlotQuota(nestedSlotSize ?? hostPDiskSlot.slotSize, weight),
    });

    // Slot size from other sources (e.g. BSC) should not get into Whiteboard size
    const WhiteboardSize = hasWhiteboardData
        ? prepareVDiskSizeFields({
              AvailableSize,
              AllocatedSize,
              SlotSize: getVDiskSlotQuota(
                  nestedSlotSize ?? hostPDiskSlot.whiteboardSlotSize,
                  weight,
              ),
          }).DisplaySize
        : undefined;

    return {vDiskSizeFields, WhiteboardSize};
}

function getPositiveUnits(units: number | undefined) {
    return isNumeric(units) && Number(units) > 0 ? Number(units) : 1;
}

/**
 * Number of PDisk slots occupied by VDisk
 *
 * Mirrors TPDiskConfig::GetOwnerWeight
 * https://github.com/ydb-platform/ydb/blob/main/ydb/core/blobstorage/pdisk/blobstorage_pdisk_config.h
 */
export function getVDiskOwnerWeight(groupSizeInUnits?: number, slotSizeInUnits?: number) {
    return Math.ceil(getPositiveUnits(groupSizeInUnits) / getPositiveUnits(slotSizeInUnits));
}

/** VDisk quota on PDisk: slot size multiplied by the number of slots occupied by VDisk */
export function getVDiskSlotQuota(slotSize: string | number | undefined, weight: number) {
    if (weight === 1 || !isNumeric(slotSize)) {
        return slotSize;
    }
    return Number(slotSize) * weight;
}

export function prepareWhiteboardPDiskData(
    pdiskState: TPDiskStateInfo & Pick<TPDiskInfo, 'StatusV2'> = {},
    whiteboardSizeSource: Pick<TPDiskStateInfo, 'AvailableSize' | 'TotalSize'> | null = pdiskState,
): PreparedPDisk {
    const hasWhiteboardData = pdiskState.HasWhiteboardData ?? Boolean(whiteboardSizeSource);
    const {
        AvailableSize,
        TotalSize,
        Category,
        State,
        PDiskId,
        NodeId,
        EnforcedDynamicSlotSize,
        ...restPDiskFields
    } = pdiskState;

    const StringifiedId = getPDiskId({nodeId: NodeId, pDiskId: PDiskId});

    const Type = getPDiskType(Category);

    const pdiskPreparedSizeFields = preparePDiskSizeFields({
        AvailableSize,
        TotalSize,
    });
    const WhiteboardSize =
        hasWhiteboardData && whiteboardSizeSource
            ? prepareWhiteboardPDiskSizeFields(whiteboardSizeSource)
            : undefined;

    const Severity = calculatePDiskSeverity({
        State,
        AllocatedPercent: pdiskPreparedSizeFields.AllocatedPercent,
    });

    return {
        ...restPDiskFields,
        ...pdiskPreparedSizeFields,
        HasWhiteboardData: hasWhiteboardData,
        ...(WhiteboardSize ? {WhiteboardSize} : {}),
        PDiskId,
        NodeId,
        StringifiedId,
        Type,
        Category,
        State,
        Severity,
        SlotSize: EnforcedDynamicSlotSize,
        DriveStatus: pdiskState.Status ?? pdiskState.StatusV2,
    };
}

function prepareWhiteboardPDiskSizeFields({
    AvailableSize,
    TotalSize,
}: Pick<TPDiskStateInfo, 'AvailableSize' | 'TotalSize'>) {
    const availableSize = parseOptionalNonNegativeNumber(AvailableSize);
    const totalSize = parseOptionalNonNegativeNumber(TotalSize);
    const preparedSizeFields = preparePDiskSizeFields({
        AvailableSize: availableSize,
        TotalSize: totalSize,
    });

    return {
        AllocatedSize:
            availableSize === undefined || totalSize === undefined
                ? undefined
                : preparedSizeFields.AllocatedSize,
        TotalSize: totalSize,
    };
}

export function prepareVDiskSizeFields({
    AvailableSize,
    AllocatedSize,
    SlotSize,
}: {
    AvailableSize: string | number | undefined;
    AllocatedSize: string | number | undefined;
    SlotSize: string | number | undefined;
}) {
    const parsedAvailable = Number(AvailableSize);
    const hasKnownAvailableSize = isNumeric(AvailableSize) && parsedAvailable >= 0;
    const available = hasKnownAvailableSize ? parsedAvailable : 0;
    // Unlike available, allocated is displayed in UI, it is incorrect to fallback it to 0
    const allocated = Number(AllocatedSize);
    const slotSize = Number(SlotSize);
    const hasSizeLimitFallback = !available && Boolean(slotSize);

    let sizeLimit = allocated + available;

    // If no available size or available size is 0, slot size should be used as limit
    if (hasSizeLimitFallback) {
        sizeLimit = slotSize;
    }

    const freeSize = getVDiskFreeSize({
        available,
        allocated,
        sizeLimit,
        hasKnownAvailableSize,
        hasSizeLimitFallback,
    });
    const allocatedPercent = sizeLimit > 0 ? Math.floor((allocated * 100) / sizeLimit) : NaN;

    // Preserve missing values for display without changing the legacy calculations above.
    const displayAllocatedSize = parseOptionalNonNegativeNumber(AllocatedSize);
    const displayAvailableSize = parseOptionalNonNegativeNumber(AvailableSize);
    const displaySlotSize = parseOptionalNonNegativeNumber(SlotSize);
    let displaySizeLimit: number | undefined;
    if (!displayAvailableSize && displaySlotSize) {
        displaySizeLimit = displaySlotSize;
    } else if (displayAllocatedSize !== undefined && displayAvailableSize !== undefined) {
        displaySizeLimit = displayAllocatedSize + displayAvailableSize;
    }

    return {
        AvailableSize: available,
        AllocatedSize: allocated,
        SizeLimit: sizeLimit,
        FreeSize: freeSize,
        AllocatedPercent: allocatedPercent,
        DisplaySize: {
            AllocatedSize: displayAllocatedSize,
            SizeLimit: displaySizeLimit,
        },
    };
}

function getVDiskFreeSize({
    available,
    allocated,
    sizeLimit,
    hasKnownAvailableSize,
    hasSizeLimitFallback,
}: {
    available: number;
    allocated: number;
    sizeLimit: number;
    hasKnownAvailableSize: boolean;
    hasSizeLimitFallback: boolean;
}) {
    if (!hasSizeLimitFallback && hasKnownAvailableSize) {
        return available;
    }

    if (!Number.isFinite(sizeLimit) || sizeLimit < 0) {
        return NaN;
    }

    if (!Number.isFinite(allocated) || allocated < 0) {
        return hasSizeLimitFallback ? NaN : sizeLimit;
    }

    if (hasSizeLimitFallback) {
        return Math.max(sizeLimit - allocated, 0);
    }

    if (Number.isFinite(available) && available >= 0) {
        return available;
    }

    return Math.max(sizeLimit - allocated, 0);
}

export function preparePDiskSizeFields({
    AvailableSize,
    TotalSize,
}: {
    AvailableSize: string | number | undefined;
    TotalSize: string | number | undefined;
}) {
    const available = Number(AvailableSize);
    const total = Number(TotalSize);
    const allocated = total - available;
    // Return NaN if total is 0 or invalid to indicate no data
    const allocatedPercent = total > 0 ? Math.floor((allocated * 100) / total) : NaN;

    return {
        AvailableSize: available,
        TotalSize: total,
        AllocatedSize: allocated,
        AllocatedPercent: allocatedPercent,
    };
}

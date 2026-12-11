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

/** PDisk data that defines the quota of a VDisk located on it */
export interface PDiskSlotQuotaSource {
    slotSize?: string | number;
    slotSizeInUnits?: number;
    expectedSlotSize?: string | number;
    userChunkPoolSize?: string | number;
}

/**
 * Slot data of the PDisk the VDisk is located on, for VDisks without nested PDisk data.
 * Own fields are merged from all sources and used for regular size limit
 */
export interface VDiskHostPDiskSlot extends PDiskSlotQuotaSource {
    /** Data reported by Whiteboard only, used for WhiteboardSize */
    whiteboard?: PDiskSlotQuotaSource;
}

export function getPDiskSlotQuotaSource(
    pDisk: Pick<
        TPDiskStateInfo,
        'EnforcedDynamicSlotSize' | 'SlotSizeInUnits' | 'ExpectedSlotSize' | 'UserChunkPoolSize'
    > = {},
): PDiskSlotQuotaSource {
    return {
        slotSize: pDisk.EnforcedDynamicSlotSize,
        slotSizeInUnits: pDisk.SlotSizeInUnits,
        expectedSlotSize: pDisk.ExpectedSlotSize,
        userChunkPoolSize: pDisk.UserChunkPoolSize,
    };
}

function mergeQuotaSources(
    primary: PDiskSlotQuotaSource,
    fallback: PDiskSlotQuotaSource = {},
): PDiskSlotQuotaSource {
    return {
        slotSize: primary.slotSize ?? fallback.slotSize,
        slotSizeInUnits: primary.slotSizeInUnits ?? fallback.slotSizeInUnits,
        expectedSlotSize: primary.expectedSlotSize ?? fallback.expectedSlotSize,
        userChunkPoolSize: primary.userChunkPoolSize ?? fallback.userChunkPoolSize,
    };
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

    // Nested PDisk is Whiteboard data, so it is a valid source for both sizes
    const nestedPDiskSlot = getPDiskSlotQuotaSource(PDisk);

    const vDiskSizeFields = prepareVDiskSizeFields({
        AvailableSize,
        AllocatedSize,
        ...getVDiskQuotaFields({
            ...mergeQuotaSources(nestedPDiskSlot, hostPDiskSlot),
            groupSizeInUnits: GroupSizeInUnits,
        }),
    });

    // PDisk data from other sources (e.g. BSC) should not get into Whiteboard size
    const WhiteboardSize = hasWhiteboardData
        ? prepareVDiskSizeFields({
              AvailableSize,
              AllocatedSize,
              ...getVDiskQuotaFields({
                  ...mergeQuotaSources(nestedPDiskSlot, hostPDiskSlot.whiteboard),
                  groupSizeInUnits: GroupSizeInUnits,
              }),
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
    // A missing divisor in a partial Viewer response does not imply a one-unit slot.
    if (parseOptionalNonNegativeNumber(slotSizeInUnits) === undefined) {
        return 1;
    }
    return Math.ceil(getPositiveUnits(groupSizeInUnits) / getPositiveUnits(slotSizeInUnits));
}

export interface VDiskSlotQuotaParams extends PDiskSlotQuotaSource {
    groupSizeInUnits?: number;
}

/**
 * VDisk quota on PDisk: slot size multiplied by the number of slots occupied by VDisk
 *
 * Mirrors TPDiskConfig::GetOwnerQuota:
 * - ExpectedSlotSize is the slot size when EnforcedDynamicSlotSize is missing or zero;
 * - with ExpectedSlotSize set, slot size is multiplied by group size
 *   and capped by UserChunkPoolSize. Missing inputs leave the fixed quota unknown.
 */
export function getVDiskSlotQuota({
    slotSize,
    groupSizeInUnits,
    slotSizeInUnits,
    expectedSlotSize,
    userChunkPoolSize,
}: VDiskSlotQuotaParams) {
    const hasExpectedSlotSize = Number(expectedSlotSize) > 0;
    const baseSlotSize =
        hasExpectedSlotSize && !(Number(slotSize) > 0) ? expectedSlotSize : slotSize;

    if (!isNumeric(baseSlotSize)) {
        return baseSlotSize;
    }

    if (hasExpectedSlotSize) {
        const poolSize = parseOptionalNonNegativeNumber(userChunkPoolSize);
        if (poolSize === 0) {
            return 0;
        }
        const groupUnits = parseOptionalNonNegativeNumber(groupSizeInUnits);
        if (poolSize === undefined || groupUnits === undefined) {
            return undefined;
        }
        return Math.min(Number(baseSlotSize) * Math.max(1, groupUnits), poolSize);
    }

    const multiplier = getVDiskOwnerWeight(groupSizeInUnits, slotSizeInUnits);

    // Keep the source value as is when there is nothing to scale
    return multiplier === 1 ? baseSlotSize : Number(baseSlotSize) * multiplier;
}

/** Quota fields for prepareVDiskSizeFields */
export function getVDiskQuotaFields(params: VDiskSlotQuotaParams) {
    return {
        SlotSize: getVDiskSlotQuota(params),
        IsHardQuota: Number(params.expectedSlotSize) > 0,
    };
}

/**
 * VDisk size to display: Whiteboard data when capacity metrics are enabled,
 * otherwise data merged from all sources. Missing values stay unknown.
 */
export function getVDiskDisplaySize(
    data: Pick<PreparedVDisk, 'AllocatedSize' | 'SizeLimit' | 'DisplaySize' | 'WhiteboardSize'>,
    {capacityMetricsEnabled}: {capacityMetricsEnabled: boolean},
): {AllocatedSize?: number; SizeLimit?: number} {
    return (capacityMetricsEnabled ? data.WhiteboardSize : undefined) ?? data.DisplaySize ?? data;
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
    IsHardQuota = false,
}: {
    AvailableSize: string | number | undefined;
    AllocatedSize: string | number | undefined;
    SlotSize: string | number | undefined;
    /**
     * The PDisk uses a fixed quota. SlotSize is absent when Viewer omits its inputs.
     */
    IsHardQuota?: boolean;
}) {
    const parsedAvailable = Number(AvailableSize);
    const hasKnownAvailableSize = isNumeric(AvailableSize) && parsedAvailable >= 0;
    // Unlike available, allocated is displayed in UI, it is incorrect to fallback it to 0
    const allocated = Number(AllocatedSize);
    const slotSize = Number(SlotSize);
    const hasHardQuota = IsHardQuota && isNumeric(SlotSize) && slotSize >= 0;

    let available = hasKnownAvailableSize ? parsedAvailable : 0;
    if (hasHardQuota) {
        // Smaller available size reported by VDisk is preserved
        available = Math.min(available, getQuotaRemainder(slotSize, allocated));
    }

    // If no available size or available size is 0, slot size should be used as limit.
    // Zero slot size means unknown, unless it is a hard quota
    const hasSizeLimitFallback = !available && (Boolean(slotSize) || hasHardQuota);

    // With a fixed quota, zero reported free space can also mean the VDisk is over quota.
    const canUseReportedTotal = !IsHardQuota || available > 0;
    let sizeLimit = canUseReportedTotal ? allocated + available : NaN;

    if (hasSizeLimitFallback || hasHardQuota) {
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
    if (hasHardQuota || (!displayAvailableSize && displaySlotSize)) {
        displaySizeLimit = displaySlotSize;
    } else if (
        canUseReportedTotal &&
        displayAllocatedSize !== undefined &&
        displayAvailableSize !== undefined
    ) {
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

function getQuotaRemainder(quota: number, allocated: number) {
    if (!Number.isFinite(allocated) || allocated < 0) {
        return quota;
    }
    return Math.max(quota - allocated, 0);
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

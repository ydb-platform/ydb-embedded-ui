import type {TPDiskInfoResponse} from '../../../types/api/pdisk';
import type {TEvSystemStateResponse} from '../../../types/api/systemState';
import {getArray, valueIsDefined} from '../../../utils';
import {calculateVDiskSeverity} from '../../../utils/disks/calculateVDiskSeverity';
import {getSpaceSeverity, setDonorRecipientReferences} from '../../../utils/disks/helpers';
import {
    prepareWhiteboardPDiskData,
    prepareWhiteboardVDiskData,
} from '../../../utils/disks/prepareDisks';
import {prepareNodeSystemState} from '../../../utils/nodes';

import type {PDiskData, SlotItem} from './types';

export function preparePDiskDataResponse([pdiskResponse = {}, nodeResponse]: [
    TPDiskInfoResponse,
    TEvSystemStateResponse,
]): PDiskData {
    const rawNode = nodeResponse.SystemStateInfo?.[0];
    const preparedNode = prepareNodeSystemState(rawNode);

    const {BSC = {}, Whiteboard = {}} = pdiskResponse || {};

    const {PDisk: WhiteboardPDiskData = {}, VDisks: WhiteboardVDisksData = []} = Whiteboard;
    const {PDisk: BSCPDiskData = {}} = BSC;

    const preparedPDisk = prepareWhiteboardPDiskData(
        {
            ...BSCPDiskData,
            ...WhiteboardPDiskData,
        },
        Whiteboard.PDisk ?? null,
    );

    const NodeId = preparedPDisk.NodeId ?? preparedNode.NodeId;

    const {
        LogUsedSize,
        LogTotalSize,
        TotalSize: PDiskTotalSize,
        SystemSize,
        ExpectedSlotCount,
        SlotSize,
        NumActiveSlots,
    } = preparedPDisk;

    let logSlot: SlotItem<'log'> | undefined;

    if (valueIsDefined(LogTotalSize)) {
        const usagePercent = (Number(LogUsedSize) * 100) / Number(LogTotalSize);

        logSlot = {
            SlotType: 'log',
            Used: Number(LogUsedSize),
            Total: Number(LogTotalSize),
            UsagePercent: usagePercent,
            Severity: getSpaceSeverity(usagePercent),
            SlotData: {
                LogUsedSize,
                LogTotalSize,
                SystemSize,
            },
        };
    }

    const hostPDiskSlot = {
        slotSize: SlotSize,
        // BSC slot size should not get into VDisk WhiteboardSize
        whiteboardSlotSize: WhiteboardPDiskData.EnforcedDynamicSlotSize,
        slotSizeInUnits: preparedPDisk.SlotSizeInUnits,
        expectedSlotSize: preparedPDisk.ExpectedSlotSize,
        userChunkPoolSize: preparedPDisk.UserChunkPoolSize,
    };

    const preparedVDisks = WhiteboardVDisksData.map((disk) => ({
        // VDisks in pdisk info response have no nested PDisk data,
        // so PDisk slot size should be passed explicitly to calculate VDisk size limit
        ...prepareWhiteboardVDiskData({...disk, NodeId}, hostPDiskSlot),
        PDiskType: preparedPDisk.Type,
        PDiskPath: preparedPDisk.Path,
    }));

    setDonorRecipientReferences((cb) => {
        for (const vDisk of preparedVDisks) {
            cb(vDisk);
        }
    });

    preparedVDisks.sort((disk1, disk2) => Number(disk2.VDiskSlotId) - Number(disk1.VDiskSlotId));

    const vdisksSlots: SlotItem<'vDisk'>[] = preparedVDisks.map((preparedVDisk) => {
        // Use full VDisk severity calculation to match the coloring in Storage table columns
        // This includes VDiskState, DiskSpace, FrontQueues, and Replicated status
        // VDisks with their full statuses can be seen in popup on hover, in Storage table and on vdisks pages
        const slotSeverity = calculateVDiskSeverity(preparedVDisk);

        const used = Number(preparedVDisk.AllocatedSize);
        let total = Number(preparedVDisk.SizeLimit);

        // In case used size is more than limit
        // use used size as total to show correct slot relative size
        if (used > total) {
            total = used;
        }

        return {
            SlotType: 'vDisk',
            Id: preparedVDisk.VDiskId?.GroupID,
            Title: preparedVDisk.StoragePoolName,
            Severity: slotSeverity,
            Used: used,
            Total: total,
            UsagePercent: preparedVDisk.AllocatedPercent,

            SlotData: preparedVDisk,
        };
    });

    let emptySlots: SlotItem<'empty'>[] = [];

    // Use NumActiveSlots from API if available, otherwise fallback to vdisksSlots.length
    // NumActiveSlots accounts for VDisks that occupy multiple physical slots (GroupSizeInUnits > 1)
    const occupiedSlots = NumActiveSlots ?? vdisksSlots.length;

    if (ExpectedSlotCount && ExpectedSlotCount > occupiedSlots) {
        const emptySlotsCount = ExpectedSlotCount - occupiedSlots;

        let emptySlotSize = Number(SlotSize);

        if (isNaN(emptySlotSize)) {
            const vDisksTotalSize = vdisksSlots.reduce((sum, item) => {
                return item.Total ? sum + item.Total : sum;
            }, 0);
            emptySlotSize =
                (Number(PDiskTotalSize) - vDisksTotalSize - Number(LogTotalSize)) / emptySlotsCount;
        }

        emptySlots = getArray(emptySlotsCount).map((): SlotItem<'empty'> => {
            return {
                SlotType: 'empty',
                Total: emptySlotSize,
                Severity: 1,
                SlotData: {
                    Size: emptySlotSize,
                },
            };
        });
    }

    const diskSlots: PDiskData['SlotItems'] = [...vdisksSlots, ...emptySlots];

    if (logSlot && diskSlots.length > 0) {
        diskSlots.unshift(logSlot);
    }

    return {
        ...preparedPDisk,
        NodeId,
        NodeHost: preparedNode.Host,
        NodeType: preparedNode.Roles?.[0],
        NodeDC: preparedNode.DC,
        NodeDCKey: preparedNode.DCKey,
        NodeRack: preparedNode.Rack,
        SlotItems: diskSlots,
    };
}

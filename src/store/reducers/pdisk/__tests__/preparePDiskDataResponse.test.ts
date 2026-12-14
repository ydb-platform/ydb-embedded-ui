import {EFlag} from '../../../../types/api/enums';
import type {TPDiskInfoResponse} from '../../../../types/api/pdisk';
import {EVDiskState} from '../../../../types/api/vdisk';
import {preparePDiskDataResponse} from '../utils';

describe('preparePDiskDataResponse', () => {
    test('keeps the datacenter caption separate from its bridge color key', () => {
        const result = preparePDiskDataResponse([
            {},
            {
                SystemStateInfo: [{Location: {DataCenter: 'dc-a', BridgePileName: 'pile-a'}}],
            },
        ]);
        expect(result).toMatchObject({NodeDC: 'dc-a', NodeDCKey: 'P=PILE-A/DC-A'});
    });

    const rawData = {
        Whiteboard: {
            PDisk: {
                PDiskId: 1,
                ChangeTime: '1738670321505',
                Path: '/ydb_data/pdisk1tmbtrl7c.data',
                Guid: '1',
                Category: '0',
                AvailableSize: '66454552576',
                TotalSize: '100000000000',
                State: 'Normal',
                Device: 'Green',
                Realtime: 'Green',
                SerialNumber: '',
                SystemSize: '2000000000',
                LogUsedSize: '2000000000',
                LogTotalSize: '60000000000',
                EnforcedDynamicSlotSize: '20000000000',
                NumActiveSlots: 1,
            },
            VDisks: [
                {
                    VDiskId: {
                        GroupID: 2181038081,
                        GroupGeneration: 1,
                        Ring: 0,
                        Domain: 0,
                        VDisk: 0,
                    },
                    ChangeTime: '1738672482849',
                    PDiskId: 1,
                    VDiskSlotId: 1001,
                    Guid: '1',
                    Kind: '0',
                    VDiskState: 'OK',
                    DiskSpace: 'Green',
                    SatisfactionRank: {
                        FreshRank: {
                            Flag: 'Green',
                        },
                        LevelRank: {
                            Flag: 'Green',
                        },
                    },
                    Replicated: true,
                    ReplicationProgress: 1,
                    ReplicationSecondsRemaining: 0,
                    AllocatedSize: '5000000000',
                    AvailableSize: '20000000000',
                    HasUnreadableBlobs: false,
                    IncarnationGuid: '13331041715376219418',
                    InstanceGuid: '18177015420302975983',
                    FrontQueues: 'Green',
                    StoragePoolName: 'dynamic_storage_pool:1',
                    ReadThroughput: '0',
                    WriteThroughput: '0',
                },
            ],
        },
        BSC: {
            PDisk: {
                Type: 'ROT',
                Kind: '0',
                Path: '/ydb_data/pdisk1tmbtrl7c.data',
                Guid: '1',
                BoxId: '1',
                SharedWithOs: false,
                ReadCentric: false,
                AvailableSize: '66454552576',
                TotalSize: '68719476736',
                StatusV2: 'ACTIVE',
                StatusChangeTimestamp: '1737458853219782',
                EnforcedDynamicSlotSize: '20000000000',
                ExpectedSlotCount: 16,
                NumActiveSlots: 1,
                Category: '0',
                DecommitStatus: 'DECOMMIT_NONE',
                State: 'Normal',
            },
            VDisks: [
                {
                    Key: {
                        NodeId: 1,
                        PDiskId: 1,
                        VSlotId: 0,
                    },
                    Info: {
                        GroupId: 0,
                        GroupGeneration: 1,
                        FailRealm: 0,
                        FailDomain: 0,
                        VDisk: 0,
                        AllocatedSize: '1000000000',
                        AvailableSize: '20000000000',
                        StatusV2: 'READY',
                        Kind: 'Default',
                        DiskSpace: 'Green',
                        Replicated: true,
                        State: 'OK',
                    },
                },
            ],
        },
    } as unknown as TPDiskInfoResponse;

    test('Should correctly retrieve slots', () => {
        const preparedData = preparePDiskDataResponse([rawData, {}]);

        // rawData has NumActiveSlots: 1, ExpectedSlotCount: 16
        // So: 1 log + 1 vdisk + (16 - 1) empty = 1 + 1 + 15 = 17 total
        expect(preparedData.SlotItems?.length).toEqual(17);
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'log').length).toEqual(1);
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'vDisk').length).toEqual(
            1,
        );
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'empty').length).toEqual(
            15,
        );
    });

    test('Should preserve missing Whiteboard size instead of falling back to BSC size', () => {
        const data = {
            BSC: {
                PDisk: {
                    AvailableSize: '75',
                    TotalSize: '100',
                },
            },
            Whiteboard: {
                PDisk: {
                    AvailableSize: null,
                    TotalSize: null,
                },
            },
        } as unknown as TPDiskInfoResponse;

        expect(preparePDiskDataResponse([data, {}]).WhiteboardSize).toEqual({
            AllocatedSize: undefined,
            TotalSize: undefined,
        });
    });

    test('Should omit the Whiteboard size marker when only BSC size is present', () => {
        const data: TPDiskInfoResponse = {
            BSC: {
                PDisk: {
                    AvailableSize: '75',
                    TotalSize: '100',
                },
            },
        };

        expect(preparePDiskDataResponse([data, {}])).not.toHaveProperty('WhiteboardSize');
    });

    test('Should correctly calculate empty slots size if EnforcedDynamicSlotSize is provided', () => {
        const preparedData = preparePDiskDataResponse([rawData, {}]);

        expect(preparedData.SlotItems?.find((slot) => slot.SlotType === 'empty')?.Total).toEqual(
            20_000_000_000,
        );
    });
    test('Should correctly calculate empty slots size if EnforcedDynamicSlotSize is undefined', () => {
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    EnforcedDynamicSlotSize: undefined,
                },
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    EnforcedDynamicSlotSize: undefined,
                },
            },
        };
        const preparedData = preparePDiskDataResponse([data, {}]);

        expect(preparedData.SlotItems?.find((slot) => slot.SlotType === 'empty')?.Total).toEqual(
            1_000_000_000,
        );
    });
    test('Should return yellow or red severity for log if its size exceeds thresholds', () => {
        const dataWarning: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    LogUsedSize: '90',
                    LogTotalSize: '100',
                },
            },
        };
        const preparedDataWarning = preparePDiskDataResponse([dataWarning, {}]);

        // Yellow severity
        expect(
            preparedDataWarning.SlotItems?.find((slot) => slot.SlotType === 'log')?.Severity,
        ).toEqual(3);

        const dataDanger: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    LogUsedSize: '99',
                    LogTotalSize: '100',
                },
            },
        };
        const preparedDataDanger = preparePDiskDataResponse([dataDanger, {}]);

        // Red severity
        expect(
            preparedDataDanger.SlotItems?.find((slot) => slot.SlotType === 'log')?.Severity,
        ).toEqual(5);
    });
    test('Should return yellow or red severity for vdisk if its size exceeds thresholds', () => {
        const dataWarning: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        AllocatedSize: '90',
                        AvailableSize: '10',
                        DiskSpace: EFlag.Yellow,
                    },
                ],
            },
        };
        const preparedDataWarning = preparePDiskDataResponse([dataWarning, {}]);

        // Yellow severity
        expect(
            preparedDataWarning.SlotItems?.find((slot) => slot.SlotType === 'vDisk')?.Severity,
        ).toEqual(3);

        const dataDanger: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        AllocatedSize: '99',
                        AvailableSize: '1',
                        DiskSpace: EFlag.Orange,
                        VDiskState: EVDiskState.SyncGuidRecoveryError,
                    },
                ],
            },
        };
        const preparedDataDanger = preparePDiskDataResponse([dataDanger, {}]);

        // Red severity (VDiskState error gives severity 5)
        expect(
            preparedDataDanger.SlotItems?.find((slot) => slot.SlotType === 'vDisk')?.Severity,
        ).toEqual(5);
    });

    test('Should use VDisk statuses for severity calculation', () => {
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        DiskSpace: EFlag.Yellow,
                        FrontQueues: EFlag.Orange,
                        VDiskState: EVDiskState.SyncGuidRecoveryError,
                        AllocatedSize: '10',
                        AvailableSize: '90',
                    },
                ],
            },
        };
        const preparedData = preparePDiskDataResponse([data, {}]);

        // Red severity because VDiskState is SyncGuidRecoveryError
        expect(preparedData.SlotItems?.find((slot) => slot.SlotType === 'vDisk')?.Severity).toEqual(
            5,
        );
    });

    test('Should use used size as total for VDisk slot when used size exceeds size limit', () => {
        const dataWithExceededVDiskUsage: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    EnforcedDynamicSlotSize: '15000000000', // 15GB slot size
                },
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        AllocatedSize: '20000000000', // 20GB used (exceeds 15GB slot size)
                        AvailableSize: '0', // 0 available, so slot size should be used as limit
                    },
                ],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    EnforcedDynamicSlotSize: '15000000000', // 15GB slot size
                },
            },
        };
        const preparedData = preparePDiskDataResponse([dataWithExceededVDiskUsage, {}]);

        const vDiskSlot = preparedData.SlotItems?.find((slot) => slot.SlotType === 'vDisk');

        expect(vDiskSlot?.Used).toEqual(20_000_000_000); // 20GB used
        // Since used (20GB) > sizeLimit (15GB), total should be set to used size
        expect(vDiskSlot?.Total).toEqual(20_000_000_000); // Total equals used when used exceeds limit
        // Actual limit is PDisk slot size, it should be the same as on VDisk page and in VDisk popup
        expect(vDiskSlot?.SlotData.SizeLimit).toEqual(15_000_000_000);
        expect(vDiskSlot?.SlotData.WhiteboardSize).toEqual({
            AllocatedSize: 20_000_000_000,
            SizeLimit: 15_000_000_000,
        });
        expect(vDiskSlot?.UsagePercent).toEqual(133);
    });

    test('Should scale VDisk size limit by the number of slots it occupies', () => {
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    EnforcedDynamicSlotSize: '15000000000',
                    SlotSizeInUnits: 1,
                },
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        GroupSizeInUnits: 2,
                        AllocatedSize: '30000000000',
                        AvailableSize: '0',
                    },
                ],
            },
        };
        const vDiskSlot = preparePDiskDataResponse([data, {}]).SlotItems?.find(
            (slot) => slot.SlotType === 'vDisk',
        );

        expect(vDiskSlot?.SlotData.SizeLimit).toEqual(30_000_000_000);
        expect(vDiskSlot?.SlotData.WhiteboardSize).toEqual({
            AllocatedSize: 30_000_000_000,
            SizeLimit: 30_000_000_000,
        });
        expect(vDiskSlot?.UsagePercent).toEqual(100);
    });

    test('Should not use BSC slot size for VDisk WhiteboardSize', () => {
        const {EnforcedDynamicSlotSize: _slotSize, ...whiteboardPDisk} =
            rawData.Whiteboard?.PDisk ?? {};
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: whiteboardPDisk,
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        AllocatedSize: '1000000000',
                        AvailableSize: undefined,
                    },
                ],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {...rawData.BSC?.PDisk, EnforcedDynamicSlotSize: '4000000000'},
            },
        };
        const vDiskSlot = preparePDiskDataResponse([data, {}]).SlotItems?.find(
            (slot) => slot.SlotType === 'vDisk',
        );

        expect(vDiskSlot?.SlotData.SizeLimit).toEqual(4_000_000_000);
        expect(vDiskSlot?.SlotData.WhiteboardSize).toEqual({AllocatedSize: 1_000_000_000});
    });

    test('Should use ExpectedSlotSize as slot size when EnforcedDynamicSlotSize is zero', () => {
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    EnforcedDynamicSlotSize: '0',
                    ExpectedSlotSize: '100000000000',
                    UserChunkPoolSize: '300000000000',
                },
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        GroupSizeInUnits: 2,
                        AllocatedSize: '210000000000',
                        AvailableSize: '0',
                    },
                ],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {...rawData.BSC?.PDisk, EnforcedDynamicSlotSize: '0'},
            },
        };
        const vDiskSlot = preparePDiskDataResponse([data, {}]).SlotItems?.find(
            (slot) => slot.SlotType === 'vDisk',
        );

        expect(vDiskSlot?.SlotData.SizeLimit).toEqual(200_000_000_000);
        expect(vDiskSlot?.UsagePercent).toEqual(105);
    });

    test('uses the reported capacity for a BSC VDisk without group units', () => {
        const data: TPDiskInfoResponse = {
            BSC: {PDisk: {ExpectedSlotSize: '96', UserChunkPoolSize: '300'}},
            Whiteboard: {
                VDisks: [
                    {
                        VDiskId: {},
                        HasWhiteboardData: false,
                        AllocatedSize: '120',
                        AvailableSize: '72',
                    },
                ],
            },
        };
        const slot = preparePDiskDataResponse([data, {}]).SlotItems?.find(
            (item) => item.SlotType === 'vDisk',
        );

        expect(slot?.SlotData).toMatchObject({
            SizeLimit: 192,
            FreeSize: 72,
            DisplaySize: {AllocatedSize: 120, SizeLimit: 192},
        });
    });

    test('Should not use BSC quota limits for VDisk WhiteboardSize', () => {
        const data: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    EnforcedDynamicSlotSize: '96000000000',
                    ExpectedSlotSize: '100000000000',
                },
                VDisks: [
                    {
                        ...rawData.Whiteboard?.VDisks?.[0],
                        GroupSizeInUnits: 2,
                        AllocatedSize: '150000000000',
                        AvailableSize: '0',
                    },
                ],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {...rawData.BSC?.PDisk, UserChunkPoolSize: '150000000000'},
            },
        };
        const vDiskSlot = preparePDiskDataResponse([data, {}]).SlotItems?.find(
            (slot) => slot.SlotType === 'vDisk',
        );

        expect(vDiskSlot?.SlotData.SizeLimit).toEqual(150_000_000_000);
        expect(vDiskSlot?.SlotData.WhiteboardSize).toEqual({
            AllocatedSize: 150_000_000_000,
            SizeLimit: undefined,
        });
    });

    test('Should use NumActiveSlots when calculating empty slots', () => {
        // Scenario: 1 VDisk that occupies 2 physical slots (GroupSizeInUnits: 2)
        const dataWithMultiSlotVDisk: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    NumActiveSlots: 2, // VDisk occupies 2 slots
                },
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    ExpectedSlotCount: 18,
                    NumActiveSlots: 2, // VDisk occupies 2 slots
                },
            },
        };
        const preparedData = preparePDiskDataResponse([dataWithMultiSlotVDisk, {}]);

        // Expected: 1 log + 1 vdisk + 16 empty = 18 total
        // (18 expected - 2 active slots = 16 empty)
        expect(preparedData.SlotItems?.length).toEqual(18);
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'log').length).toEqual(1);
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'vDisk').length).toEqual(
            1,
        );
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'empty').length).toEqual(
            16,
        );
    });

    test('Should fallback to vdisksSlots.length when NumActiveSlots is undefined', () => {
        const dataWithoutNumActiveSlots: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    NumActiveSlots: undefined,
                },
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    NumActiveSlots: undefined,
                },
            },
        };
        const preparedData = preparePDiskDataResponse([dataWithoutNumActiveSlots, {}]);

        // When NumActiveSlots is undefined, fallback to vdisksSlots.length (1)
        // Expected: 1 log + 1 vdisk + (16 - 1) empty = 1 + 1 + 15 = 17 total
        expect(preparedData.SlotItems?.length).toEqual(17);
        expect(preparedData.SlotItems?.filter((slot) => slot.SlotType === 'empty').length).toEqual(
            15,
        );
    });

    test('Should set Recipient on donor VDisk and synchronize donor ref StringifiedId', () => {
        // Donor VDisk at slot 1002 — a top-level whiteboard entry
        const donorVDisk = {
            VDiskId: {
                GroupID: 2181038080,
                GroupGeneration: 1,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            PDiskId: 1,
            VDiskSlotId: 1002,
            VDiskState: EVDiskState.OK,
            DiskSpace: EFlag.Green,
            FrontQueues: EFlag.Green,
            Replicated: true,
            DonorMode: true,
            AllocatedSize: '1000000000',
            AvailableSize: '19000000000',
            HasUnreadableBlobs: false,
        };

        // Acceptor VDisk at slot 1001 — references the donor via Donors array
        // Replicated must be false so that setDonorRecipientReferences processes its Donors
        const acceptorVDisk = {
            ...rawData.Whiteboard?.VDisks?.[0],
            Replicated: false,
            Donors: [
                // TVSlotId pointing to the donor's physical location
                {NodeId: 1, PDiskId: 1, VSlotId: 1002},
            ],
        };

        const dataWithDonors: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    NodeId: 1,
                    NumActiveSlots: 2,
                },
                VDisks: [acceptorVDisk, donorVDisk],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    NumActiveSlots: 2,
                },
            },
        };

        const preparedData = preparePDiskDataResponse([dataWithDonors, {}]);

        const vDiskSlots = preparedData.SlotItems?.filter((slot) => slot.SlotType === 'vDisk');
        expect(vDiskSlots?.length).toEqual(2);

        // Find the donor slot by its VDiskSlotId
        const donorSlot = vDiskSlots?.find(
            (slot) => slot.SlotType === 'vDisk' && slot.SlotData.VDiskSlotId === 1002,
        );
        expect(donorSlot).toBeDefined();

        // The donor should have a Recipient reference pointing back to the acceptor
        expect(donorSlot?.SlotData.Recipient).toBeDefined();
        expect(donorSlot?.SlotData.Recipient?.NodeId).toEqual(1);

        // Find the acceptor slot
        const acceptorSlot = vDiskSlots?.find(
            (slot) => slot.SlotType === 'vDisk' && slot.SlotData.VDiskSlotId === 1001,
        );
        expect(acceptorSlot).toBeDefined();

        // The acceptor's Donors entry should have its StringifiedId synchronized
        // with the real donor's StringifiedId (VDiskID-based, not slot-based)
        const donorEntry = acceptorSlot?.SlotData.Donors?.[0];
        expect(donorEntry).toBeDefined();
        expect(donorEntry?.StringifiedId).toEqual(donorSlot?.SlotData.StringifiedId);
    });

    test('Should not set Recipient on donor VDisk when acceptor is already Replicated', () => {
        // Donor VDisk at slot 1002
        const donorVDisk = {
            VDiskId: {
                GroupID: 2181038080,
                GroupGeneration: 1,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            PDiskId: 1,
            VDiskSlotId: 1002,
            VDiskState: EVDiskState.OK,
            DiskSpace: EFlag.Green,
            FrontQueues: EFlag.Green,
            Replicated: true,
            DonorMode: true,
            AllocatedSize: '1000000000',
            AvailableSize: '19000000000',
            HasUnreadableBlobs: false,
        };

        // Acceptor VDisk at slot 1001 — already Replicated, so donors should not be processed
        const acceptorVDisk = {
            ...rawData.Whiteboard?.VDisks?.[0],
            Replicated: true,
            Donors: [{NodeId: 1, PDiskId: 1, VSlotId: 1002}],
        };

        const dataWithDonors: TPDiskInfoResponse = {
            ...rawData,
            Whiteboard: {
                ...rawData.Whiteboard,
                PDisk: {
                    ...rawData.Whiteboard?.PDisk,
                    NodeId: 1,
                    NumActiveSlots: 2,
                },
                VDisks: [acceptorVDisk, donorVDisk],
            },
            BSC: {
                ...rawData.BSC,
                PDisk: {
                    ...rawData.BSC?.PDisk,
                    NumActiveSlots: 2,
                },
            },
        };

        const preparedData = preparePDiskDataResponse([dataWithDonors, {}]);

        const vDiskSlots = preparedData.SlotItems?.filter((slot) => slot.SlotType === 'vDisk');
        expect(vDiskSlots?.length).toEqual(2);

        // Find the donor slot by its VDiskSlotId
        const donorSlot = vDiskSlots?.find(
            (slot) => slot.SlotType === 'vDisk' && slot.SlotData.VDiskSlotId === 1002,
        );
        expect(donorSlot).toBeDefined();

        // The donor should NOT have a Recipient because the acceptor is already Replicated
        expect(donorSlot?.SlotData.Recipient).toBeUndefined();
    });
});

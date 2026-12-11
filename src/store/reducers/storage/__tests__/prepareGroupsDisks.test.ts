import {ECapacityAlert} from '../../../../types/api/enums';
import type {TPDiskStateInfo} from '../../../../types/api/pdisk';
import type {TStoragePDisk, TStorageVDisk} from '../../../../types/api/storage';
import type {TVDiskStateInfo} from '../../../../types/api/vdisk';
import {prepareGroupsPDisk, prepareGroupsVDisk} from '../prepareGroupsDisks';

const vDiskWithCapacityMetrics = {
    VDiskId: {
        GroupID: 0,
        GroupGeneration: 0,
        Ring: 0,
        Domain: 0,
        VDisk: 0,
    },
    GroupSizeInUnits: 0,
    VDiskSlotUsage: 82.25,
    VDiskRawUsage: 64.5,
    NormalizedOccupancy: 0.92,
    CapacityAlert: ECapacityAlert.LIGHTYELLOW,
} satisfies TVDiskStateInfo;

const pDiskWithCapacityMetrics = {
    SlotSizeInUnits: 0,
    PDiskUsage: 70.5,
    PDiskCapacityAlert: ECapacityAlert.ORANGE,
} satisfies TPDiskStateInfo;

describe('prepareGroupsVDisk', () => {
    test('Should preserve nested Whiteboard capacity metrics including zero values', () => {
        const preparedData = prepareGroupsVDisk({
            Whiteboard: vDiskWithCapacityMetrics,
            PDisk: {Whiteboard: pDiskWithCapacityMetrics},
        });

        expect(preparedData).toEqual(expect.objectContaining(vDiskWithCapacityMetrics));
        expect(preparedData.PDisk).toEqual(expect.objectContaining(pDiskWithCapacityMetrics));
    });

    test('Should omit absent nested Whiteboard capacity metrics', () => {
        const preparedData = prepareGroupsVDisk({Whiteboard: {}, PDisk: {Whiteboard: {}}});

        expect(preparedData).not.toHaveProperty('VDiskSlotUsage');
        expect(preparedData.PDisk).not.toHaveProperty('PDiskUsage');
    });

    test('Should preserve the BSC size and prepare a separate Whiteboard size', () => {
        const preparedData = prepareGroupsVDisk({
            AllocatedSize: '1000000000',
            AvailableSize: '3000000000',
            Whiteboard: {
                AllocatedSize: '1000000000',
                AvailableSize: '21000000000',
            },
            PDisk: {
                Whiteboard: {
                    EnforcedDynamicSlotSize: '22000000000',
                },
            },
        });

        expect(preparedData).toEqual(
            expect.objectContaining({
                AllocatedSize: 1_000_000_000,
                SizeLimit: 4_000_000_000,
                WhiteboardSize: {
                    AllocatedSize: 1_000_000_000,
                    SizeLimit: 22_000_000_000,
                },
            }),
        );
    });

    test('Should keep the legacy size fallback for a donor without nested Whiteboard data', () => {
        const preparedData = prepareGroupsVDisk({
            Donors: [
                {
                    AllocatedSize: '1000000000',
                    AvailableSize: '3000000000',
                },
            ],
        });

        expect(preparedData.Donors?.[0]).toEqual(
            expect.objectContaining({
                AllocatedSize: 1_000_000_000,
                SizeLimit: 4_000_000_000,
                DonorMode: true,
            }),
        );
        expect(preparedData.Donors?.[0]).not.toHaveProperty('WhiteboardSize');
    });

    test('Should correctly parse data', () => {
        const vDiksDataWithoutPDisk = {
            VDiskId: '2181038134-22-0-0-0',
            NodeId: 224,
            AllocatedSize: '30943477760',
            AvailableSize: '234461593600',
            Status: 'READY',
            DiskSpace: 'Green',
            Whiteboard: {
                VDiskId: {
                    GroupID: 2181038134,
                    GroupGeneration: 22,
                    Ring: 0,
                    Domain: 0,
                    VDisk: 0,
                },
                ChangeTime: '1730273487988',
                PDiskId: 1001,
                VDiskSlotId: 1019,
                Guid: '10619691988133943213',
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
                UnsyncedVDisks: '3',
                AllocatedSize: '30943477760',
                AvailableSize: '234461593600',
                HasUnreadableBlobs: false,
                IncarnationGuid: '14709186654400312808',
                InstanceGuid: '18225898175839904663',
                FrontQueues: 'Green',
                StoragePoolName: '/storage/pool/name',
                ReadThroughput: '0',
                WriteThroughput: '0',
            },
        } as const as TStorageVDisk;

        const expectedResult = {
            HasWhiteboardData: true,
            VDiskId: {
                GroupID: 2181038134,
                GroupGeneration: 22,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            StringifiedId: '2181038134-22-0-0-0',
            NodeId: 224,
            PDiskId: 1001,
            VDiskSlotId: 1019,

            StoragePoolName: '/storage/pool/name',

            Kind: '0',
            ChangeTime: '1730273487988',
            Guid: '10619691988133943213',
            IncarnationGuid: '14709186654400312808',
            InstanceGuid: '18225898175839904663',

            Severity: 1,
            VDiskState: 'OK',
            DiskSpace: 'Green',
            FrontQueues: 'Green',
            Status: 'READY',
            SatisfactionRank: {
                FreshRank: {
                    Flag: 'Green',
                },
                LevelRank: {
                    Flag: 'Green',
                },
            },
            Replicated: true,

            UnsyncedVDisks: '3',
            HasUnreadableBlobs: false,

            ReadThroughput: '0',
            WriteThroughput: '0',

            AllocatedSize: 30943477760,
            AvailableSize: 234461593600,
            SizeLimit: 265405071360,
            FreeSize: 234461593600,
            AllocatedPercent: 11,
            DisplaySize: {
                AllocatedSize: 30943477760,
                SizeLimit: 265405071360,
            },
            WhiteboardSize: {
                AllocatedSize: 30943477760,
                SizeLimit: 265405071360,
            },

            Donors: undefined,

            PDisk: {
                HasWhiteboardData: false,
                AllocatedPercent: NaN,
                AllocatedSize: NaN,
                AvailableSize: NaN,
                NodeId: 224,
                PDiskId: undefined,
                Severity: 0,
                SlotSize: undefined,
                StringifiedId: undefined,
                TotalSize: NaN,
                Type: undefined,
            },
        };

        const preparedData = prepareGroupsVDisk(vDiksDataWithoutPDisk);

        expect(preparedData).toEqual(expectedResult);
    });
    test('Should use BSC data when no Whiteboard data', () => {
        const vDiksDataWithoutPDisk = {
            VDiskId: '2181038134-22-0-0-0',
            NodeId: 224,
            AllocatedSize: '30943477760',
            AvailableSize: '234461593600',
            Status: 'READY',
            DiskSpace: 'Green',
        } as const as TStorageVDisk;

        const expectedResult = {
            HasWhiteboardData: false,
            StringifiedId: '2181038134-22-0-0-0',
            NodeId: 224,

            Severity: 0,
            DiskSpace: 'Green',
            Status: 'READY',

            AllocatedSize: 30943477760,
            AvailableSize: 234461593600,
            SizeLimit: 265405071360,
            FreeSize: 234461593600,
            AllocatedPercent: 11,
            DisplaySize: {
                AllocatedSize: 30943477760,
                SizeLimit: 265405071360,
            },

            Donors: undefined,
            PDiskId: undefined,
            VDiskId: undefined,

            PDisk: {
                HasWhiteboardData: false,
                AllocatedPercent: NaN,
                AllocatedSize: NaN,
                AvailableSize: NaN,
                NodeId: 224,
                PDiskId: undefined,
                Severity: 0,
                SlotSize: undefined,
                StringifiedId: undefined,
                TotalSize: NaN,
                Type: undefined,
            },
        };

        const preparedData = prepareGroupsVDisk(vDiksDataWithoutPDisk);

        expect(preparedData).toEqual(expectedResult);
    });
    test('Should use Whiteboard data when no BSC data', () => {
        const vDiksDataWithoutPDisk = {
            Whiteboard: {
                VDiskId: {
                    GroupID: 2181038134,
                    GroupGeneration: 22,
                    Ring: 0,
                    Domain: 0,
                    VDisk: 0,
                },
                ChangeTime: '1730273487988',
                PDiskId: 1001,
                VDiskSlotId: 1019,
                Guid: '10619691988133943213',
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
                UnsyncedVDisks: '3',
                AllocatedSize: '30943477760',
                AvailableSize: '234461593600',
                HasUnreadableBlobs: false,
                IncarnationGuid: '14709186654400312808',
                InstanceGuid: '18225898175839904663',
                FrontQueues: 'Green',
                StoragePoolName: '/storage/pool/name',
                ReadThroughput: '0',
                WriteThroughput: '0',
            },
        } as const as TStorageVDisk;

        const expectedResult = {
            HasWhiteboardData: true,
            VDiskId: {
                GroupID: 2181038134,
                GroupGeneration: 22,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            StringifiedId: '2181038134-22-0-0-0',
            PDiskId: 1001,
            VDiskSlotId: 1019,

            StoragePoolName: '/storage/pool/name',

            Kind: '0',
            ChangeTime: '1730273487988',
            Guid: '10619691988133943213',
            IncarnationGuid: '14709186654400312808',
            InstanceGuid: '18225898175839904663',

            Severity: 1,
            VDiskState: 'OK',
            DiskSpace: 'Green',
            FrontQueues: 'Green',
            SatisfactionRank: {
                FreshRank: {
                    Flag: 'Green',
                },
                LevelRank: {
                    Flag: 'Green',
                },
            },
            Replicated: true,

            UnsyncedVDisks: '3',
            HasUnreadableBlobs: false,

            ReadThroughput: '0',
            WriteThroughput: '0',

            AllocatedSize: 30943477760,
            AvailableSize: 234461593600,
            SizeLimit: 265405071360,
            FreeSize: 234461593600,
            AllocatedPercent: 11,
            DisplaySize: {
                AllocatedSize: 30943477760,
                SizeLimit: 265405071360,
            },
            WhiteboardSize: {
                AllocatedSize: 30943477760,
                SizeLimit: 265405071360,
            },

            Donors: undefined,

            PDisk: {
                HasWhiteboardData: false,
                AllocatedPercent: NaN,
                AllocatedSize: NaN,
                AvailableSize: NaN,
                NodeId: undefined,
                PDiskId: undefined,
                Severity: 0,
                SlotSize: undefined,
                StringifiedId: undefined,
                TotalSize: NaN,
                Type: undefined,
            },
        };

        const preparedData = prepareGroupsVDisk(vDiksDataWithoutPDisk);

        expect(preparedData).toEqual(expectedResult);
    });

    test('Should derive FreeSize from PDisk slot size fallback when AvailableSize is 0', () => {
        const vDiskData = {
            VDiskId: '2181038134-22-0-0-0',
            NodeId: 224,
            AllocatedSize: '300',
            AvailableSize: '0',
            PDisk: {
                SlotSize: '500',
            },
        } as const as TStorageVDisk;

        const preparedData = prepareGroupsVDisk(vDiskData);

        expect(preparedData.SizeLimit).toBe(500);
        expect(preparedData.FreeSize).toBe(200);
        expect(preparedData.AllocatedPercent).toBe(60);
    });

    test('Should scale slot size limit by the number of slots VDisk occupies', () => {
        const preparedData = prepareGroupsVDisk({
            AllocatedSize: '30',
            AvailableSize: '0',
            Whiteboard: {AllocatedSize: '30', AvailableSize: '0', GroupSizeInUnits: 2},
            PDisk: {
                SlotSize: '15',
                Whiteboard: {EnforcedDynamicSlotSize: '15', SlotSizeInUnits: 1},
            },
        });

        expect(preparedData).toMatchObject({
            SizeLimit: 30,
            AllocatedPercent: 100,
            WhiteboardSize: {AllocatedSize: 30, SizeLimit: 30},
        });
    });

    test('keeps the base slot size when BSC reports group units without PDisk slot units', () => {
        const disk = prepareGroupsVDisk(
            {AllocatedSize: '100', AvailableSize: '0', PDisk: {SlotSize: '100'}},
            2,
        );
        expect(disk).toMatchObject({SizeLimit: 100, AllocatedPercent: 100, FreeSize: 0});
    });

    test('Should use group size in units when VDisk has no Whiteboard data', () => {
        const preparedData = prepareGroupsVDisk(
            {
                AllocatedSize: '30',
                AvailableSize: '0',
                PDisk: {SlotSize: '15', Whiteboard: {SlotSizeInUnits: 1}},
            },
            2,
        );

        expect(preparedData).toMatchObject({SizeLimit: 30, AllocatedPercent: 100});
    });
});

describe('prepareGroupsPDisk', () => {
    test.each([
        {SlotCount: '16', expected: 16},
        {SlotCount: '0', expected: 0},
        {SlotCount: undefined, expected: undefined},
        {SlotCount: '', expected: undefined},
        {SlotCount: 'invalid', expected: undefined},
        {SlotCount: '-1', expected: undefined},
    ])('uses the valid SlotCount fallback: $SlotCount', ({SlotCount, expected}) => {
        const preparedData = prepareGroupsPDisk({
            SlotCount,
            Whiteboard: {NumActiveSlots: 14},
        });

        expect(preparedData.NumActiveSlots).toBe(14);
        expect(preparedData.ExpectedSlotCount).toBe(expected);
    });

    test.each([0, 24])('preserves Whiteboard ExpectedSlotCount=%p', (ExpectedSlotCount) => {
        const preparedData = prepareGroupsPDisk({
            SlotCount: '16',
            Whiteboard: {ExpectedSlotCount},
        });

        expect(preparedData.ExpectedSlotCount).toBe(ExpectedSlotCount);
    });

    test('Should preserve the BSC size and prepare a separate Whiteboard size', () => {
        const preparedData = prepareGroupsPDisk({
            AvailableSize: '3000000000',
            TotalSize: '4000000000',
            Whiteboard: {
                AvailableSize: '21000000000',
                TotalSize: '22000000000',
            },
        });

        expect(preparedData).toEqual(
            expect.objectContaining({
                AllocatedSize: 1_000_000_000,
                AllocatedPercent: 25,
                TotalSize: 4_000_000_000,
                WhiteboardSize: {
                    AllocatedSize: 1_000_000_000,
                    AllocatedPercent: 4,
                    TotalSize: 22_000_000_000,
                },
            }),
        );
    });

    test.each([
        ['absent', undefined],
        ['null', null],
    ] as const)(
        'Should preserve %s Whiteboard available size as undefined',
        (_caseName, AvailableSize) => {
            const preparedData = prepareGroupsPDisk({
                AvailableSize: '3000000000',
                TotalSize: '4000000000',
                Whiteboard: {
                    AvailableSize,
                    TotalSize: '22000000000',
                },
            } as unknown as TStoragePDisk);

            expect(preparedData.WhiteboardSize).toEqual({
                AllocatedSize: undefined,
                AllocatedPercent: NaN,
                TotalSize: 22_000_000_000,
            });
        },
    );

    test('Should correctly parse data', () => {
        const pDiskData = {
            PDiskId: '224-1001',
            NodeId: 224,
            Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
            Type: 'ssd',
            Guid: '10619691988133943213',
            Category: '1',
            TotalSize: '6400161873920',
            AvailableSize: '5613855703040',
            Status: 'ACTIVE',
            DiskSpace: 'Green',
            DecommitStatus: 'DECOMMIT_NONE',
            SlotSize: '265405071360',
            Whiteboard: {
                PDiskId: 1001,
                ChangeTime: '1730273451793',
                Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
                Guid: '10619691988133943213',
                Category: '1',
                AvailableSize: '5613855703040',
                TotalSize: '6400161873920',
                State: 'Normal',
                Device: 'Green',
                Realtime: 'Green',
                SerialNumber: 'PHLN227201336P4CGN',
                SystemSize: '817889280',
                LogUsedSize: '3271557120',
                LogTotalSize: '27262976000',
                ExpectedSlotCount: 24,
                EnforcedDynamicSlotSize: '265405071360',
                NumActiveSlots: 18,
            },
        } as const as TStoragePDisk & {
            NodeId?: number;
        };

        const expectedResult = {
            HasWhiteboardData: true,
            NodeId: 224,
            PDiskId: 1001,
            StringifiedId: '224-1001',

            ChangeTime: '1730273451793',
            Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
            Guid: '10619691988133943213',
            SerialNumber: 'PHLN227201336P4CGN',

            Category: '1',
            Type: 'SSD',

            State: 'Normal',
            Device: 'Green',
            Realtime: 'Green',
            DriveStatus: 'ACTIVE',
            DiskSpace: 'Green',
            DecommitStatus: 'DECOMMIT_NONE',

            AvailableSize: 5613855703040,
            TotalSize: 6400161873920,
            AllocatedPercent: 12,
            AllocatedSize: 786306170880,
            WhiteboardSize: {
                AllocatedSize: 786306170880,
                AllocatedPercent: 12,
                TotalSize: 6400161873920,
            },
            Severity: 1,

            SystemSize: '817889280',
            LogUsedSize: '3271557120',
            LogTotalSize: '27262976000',

            NumActiveSlots: 18,
            ExpectedSlotCount: 24,
            SlotSize: '265405071360',
            EnforcedDynamicSlotSize: '265405071360',
        };

        const preparedData = prepareGroupsPDisk(pDiskData);

        expect(preparedData).toEqual(expectedResult);
    });
    test('Should use BSC data when no Whiteboard data', () => {
        const pDiskData = {
            PDiskId: '224-1001',
            NodeId: 224,
            Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
            Type: 'ssd',
            Guid: '10619691988133943213',
            Category: '1',
            TotalSize: '6400161873920',
            AvailableSize: '5613855703040',
            Status: 'ACTIVE',
            DiskSpace: 'Green',
            DecommitStatus: 'DECOMMIT_NONE',
            SlotSize: '265405071360',
        } as const as TStoragePDisk & {
            NodeId?: number;
        };

        const expectedResult = {
            HasWhiteboardData: false,
            NodeId: 224,
            PDiskId: 1001,
            StringifiedId: '224-1001',

            Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
            Guid: '10619691988133943213',

            Category: '1',
            Type: 'SSD',

            Severity: 0,

            DriveStatus: 'ACTIVE',
            DiskSpace: 'Green',
            DecommitStatus: 'DECOMMIT_NONE',

            TotalSize: 6400161873920,
            AvailableSize: 5613855703040,
            AllocatedPercent: 12,
            AllocatedSize: 786306170880,

            SlotSize: '265405071360',
        };

        const preparedData = prepareGroupsPDisk(pDiskData);

        expect(preparedData).toEqual(expectedResult);
    });
    test('Should use Whiteboard data when no BSC data', () => {
        const pDiskData = {
            NodeId: 224,
            Whiteboard: {
                PDiskId: 1001,
                ChangeTime: '1730273451793',
                Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
                Guid: '10619691988133943213',
                Category: '1',
                AvailableSize: '5613855703040',
                TotalSize: '6400161873920',
                State: 'Normal',
                Device: 'Green',
                Realtime: 'Green',
                SerialNumber: 'PHLN227201336P4CGN',
                SystemSize: '817889280',
                LogUsedSize: '3271557120',
                LogTotalSize: '27262976000',
                ExpectedSlotCount: 24,
                EnforcedDynamicSlotSize: '265405071360',
                NumActiveSlots: 18,
            },
        } as const as TStoragePDisk & {
            NodeId?: number;
        };

        const expectedResult = {
            HasWhiteboardData: true,
            NodeId: 224,
            PDiskId: 1001,
            StringifiedId: '224-1001',

            ChangeTime: '1730273451793',
            Path: '/dev/disk/by-partlabel/kikimr_nvme_04',
            Guid: '10619691988133943213',
            SerialNumber: 'PHLN227201336P4CGN',

            Category: '1',
            Type: 'SSD',

            State: 'Normal',
            Device: 'Green',
            Realtime: 'Green',

            AvailableSize: 5613855703040,
            TotalSize: 6400161873920,
            AllocatedPercent: 12,
            AllocatedSize: 786306170880,
            WhiteboardSize: {
                AllocatedSize: 786306170880,
                AllocatedPercent: 12,
                TotalSize: 6400161873920,
            },
            Severity: 1,

            SystemSize: '817889280',
            LogUsedSize: '3271557120',
            LogTotalSize: '27262976000',

            NumActiveSlots: 18,
            ExpectedSlotCount: 24,
            SlotSize: '265405071360',
            EnforcedDynamicSlotSize: '265405071360',
        };

        const preparedData = prepareGroupsPDisk(pDiskData);

        expect(preparedData).toEqual(expectedResult);
    });
});

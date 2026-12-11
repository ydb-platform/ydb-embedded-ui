import {ECapacityAlert} from '../../../types/api/enums';
import type {TPDiskStateInfo} from '../../../types/api/pdisk';
import type {TVDiskStateInfo, TVSlotId} from '../../../types/api/vdisk';
import {
    getVDiskOwnerWeight,
    getVDiskQuotaFields,
    getVDiskSlotQuota,
    preparePDiskSizeFields,
    prepareVDiskSizeFields,
    prepareWhiteboardPDiskData,
    prepareWhiteboardVDiskData,
} from '../prepareDisks';

const vDiskWithCapacityMetrics = {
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

describe('prepareWhiteboardVDiskData', () => {
    test('Should preserve capacity metrics and omit absent metrics', () => {
        expect(prepareWhiteboardVDiskData(vDiskWithCapacityMetrics)).toEqual(
            expect.objectContaining(vDiskWithCapacityMetrics),
        );

        expect(prepareWhiteboardVDiskData({})).not.toHaveProperty('VDiskSlotUsage');
    });

    test('Should correctly parse data', () => {
        const data = {
            VDiskId: {
                GroupID: 0,
                GroupGeneration: 1,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            ChangeTime: '1730384311105',
            PDiskId: 1,
            VDiskSlotId: 0,
            Guid: '3910585916831022250',
            Kind: '0',
            NodeId: 1,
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
            AllocatedSize: '8996782080',
            AvailableSize: '188523479040',
            HasUnreadableBlobs: false,
            IncarnationGuid: '719472956608975753',
            InstanceGuid: '11219959563151194061',
            FrontQueues: 'Green',
            StoragePoolName: 'static',
            ReadThroughput: '0',
            WriteThroughput: '447',
        } as const as TVDiskStateInfo;

        const expectedResult = {
            HasWhiteboardData: true,
            StringifiedId: '0-1-0-0-0',
            VDiskId: {
                GroupID: 0,
                GroupGeneration: 1,
                Ring: 0,
                Domain: 0,
                VDisk: 0,
            },
            NodeId: 1,
            PDiskId: 1,
            VDiskSlotId: 0,
            StoragePoolName: 'static',

            ChangeTime: '1730384311105',

            Guid: '3910585916831022250',
            Kind: '0',
            IncarnationGuid: '719472956608975753',
            InstanceGuid: '11219959563151194061',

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
            ReplicationProgress: 1,
            ReplicationSecondsRemaining: 0,
            HasUnreadableBlobs: false,

            ReadThroughput: '0',
            WriteThroughput: '447',

            AvailableSize: 188523479040,
            AllocatedSize: 8996782080,
            SizeLimit: 197520261120,
            FreeSize: 188523479040,
            AllocatedPercent: 4,
            DisplaySize: {
                AllocatedSize: 8996782080,
                SizeLimit: 197520261120,
            },
            WhiteboardSize: {
                AllocatedSize: 8996782080,
                SizeLimit: 197520261120,
            },
        };

        const preparedData = prepareWhiteboardVDiskData(data);

        expect(preparedData).toEqual(expectedResult);
    });

    test('Should preserve missing Whiteboard size values instead of converting null to zero', () => {
        const data = {
            VDiskId: {},
            AllocatedSize: null,
            AvailableSize: null,
            PDisk: {
                EnforcedDynamicSlotSize: null,
            },
        } as unknown as TVDiskStateInfo;

        expect(prepareWhiteboardVDiskData(data).WhiteboardSize).toEqual({
            AllocatedSize: undefined,
            SizeLimit: undefined,
        });
    });

    test('Should parse unavailable donors', () => {
        const data = {
            NodeId: 1,
            PDiskId: 2,
            VSlotId: 3,
        } as const as TVSlotId;

        const expectedResult = {
            HasWhiteboardData: false,
            NodeId: 1,
            PDiskId: 2,
            VDiskSlotId: 3,
            StringifiedId: '1-2-3',
        };

        const preparedData = prepareWhiteboardVDiskData(data);

        expect(preparedData).toEqual(expectedResult);
    });
});

describe('prepareWhiteboardPDiskData', () => {
    test('Should preserve capacity metrics and omit absent metrics', () => {
        expect(prepareWhiteboardPDiskData(pDiskWithCapacityMetrics)).toEqual(
            expect.objectContaining(pDiskWithCapacityMetrics),
        );

        expect(prepareWhiteboardPDiskData({})).not.toHaveProperty('PDiskUsage');
    });

    test('Should correctly parse data', () => {
        const data = {
            PDiskId: 1,
            ChangeTime: '1730383540716',
            Path: '/dev/disk/by-partlabel/kikimr_nvme_01',
            Guid: '3910585916831022250',
            Category: '1',
            AvailableSize: '3107979264000',
            TotalSize: '3199556648960',
            State: 'Normal',
            NodeId: 1,
            Device: 'Green',
            Realtime: 'Green',
            SerialNumber: '',
            SystemSize: '817889280',
            LogUsedSize: '1772093440',
            LogTotalSize: '36805017600',
            ExpectedSlotCount: 16,
            EnforcedDynamicSlotSize: '197520261120',
            NumActiveSlots: 10,
        } as const as TPDiskStateInfo;

        const expectedResult = {
            HasWhiteboardData: true,
            PDiskId: 1,
            NodeId: 1,
            StringifiedId: '1-1',

            Type: 'SSD',
            Category: '1',
            Path: '/dev/disk/by-partlabel/kikimr_nvme_01',
            Guid: '3910585916831022250',
            SerialNumber: '',

            ChangeTime: '1730383540716',

            Severity: 1,
            Device: 'Green',
            Realtime: 'Green',
            State: 'Normal',

            AvailableSize: 3107979264000,
            TotalSize: 3199556648960,
            AllocatedSize: 91577384960,
            AllocatedPercent: 2,
            WhiteboardSize: {
                AllocatedSize: 91577384960,
                TotalSize: 3199556648960,
            },

            ExpectedSlotCount: 16,
            NumActiveSlots: 10,
            SlotSize: '197520261120',

            SystemSize: '817889280',
            LogUsedSize: '1772093440',
            LogTotalSize: '36805017600',
        };

        const preparedData = prepareWhiteboardPDiskData(data);

        expect(preparedData).toEqual(expectedResult);
    });

    test('Should preserve missing Whiteboard size values instead of converting null to zero', () => {
        const data = {
            AvailableSize: null,
            TotalSize: null,
        } as unknown as TPDiskStateInfo;

        expect(prepareWhiteboardPDiskData(data).WhiteboardSize).toEqual({
            AllocatedSize: undefined,
            TotalSize: undefined,
        });
    });
});

describe('getVDiskOwnerWeight', () => {
    test.each([
        {group: undefined, slot: undefined, expected: 1},
        {group: 0, slot: 0, expected: 1},
        {group: 2, slot: 0, expected: 2},
        {group: 2, slot: 1, expected: 2},
        {group: 2, slot: 2, expected: 1},
        {group: 3, slot: 2, expected: 2},
        {group: 1, slot: 4, expected: 1},
    ])('returns $expected for $group / $slot units', ({group, slot, expected}) => {
        expect(getVDiskOwnerWeight(group, slot)).toBe(expected);
    });
});

describe('getVDiskSlotQuota', () => {
    test.each([
        {name: 'keeps slot size without units', params: {slotSize: '96'}, expected: '96'},
        {name: 'keeps unknown slot size', params: {groupSizeInUnits: 2}, expected: undefined},
        {
            name: 'multiplies slot size by VDisk weight',
            params: {slotSize: '15', groupSizeInUnits: 2, slotSizeInUnits: 1},
            expected: 30,
        },
        {
            name: 'multiplies slot size by group size when ExpectedSlotSize is set',
            params: {
                slotSize: '96',
                groupSizeInUnits: 2,
                slotSizeInUnits: 2,
                expectedSlotSize: '100',
                userChunkPoolSize: '300',
            },
            expected: 192,
        },
        {
            name: 'limits quota by UserChunkPoolSize when ExpectedSlotSize is set',
            params: {
                slotSize: '96',
                groupSizeInUnits: 2,
                slotSizeInUnits: 2,
                expectedSlotSize: '100',
                userChunkPoolSize: '150',
            },
            expected: 150,
        },
        {
            name: 'uses ExpectedSlotSize as slot size when EnforcedDynamicSlotSize is missing',
            params: {groupSizeInUnits: 2, expectedSlotSize: '100', userChunkPoolSize: '300'},
            expected: 200,
        },
        {
            name: 'uses ExpectedSlotSize as slot size when EnforcedDynamicSlotSize is zero',
            params: {
                slotSize: '0',
                groupSizeInUnits: 2,
                expectedSlotSize: '100',
                userChunkPoolSize: '300',
            },
            expected: 200,
        },
        {
            name: 'uses one unit for an explicitly zero group size',
            params: {groupSizeInUnits: 0, expectedSlotSize: '100', userChunkPoolSize: '300'},
            expected: 100,
        },
        {
            name: 'returns zero quota for an empty UserChunkPoolSize',
            params: {slotSize: '96', expectedSlotSize: '100', userChunkPoolSize: '0'},
            expected: 0,
        },
        {
            name: 'ignores UserChunkPoolSize without ExpectedSlotSize',
            params: {
                slotSize: '15',
                groupSizeInUnits: 2,
                slotSizeInUnits: 1,
                userChunkPoolSize: '20',
            },
            expected: 30,
        },
    ])('$name', ({params, expected}) => {
        expect(getVDiskSlotQuota(params)).toBe(expected);
    });
});

describe('prepareWhiteboardVDiskData with VDisk weight', () => {
    test('scales nested PDisk slot size by VDisk weight', () => {
        const data = prepareWhiteboardVDiskData({
            VDiskId: {},
            AllocatedSize: '30',
            AvailableSize: '0',
            GroupSizeInUnits: 2,
            PDisk: {EnforcedDynamicSlotSize: '15', SlotSizeInUnits: 1},
        });
        expect(data).toMatchObject({SizeLimit: 30, AllocatedPercent: 100});
    });
});

describe('prepareVDiskSizeFields', () => {
    test('Should prepare VDisk size fields with allocated + available as size limit', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '400',
                AllocatedSize: '100',
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 400,
            AllocatedSize: 100,
            SizeLimit: 500, // allocated (100) + available (400) = 500
            FreeSize: 400,
            AllocatedPercent: 20, // 100 / 500 * 100 = 20%
            DisplaySize: {AllocatedSize: 100, SizeLimit: 500},
        });
    });

    test('Should use SlotSize as size limit when AvailableSize is 0', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '0',
                AllocatedSize: '500',
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 500,
            SizeLimit: 500, // SlotSize is used when available is 0
            FreeSize: 0,
            AllocatedPercent: 100, // 500 / 500 * 100 = 100%
            DisplaySize: {AllocatedSize: 500, SizeLimit: 500},
        });
    });

    test('Should use SlotSize as size limit when AvailableSize is undefined', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: undefined,
                AllocatedSize: '300',
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 300,
            SizeLimit: 500, // SlotSize is used when available is undefined
            FreeSize: 200,
            AllocatedPercent: 60, // 300 / 500 * 100 = 60%
            DisplaySize: {AllocatedSize: 300, SizeLimit: 500},
        });
    });

    test('Should derive free size from slot size fallback when AvailableSize is 0', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '0',
                AllocatedSize: '300',
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 300,
            SizeLimit: 500,
            FreeSize: 200,
            AllocatedPercent: 60,
            DisplaySize: {AllocatedSize: 300, SizeLimit: 500},
        });
    });

    test('Should return unknown free size when SlotSize fallback is used with invalid AllocatedSize', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '0',
                AllocatedSize: undefined,
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: NaN,
            SizeLimit: 500,
            FreeSize: NaN,
            AllocatedPercent: NaN,
            DisplaySize: {AllocatedSize: undefined, SizeLimit: 500},
        });
    });

    test('Should preserve known free size when AllocatedSize is invalid outside SlotSize fallback', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '400',
                AllocatedSize: undefined,
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 400,
            AllocatedSize: NaN,
            SizeLimit: NaN,
            FreeSize: 400,
            AllocatedPercent: NaN,
            DisplaySize: {AllocatedSize: undefined, SizeLimit: undefined},
        });
    });

    test('Should use allocated when SlotSize is undefined and available is 0', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '0',
                AllocatedSize: '500',
                SlotSize: undefined,
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 500,
            SizeLimit: 500, // allocated (500)
            FreeSize: 0,
            AllocatedPercent: 100, // 500 / 500 * 100 = 100%
            DisplaySize: {AllocatedSize: 500, SizeLimit: 500},
        });
    });

    test('Should handle case when used size exceeds slot size', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: '0',
                AllocatedSize: '800',
                SlotSize: '500',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 800,
            SizeLimit: 500, // SlotSize is used as limit
            FreeSize: 0,
            AllocatedPercent: 160, // 800 / 500 * 100 = 160%
            DisplaySize: {AllocatedSize: 800, SizeLimit: 500},
        });
    });

    test('Should return NaN for undefined data', () => {
        expect(
            prepareVDiskSizeFields({
                AvailableSize: undefined,
                AllocatedSize: undefined,
                SlotSize: undefined,
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: NaN,
            SizeLimit: NaN,
            FreeSize: NaN,
            AllocatedPercent: NaN,
            DisplaySize: {AllocatedSize: undefined, SizeLimit: undefined},
        });
    });

    test.each([undefined, null, '', '   ', 'invalid', -1, NaN, Infinity])(
        'preserves the known slot limit when allocated size is %p',
        (allocatedSize) => {
            const data = prepareVDiskSizeFields({
                AllocatedSize: allocatedSize as string | number | undefined,
                AvailableSize: undefined,
                SlotSize: '500',
            });

            expect(data.DisplaySize).toEqual({AllocatedSize: undefined, SizeLimit: 500});
        },
    );

    test('keeps zero quota as a limit and leaves usage percent unknown', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '150',
            AvailableSize: '0',
            ...getVDiskQuotaFields({
                slotSize: '96',
                expectedSlotSize: '100',
                userChunkPoolSize: '0',
            }),
        });

        expect(data).toMatchObject({
            SizeLimit: 0,
            FreeSize: 0,
            AllocatedPercent: NaN,
            DisplaySize: {AllocatedSize: 150, SizeLimit: 0},
        });
    });

    test('uses hard quota as a limit and clamps available size by its remainder', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '25',
            AvailableSize: '900',
            ...getVDiskQuotaFields({
                slotSize: '96',
                groupSizeInUnits: 2,
                slotSizeInUnits: 2,
                expectedSlotSize: '100',
                userChunkPoolSize: '300',
            }),
        });

        expect(data).toMatchObject({
            SizeLimit: 192,
            AvailableSize: 167,
            FreeSize: 167,
            AllocatedPercent: 13,
            DisplaySize: {AllocatedSize: 25, SizeLimit: 192},
        });
    });

    test('preserves available size smaller than hard quota remainder', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '25',
            AvailableSize: '50',
            ...getVDiskQuotaFields({
                slotSize: '96',
                groupSizeInUnits: 2,
                expectedSlotSize: '100',
                userChunkPoolSize: '300',
            }),
        });

        expect(data).toMatchObject({SizeLimit: 192, AvailableSize: 50, FreeSize: 50});
    });

    test('keeps zero hard quota with positive available size', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '150',
            AvailableSize: '900',
            ...getVDiskQuotaFields({
                slotSize: '96',
                expectedSlotSize: '100',
                userChunkPoolSize: '0',
            }),
        });

        expect(data).toMatchObject({
            SizeLimit: 0,
            AvailableSize: 0,
            FreeSize: 0,
            AllocatedPercent: NaN,
            DisplaySize: {AllocatedSize: 150, SizeLimit: 0},
        });
    });

    test('does not treat nominal weight-based quota as a hard limit', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '25',
            AvailableSize: '900',
            ...getVDiskQuotaFields({slotSize: '96', groupSizeInUnits: 2, slotSizeInUnits: 1}),
        });

        expect(data).toMatchObject({SizeLimit: 925, AvailableSize: 900});
    });

    test('does not infer a display limit from missing available size and a zero slot size', () => {
        const data = prepareVDiskSizeFields({
            AllocatedSize: '100',
            AvailableSize: '',
            SlotSize: '0',
        });

        expect(data.DisplaySize).toEqual({AllocatedSize: 100, SizeLimit: undefined});
        expect(data.SizeLimit).toBe(100);
    });
});

describe('preparePDiskSizeFields', () => {
    test('Should prepare PDisk size fields', () => {
        expect(
            preparePDiskSizeFields({
                AvailableSize: '400',
                TotalSize: '500',
            }),
        ).toEqual({
            AvailableSize: 400,
            AllocatedSize: 100,
            TotalSize: 500,
            AllocatedPercent: 20,
        });
    });
    test('Returns NaN if on undefined data', () => {
        expect(
            preparePDiskSizeFields({
                AvailableSize: undefined,
                TotalSize: undefined,
            }),
        ).toEqual({
            AvailableSize: NaN,
            AllocatedSize: NaN,
            TotalSize: NaN,
            AllocatedPercent: NaN,
        });
    });
    test('Returns NaN for AllocatedPercent when TotalSize is 0', () => {
        expect(
            preparePDiskSizeFields({
                AvailableSize: '0',
                TotalSize: '0',
            }),
        ).toEqual({
            AvailableSize: 0,
            AllocatedSize: 0,
            TotalSize: 0,
            AllocatedPercent: NaN,
        });
    });
});

import {z} from 'zod';

import {cn} from '../../../utils/cn';
import {VDisksGroupBy} from '../../../utils/disks/groupBy';
import type {VDisksGroupByValue} from '../../../utils/disks/groupBy';

export {VDisksGroupBy};
export type {VDisksGroupByValue};

export const PDisksGroupBy = {
    State: 'State',
    Space: 'Space',
    Drive: 'Drive',
    Decommit: 'Decommit',
    Maintenance: 'Maintenance',
    Device: 'Device',
    DriveType: 'DriveType',
    Datacenter: 'DC',
    All: 'All',
} as const;

export type PDisksGroupByValue = (typeof PDisksGroupBy)[keyof typeof PDisksGroupBy];

export const DEFAULT_VDISKS_GROUP_BY = VDisksGroupBy.All;
export const DEFAULT_PDISKS_GROUP_BY = PDisksGroupBy.All;

export const NODES_VDISKS_GROUP_BY_VALUES = [
    VDisksGroupBy.All,
    VDisksGroupBy.State,
    VDisksGroupBy.Space,
    VDisksGroupBy.FrontQueues,
    VDisksGroupBy.Compaction,
] as const;
export type NodesVDisksGroupByValue = (typeof NODES_VDISKS_GROUP_BY_VALUES)[number];

export const NODES_PDISKS_GROUP_BY_VALUES = [
    PDisksGroupBy.All,
    PDisksGroupBy.State,
    PDisksGroupBy.Space,
    PDisksGroupBy.Drive,
    PDisksGroupBy.Decommit,
    PDisksGroupBy.Maintenance,
    PDisksGroupBy.Device,
] as const;
export type NodesPDisksGroupByValue = (typeof NODES_PDISKS_GROUP_BY_VALUES)[number];

export const vdisksGroupBySchema = z.nativeEnum(VDisksGroupBy).catch(DEFAULT_VDISKS_GROUP_BY);
export const pdisksGroupBySchema = z.nativeEnum(PDisksGroupBy).catch(DEFAULT_PDISKS_GROUP_BY);
export const nodesVdisksGroupBySchema = z
    .enum(NODES_VDISKS_GROUP_BY_VALUES)
    .catch(DEFAULT_VDISKS_GROUP_BY);
export const nodesPdisksGroupBySchema = z
    .enum(NODES_PDISKS_GROUP_BY_VALUES)
    .catch(DEFAULT_PDISKS_GROUP_BY);

export const b = cn('ydb-storage-expert-mode-panel');

import React from 'react';

import {DiskStateProgressBar} from '../../../components/DiskStateProgressBar/DiskStateProgressBar';
import {HoverPopup} from '../../../components/HoverPopup/HoverPopup';
import {InternalLink} from '../../../components/InternalLink';
import {PDiskLogSize} from '../../../components/PDiskInfo/PDiskLogSize';
import {VDiskPopup} from '../../../components/VDiskPopup/VDiskPopup';
import type {YDBDefinitionListItem} from '../../../components/YDBDefinitionList/YDBDefinitionList';
import {YDBDefinitionList} from '../../../components/YDBDefinitionList/YDBDefinitionList';
import {useVDiskPagePath} from '../../../routes';
import {useBlobStorageCapacityMetricsEnabled} from '../../../store/reducers/capabilities/hooks';
import type {
    EmptySlotData,
    LogSlotData,
    PDiskData,
    SlotItem,
    SlotItemType,
} from '../../../store/reducers/pdisk/types';
import type {NodeMetadata} from '../../../types/store/nodesList';
import {valueIsDefined} from '../../../utils';
import {formatBytes} from '../../../utils/bytesParsers';
import {cn} from '../../../utils/cn';
import {formatStorageValuesToGb} from '../../../utils/dataFormatters/dataFormatters';
import {DISK_COLOR_STATE_TO_NUMERIC_SEVERITY} from '../../../utils/disks/constants';
import {getDiskBarTone} from '../../../utils/disks/getDiskBarTone';
import {formatStorageMetricPair} from '../../../utils/storageMetrics';
import {pDiskPageKeyset} from '../i18n';

import type {SlotSizes} from './utils';
import {getSlotSizes, isEmptySlot, isLogSlot, isVDiskSlot} from './utils';

import './PDiskSpaceDistribution.scss';

const b = cn('ydb-pdisk-space-distribution');

const BASE_SLOT_HEIGHT = 40;
// Upper bound for how much a single slot can be scaled relative to the smallest one.
// Protects layout from degenerate cases where a VDisk reports an implausibly small Total
// (e.g. a mostly empty disk where Total falls back to AllocatedSize), which would otherwise
// blow up other slots' heights to thousands of pixels.
const MAX_SLOT_HEIGHT_MULTIPLIER = 10;

interface PDiskSpaceDistributionProps {
    data: PDiskData;
}

export function PDiskSpaceDistribution({data}: PDiskSpaceDistributionProps) {
    const getVDiskPagePath = useVDiskPagePath();
    const {SlotItems} = data;

    const {PDiskId, NodeId} = data;

    const capacityMetricsEnabled = useBlobStorageCapacityMetricsEnabled();

    const slotsSizes = React.useMemo(
        () => SlotItems?.map((item) => getSlotSizes(item, {capacityMetricsEnabled})) ?? [],
        [SlotItems, capacityMetricsEnabled],
    );

    // Find the minimum Total among non-log slots to use as the base unit for height scaling.
    // Slots with missing/zero Total are skipped so that they don't collapse the base unit to 1
    // and inflate every other slot's computed height to an unrenderable value.
    const minNonLogTotal = React.useMemo(() => {
        if (!SlotItems?.length) {
            return 1;
        }

        let minTotal = Infinity;

        for (const [index, item] of SlotItems.entries()) {
            if (item.SlotType === 'log') {
                continue;
            }
            const value = Number(slotsSizes[index]?.total);
            if (!value || value <= 0) {
                continue;
            }
            if (value < minTotal) {
                minTotal = value;
            }
        }

        return minTotal === Infinity ? 1 : minTotal;
    }, [SlotItems, slotsSizes]);

    const renderSlots = () => {
        return SlotItems?.map((item, index) => {
            return (
                <Slot
                    item={item}
                    sizes={slotsSizes[index] ?? {}}
                    minNonLogTotal={minNonLogTotal}
                    pDiskId={PDiskId}
                    nodeId={NodeId}
                    nodeData={{
                        Host: data.NodeHost,
                        DC: data.NodeDC,
                        DCKey: data.NodeDCKey,
                        Rack: data.NodeRack,
                    }}
                    getVDiskPagePath={getVDiskPagePath}
                    key={index}
                />
            );
        });
    };

    if (!SlotItems?.length) {
        return pDiskPageKeyset('no-slots-data');
    }

    return (
        <div className={b(null)}>
            <DiskStateProgressBar
                className={b('pdisk-bar')}
                tone={getDiskBarTone({severity: data.Severity})}
                allocation={data.AllocatedPercent}
                content={renderSlots()}
                faded={true}
            />
        </div>
    );
}

interface SlotProps<T extends SlotItemType> {
    item: SlotItem<T>;
    sizes: SlotSizes;
    minNonLogTotal: number;

    pDiskId?: string | number;
    nodeId?: string | number;
    nodeData?: NodeMetadata;
    getVDiskPagePath?: (
        params: {nodeId: string | number | undefined; vDiskId: string | undefined},
        query?: {activeTab?: string},
    ) => string | undefined;
}

function getSlotHeight<T extends SlotItemType>(
    item: SlotItem<T>,
    total: number | undefined,
    minNonLogTotal: number,
) {
    // Log slots get a fixed half-height.
    if (item.SlotType === 'log') {
        return BASE_SLOT_HEIGHT / 2;
    }
    // Slots with a missing/non-numeric/zero Total fall back to BASE_SLOT_HEIGHT so they
    // stay visible and never produce NaN in the inline style.
    // Same falsy-check pattern as in minNonLogTotal: catches NaN, 0, undefined, null.
    const totalValue = Number(total);
    if (!totalValue || totalValue < 0) {
        return BASE_SLOT_HEIGHT;
    }
    // Others scale proportionally to the smallest non-log slot, clamped from above so an
    // implausibly small Total can't blow up other slots' heights.
    const multiplier = Math.min(totalValue / minNonLogTotal, MAX_SLOT_HEIGHT_MULTIPLIER);
    return multiplier * BASE_SLOT_HEIGHT;
}

function Slot<T extends SlotItemType>({
    item,
    sizes,
    minNonLogTotal,
    nodeId,
    nodeData,
    getVDiskPagePath,
}: SlotProps<T>) {
    const renderContent = () => {
        if (isVDiskSlot(item)) {
            const vDiskPagePath = getVDiskPagePath?.({
                nodeId,
                vDiskId: item.SlotData.StringifiedId,
            });

            const isReplicatingColor = item.Severity === DISK_COLOR_STATE_TO_NUMERIC_SEVERITY.Blue;
            const isDonor = item.SlotData.DonorMode;

            return (
                <HoverPopup
                    renderPopupContent={({onClose}) => (
                        <VDiskPopup
                            data={item.SlotData}
                            nodeData={nodeData}
                            onClose={onClose}
                            view="space-distribution"
                        />
                    )}
                    contentClassName={b('vdisk-popup')}
                    placement={['right', 'top']}
                >
                    <InternalLink to={vDiskPagePath}>
                        <DiskStateProgressBar
                            className={b('slot')}
                            tone={getDiskBarTone({
                                severity: item.Severity,
                                isDonor,
                            })}
                            allocation={sizes.usagePercent}
                            striped={isReplicatingColor || isDonor}
                            content={
                                <SlotContent
                                    id={item.Id}
                                    title={item.Title}
                                    used={sizes.used}
                                    total={sizes.limit}
                                    // Unknown values are shown the same way as in VDisk popup
                                    size={
                                        sizes.used === undefined || !sizes.limit
                                            ? formatStorageMetricPair(sizes.used, sizes.limit, 0)
                                            : undefined
                                    }
                                />
                            }
                        />
                    </InternalLink>
                </HoverPopup>
            );
        }
        if (isLogSlot(item)) {
            return (
                <HoverPopup
                    renderPopupContent={() => <LogInfo data={item.SlotData} />}
                    contentClassName={b('vdisk-popup')}
                    placement={['right', 'top']}
                >
                    <DiskStateProgressBar
                        className={b('slot')}
                        tone={getDiskBarTone({severity: item.Severity})}
                        allocation={item.UsagePercent}
                        content={
                            <SlotContent
                                title={pDiskPageKeyset('log')}
                                used={item.Used}
                                total={item.Total}
                            />
                        }
                    />
                </HoverPopup>
            );
        }

        if (isEmptySlot(item)) {
            return (
                <HoverPopup
                    renderPopupContent={() => <EmptySlotInfo data={item.SlotData} />}
                    contentClassName={b('vdisk-popup')}
                    placement={['right', 'top']}
                >
                    <DiskStateProgressBar
                        className={b('slot')}
                        tone={getDiskBarTone({severity: item.Severity})}
                        empty
                        content={
                            <SlotContent
                                title={pDiskPageKeyset('empty-slot')}
                                // Empty slots have only total size
                                used={item.Total}
                            />
                        }
                    />
                </HoverPopup>
            );
        }

        return null;
    };

    const slotHeight = getSlotHeight(item, sizes.total, minNonLogTotal);

    return (
        <div className={b('slot-wrapper')} style={{height: slotHeight}}>
            {renderContent()}
        </div>
    );
}

interface SlotContentProps {
    id?: string | number;
    title?: string;
    used?: number;
    total?: number;
    /** Preformatted size, overrides used and total */
    size?: string;
}

function SlotContent({id, title, used, total, size}: SlotContentProps) {
    const renderSize = () => {
        if (size !== undefined) {
            return size;
        }

        const [formattedUsed, formattedTotal] = formatStorageValuesToGb(used, total);

        if (!total) {
            return formattedUsed;
        }

        return `${formattedUsed} / ${formattedTotal}`;
    };

    return (
        <div className={b('slot-content')}>
            <span>
                {valueIsDefined(id) ? <span className={b('slot-id')}>{id}</span> : null}
                {title}
            </span>
            <span className={b('slot-size')}>{renderSize()}</span>
        </div>
    );
}

interface LogInfoProps {
    data: LogSlotData;
}

function LogInfo({data}: LogInfoProps) {
    const {LogTotalSize, LogUsedSize, SystemSize} = data;

    const items: YDBDefinitionListItem[] = [
        {
            name: pDiskPageKeyset('label.log-size'),
            content: <PDiskLogSize used={LogUsedSize} total={LogTotalSize} />,
        },
    ];

    if (valueIsDefined(SystemSize)) {
        items.push({
            name: pDiskPageKeyset('label.system-size'),
            content: formatBytes({value: SystemSize, fixedDecimalPlaces: 2}),
        });
    }

    return <YDBDefinitionList title={pDiskPageKeyset('log')} items={items} />;
}

interface EmptySlotInfoProps {
    data: EmptySlotData;
}

function EmptySlotInfo({data}: EmptySlotInfoProps) {
    const {Size} = data;

    const items: YDBDefinitionListItem[] = [
        {
            name: pDiskPageKeyset('label.slot-size'),
            content: formatBytes({value: Size}),
        },
    ];

    return <YDBDefinitionList title={pDiskPageKeyset('empty-slot')} items={items} />;
}

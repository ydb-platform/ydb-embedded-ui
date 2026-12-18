import {isNil} from 'lodash';

import type {NodeMetadata} from '../../types/store/nodesList';

import {useNodesMap} from './useNodesMap';

export function useNodeMetadata(
    nodeId: number | undefined,
    parentNodeData?: NodeMetadata,
    {includeLocationFromNodesList = true}: {includeLocationFromNodesList?: boolean} = {},
): NodeMetadata {
    const nodesMap = useNodesMap();
    const storedNodeData = isNil(nodeId) ? undefined : nodesMap?.get(nodeId);
    const storedLocation = (includeLocationFromNodesList ? storedNodeData : undefined) ?? {};
    const parent = parentNodeData ?? {};
    return {
        Host: parent.Host || storedLocation.Host,
        DC: parent.DC || storedLocation.DC,
        DCKey: parent.DCKey || storedLocation.DCKey,
        Rack: parent.Rack || storedLocation.Rack,
        PileName: parent.PileName || storedNodeData?.PileName,
    };
}

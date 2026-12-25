import type {DatabaseRow} from './types';

export function getDatabaseRowKey({Cluster, ControlPlane, Id, Name}: DatabaseRow) {
    // The Control Plane ID stays the same when the database appears in Viewer.
    if (ControlPlane?.id) {
        return JSON.stringify(['control-plane', Cluster, ControlPlane.id]);
    }
    return JSON.stringify(Id ? ['viewer', Cluster, Id] : ['path', Cluster, Name]);
}

import type {DatabaseRow} from './types';

type Identity = Pick<DatabaseRow, 'Cluster' | 'Name' | 'Id' | 'ControlPlane' | 'KnownIds'>;

export interface HealthcheckSelection {
    cluster?: string;
    path?: string;
    // Once confirmed, the CP ID remains authoritative throughout a Viewer-only outage.
    owner?: {source: 'control-plane' | 'viewer'; id: string};
    viewerIds: ReadonlySet<string>;
    conflicts: ReadonlySet<string>;
}

function getOwner(row: Identity, previous?: HealthcheckSelection): HealthcheckSelection['owner'] {
    if (previous?.owner?.source === 'control-plane') {
        return previous.owner;
    }
    if (row.ControlPlane?.id) {
        return {source: 'control-plane', id: row.ControlPlane.id};
    }
    return row.Id ? {source: 'viewer', id: row.Id} : undefined;
}

function viewerIdsFor(row: Identity, previous?: HealthcheckSelection) {
    const cp = row.ControlPlane?.id;
    if (!cp && row.Id) {
        return new Set([row.Id]);
    }

    // Meta puts the CP ID in Id and the current Viewer binding in KnownIds.
    // An explicit binding replaces the previous one, even for the same CP ID.
    const ids = new Set(row.KnownIds?.filter(Boolean));
    if (row.Id && row.Id !== cp) {
        ids.add(row.Id);
    }
    if (cp && !ids.size && previous) {
        return previous.viewerIds;
    }
    return ids;
}

function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>) {
    return a.size === b.size && Array.from(a).every((id) => b.has(id));
}

export function getHealthcheckSelection(
    row: Identity,
    rows: readonly Identity[] = [],
    previous?: HealthcheckSelection,
): HealthcheckSelection {
    const owner = getOwner(row, previous);
    const viewerIds = viewerIdsFor(row, previous);
    const conflicts = new Set(previous?.conflicts);
    // A partial response can hide another owner. A contested ID cannot be used
    // to change the source of the report for the rest of this selection.
    const check = (id?: string) => {
        if (id && viewerIds.has(id)) {
            conflicts.add(id);
        }
    };
    for (const other of rows) {
        if (other !== row && other.Cluster === row.Cluster) {
            check(other.Id);
            check(other.ControlPlane?.id);
            other.KnownIds?.forEach(check);
        }
    }
    if (
        previous &&
        previous.path === row.Name &&
        previous.owner?.source === owner?.source &&
        previous.owner?.id === owner?.id &&
        previous.conflicts.size === conflicts.size &&
        sameIds(previous.viewerIds, viewerIds)
    ) {
        return previous;
    }
    return {cluster: row.Cluster, path: row.Name, owner, viewerIds, conflicts};
}

export function findHealthcheckRow<T extends Identity>(
    rows: readonly T[],
    selection: HealthcheckSelection,
): T | undefined {
    const {cluster, path, owner, viewerIds, conflicts} = selection;
    const matchesId = (id?: string) => Boolean(id && viewerIds.has(id) && !conflicts.has(id));
    function exact(row: T) {
        if (owner?.source === 'control-plane') {
            return row.ControlPlane?.id === owner.id;
        }
        if (owner?.source === 'viewer') {
            return !row.ControlPlane?.id && row.Id === owner.id;
        }
        // Without a primary ID the path must be unique, even among rows with IDs.
        return Boolean(path && row.Name === path);
    }

    function matchesBinding(row: T) {
        if (owner?.source === 'control-plane') {
            return !row.ControlPlane?.id && matchesId(row.Id);
        }
        if (owner?.source === 'viewer') {
            return row.ControlPlane?.id && (matchesId(row.Id) || row.KnownIds?.some(matchesId));
        }
        return false;
    }

    let primary: T | undefined;
    let fallback: T | undefined;
    let ambiguous = false;
    for (const row of rows) {
        if (row.Cluster !== cluster) {
            continue;
        }
        if (exact(row)) {
            if (primary) {
                return undefined;
            }
            primary = row;
        } else if (!primary && matchesBinding(row)) {
            ambiguous = Boolean(fallback);
            fallback = row;
        }
    }
    // Only the authoritative ID can survive a rename. Crossing between CP and
    // Viewer requires a unique binding AND the same path in the same cluster.
    if (primary) {
        return canFollowPrimary(rows, primary, selection) ? primary : undefined;
    }
    if (!fallback || !path || ambiguous || fallback.Name !== path) {
        return undefined;
    }
    // Verify both ends of a new binding before requesting a report from this response.
    const viewerId = owner?.source === 'viewer' ? owner.id : fallback.Id;
    if (viewerId && hasOtherOwner(rows, fallback, viewerId)) {
        return undefined;
    }
    return fallback;
}

function canFollowPrimary(
    rows: readonly Identity[],
    row: Identity,
    selection: HealthcheckSelection,
) {
    const {owner, path, conflicts} = selection;
    if (!owner) {
        if (row.Id || row.ControlPlane?.id) {
            return false;
        }
        // A shared alias cannot prove a change of identity, but it doesn't invalidate
        // an unchanged record at its unique path.
        const aliases = viewerIdsFor(row);
        return (
            sameIds(aliases, selection.viewerIds) ||
            Array.from(aliases).some((id) => selection.viewerIds.has(id) && !conflicts.has(id))
        );
    }
    if (owner.source !== 'viewer' || row.Name === path) {
        return true;
    }
    // A Viewer ID claimed by another database cannot prove a rename.
    return !conflicts.has(owner.id) && !hasOtherOwner(rows, row, owner.id);
}

function hasOtherOwner(rows: readonly Identity[], candidate: Identity, viewerId: string) {
    const cpId = candidate.ControlPlane?.id;
    return rows.some(
        (row) =>
            row !== candidate &&
            row.Cluster === candidate.Cluster &&
            (row.Id === viewerId ||
                row.ControlPlane?.id === viewerId ||
                row.KnownIds?.includes(viewerId) ||
                (cpId && row.ControlPlane?.id === cpId)),
    );
}

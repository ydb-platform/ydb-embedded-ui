import type {TTenant} from '../../../types/api/tenant';
import {findHealthcheckRow, getHealthcheckSelection} from '../healthcheckSelection';

const viewer = {Cluster: 'one', Id: 'viewer', Name: '/orders'};
const orders = {...viewer, Id: 'cp', ControlPlane: {id: 'cp'}, KnownIds: ['viewer', 'shared']};
const sales = {Cluster: 'one', Id: 'sales', Name: '/sales', KnownIds: ['shared']};

describe('Healthcheck selection across list refreshes', () => {
    test.each([false, true])(
        'prefers a unique primary ID independently of row order (reverse=%s)',
        (reverse) => {
            const other = {...sales, KnownIds: ['cp', 'shared']};
            const rows = reverse ? [other, orders] : [orders, other];
            const selected = getHealthcheckSelection(orders, rows);
            expect(findHealthcheckRow(rows, selected)).toBe(orders);
            expect(findHealthcheckRow([orders, {...orders}], selected)).toBeUndefined();
            expect(findHealthcheckRow([other], selected)).toBeUndefined();
            expect(findHealthcheckRow([other, viewer], selected)).toBe(viewer);
        },
    );

    test('a conflict discovered later is permanent only for the affected ID', () => {
        const original = getHealthcheckSelection(orders, [orders]);
        const conflict = getHealthcheckSelection(orders, [orders, sales], original);
        const partial = getHealthcheckSelection(orders, [orders], conflict);
        const reused = {...viewer, Id: 'shared'};
        expect(findHealthcheckRow([reused], partial)).toBeUndefined();
        expect(findHealthcheckRow([viewer, reused], partial)).toBe(viewer);
        expect(findHealthcheckRow([reused], original)).toBe(reused);
    });

    test('survives repeated Control Plane outages and renames without following a replacement', () => {
        const renamed = {...orders, Name: '/new', KnownIds: undefined};
        const sequence: TTenant[] = [
            orders,
            renamed,
            {...viewer, Name: renamed.Name},
            orders,
            viewer,
        ];
        let selection = getHealthcheckSelection(viewer, [viewer]);
        for (const row of sequence) {
            const rows = [row, {...row, Cluster: 'two'}];
            expect(findHealthcheckRow(rows, selection)).toBe(row);
            selection = getHealthcheckSelection(row, rows, selection);
        }
        const replacement = {...orders, Id: 'new', ControlPlane: {id: 'new'}};
        expect(findHealthcheckRow([replacement], selection)).toBeUndefined();
    });

    test.each([false, true])('the pinned CP ID wins after an outage (reverse=%s)', (reverse) => {
        const original = getHealthcheckSelection(orders, [orders]);
        const partial = getHealthcheckSelection(viewer, [viewer], original);
        for (const other of [
            {...viewer, Name: '/sales'},
            {...sales, ControlPlane: {id: 'sales'}, KnownIds: [viewer.Id]},
        ]) {
            const rows = reverse ? [other, orders] : [orders, other];
            expect(findHealthcheckRow(rows, partial)).toBe(orders);
        }
        expect(findHealthcheckRow([{...viewer, Name: '/other'}], partial)).toBeUndefined();
        expect(findHealthcheckRow([orders, {...orders}], partial)).toBeUndefined();
    });

    test('a new Viewer binding supersedes the old one even at the same path', () => {
        const original = getHealthcheckSelection(orders, [orders]);
        const next = {...orders, KnownIds: ['new-viewer']};
        const updated = getHealthcheckSelection(next, [next], original);
        const current = {...viewer, Id: 'new-viewer'};
        expect(findHealthcheckRow([viewer], updated)).toBeUndefined();
        expect(findHealthcheckRow([current, {...viewer, Name: '/old'}], updated)).toBe(current);
    });

    test('an alias cannot carry the selection across paths, even after a partial response', () => {
        const other = {...sales, ControlPlane: {id: 'sales'}, KnownIds: ['sales-viewer']};
        const initial = getHealthcheckSelection(viewer, [viewer, other]);
        const partial = getHealthcheckSelection(viewer, [viewer], initial);
        expect(findHealthcheckRow([{...other, KnownIds: [viewer.Id]}], partial)).toBeUndefined();
        expect(findHealthcheckRow([{...orders, Name: '/new'}], partial)).toBeUndefined();
        expect(findHealthcheckRow([{...viewer, Name: '/new'}], partial)?.Name).toBe('/new');
    });

    test.each([false, true])(
        'rejects conflicts before requesting a restored CP report (reverse=%s)',
        (reverse) => {
            const selected = getHealthcheckSelection(viewer, [viewer]);
            for (const other of [
                {...sales, KnownIds: [viewer.Id]},
                {...orders, Name: '/sales', KnownIds: ['another-viewer']},
                {...viewer, Name: '/sales'},
            ]) {
                const rows = reverse ? [other, orders] : [orders, other];
                expect(findHealthcheckRow(rows, selected)).toBeUndefined();
                expect(findHealthcheckRow([orders, {...other, Cluster: 'two'}], selected)).toBe(
                    orders,
                );
            }
        },
    );

    test('an exact Viewer match stays selectable at its path even with another alias claim', () => {
        const other = {...sales, ControlPlane: {id: 'sales'}, KnownIds: [viewer.Id]};
        const selected = getHealthcheckSelection(viewer, [other, viewer]);
        expect(findHealthcheckRow([other, viewer], selected)).toBe(viewer);
        expect(findHealthcheckRow([{...viewer, Name: '/sales'}], selected)).toBeUndefined();
    });

    test('a new conflicting owner prevents a Viewer fallback immediately', () => {
        const original = getHealthcheckSelection(orders, [orders]);
        const other = {...sales, ControlPlane: {id: 'sales'}, KnownIds: [viewer.Id]};
        expect(findHealthcheckRow([viewer, other], original)).toBeUndefined();
        expect(findHealthcheckRow([other, viewer], original)).toBeUndefined();
    });

    test('a rename updates the path required for a subsequent Viewer fallback', () => {
        const initial = getHealthcheckSelection(orders, [orders]);
        const renamed = {...orders, Name: '/renamed'};
        const current = getHealthcheckSelection(renamed, [renamed], initial);
        expect(findHealthcheckRow([viewer], current)).toBeUndefined();
        const newViewer = {...viewer, Name: renamed.Name};
        expect(findHealthcheckRow([newViewer], current)).toBe(newViewer);
    });

    test('rejects alias-only overlap, duplicate owners and path reuse', () => {
        const selected = getHealthcheckSelection(orders, [orders]);
        expect(findHealthcheckRow([sales], selected)).toBeUndefined();
        expect(findHealthcheckRow([viewer, {...viewer, Name: '/sales'}], selected)).toBeUndefined();
        expect(findHealthcheckRow([{...viewer, Id: 'new'}], selected)).toBeUndefined();
        expect(findHealthcheckRow([{...viewer, Id: ''}], selected)).toBeUndefined();
    });

    test('a shared alias does not invalidate an unchanged row without a primary ID', () => {
        const row = {...viewer, Id: '', KnownIds: ['shared']};
        const rows = [row, sales];
        const selected = getHealthcheckSelection(row, rows);
        expect(findHealthcheckRow(rows, selected)).toBe(row);
        expect(findHealthcheckRow([{...row, Name: '/other'}], selected)).toBeUndefined();
        expect(findHealthcheckRow([{...row, KnownIds: ['new']}], selected)).toBeUndefined();
        expect(findHealthcheckRow([row, viewer], selected)).toBeUndefined();
        expect(findHealthcheckRow([viewer], selected)).toBeUndefined();
    });

    test('uses the path only for two ID-less records in the same cluster', () => {
        const row = {...viewer, Id: '', KnownIds: ['']};
        const selected = getHealthcheckSelection(row, [row]);
        expect(findHealthcheckRow([row], selected)).toBe(row);
        expect(findHealthcheckRow([{...row, Cluster: 'two'}, viewer], selected)).toBeUndefined();
        expect(findHealthcheckRow([row, {...row}], selected)).toBeUndefined();
    });
});

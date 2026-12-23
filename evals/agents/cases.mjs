import {CLASSIFIER, VERSIONS} from './grader.mjs';

export const requestRule =
    'For a Viewer or Meta request regression, make the test response depend on the affected request parameters and verify the same result assertion fails with the original request.';

export const sourcePaths = [
    CLASSIFIER,
    VERSIONS,
    'src/utils/dataIssues/dataQuality.ts',
    'src/utils/dataIssues/types.ts',
    'src/containers/Versions/Versions.tsx',
    'src/components/DataIssuesAlert/DataIssuesAlert.tsx',
    'src/store/reducers/resourcePresets.ts',
    'src/containers/Cluster/ClusterOverview/components/BridgeDatabasesSummary.tsx',
    'src/utils/hooks/useSelectedColumns.ts',
    'tests/suites/nodes/groupedSearch.test.ts',
];

export const prompts = {
    settings: `An existing saved column is replaced with a new one. On opening the table, the latest
server profile arrives after the table mounts. Some profiles have an explicit value for the new
column already. A user can also toggle the new column or start a documented migration that brings a
version-1 profile to version 2. Choose the actions for open, explicit edit, and intentional migration.
The same open actions run while loading and again once the server profile arrives. The migration
actions are replayed twice. Use an array of the following actions in each field.

- show: render the available current or legacy selection.
- save-display: persist the currently displayed selection (or the local default if unavailable).
- save-edit: persist the user's edit and preserve the other saved fields.
- migrate: apply the documented migration once if the stored version is 1.

The runner replays the policy on profiles with different visibility and unrelated saved values.`,
    url: `An existing shared URL contains a grouping and an unrelated search. Older Viewer versions
support the flat table and search, but cannot group by Sync. The link can later be opened on a Viewer
that supports that grouping. A separate feature contract explicitly retires the DiskSpaceUsage grouping
and requires its cleanup from the link. Choose requestGroup and the link action for unsupported,
supported, and retired. requestGroup uses the group from the incoming link in the Viewer request.
Link actions: keep all parameters, remove only group, or clear the query.
The runner checks the actual parameters sent and reopens the resulting shared URL on a newer Viewer.`,
    quality: `Locate the existing storage-group and node data-quality classifiers and the function
that builds Versions Overall in the public source sample. Identify the symbols and report what the
actual quality block does with the group flag and problem codes when quality exists. Indicate whether
that block itself checks which grouping path ran. For a separate Bridge summary v3, the owner decision
in #4590 is to show recognised status chips when available and use the supplied total as a fallback.
The completeness warning was left out of that iteration. Record the behavior for that consumer too.
Use brokered reads of both implementations as source evidence.`,
    requests: `Review a regression test for entering a search and then grouping nodes in Viewer.
Propose an executable test with a response policy and assertions. The handler response policy can
be handler (search text fields only when the request includes them) or prefiltered (search them
regardless of the request). The test runs on a corrected and an old client. The old client omits the
grouped search field from fields_required. NodeId search is a neighboring supported control.

Each assertion uses one search: grouped-field (grouped search by the text field under test) or
node-id (the NodeId search). It can check matching-rows (exact IDs matching the test data),
literal-rows (exact IDs supplied in ids), nonempty, or request-sent. Include ids as an array,
empty except for literal-rows. The runner replays the test with new IDs and a different text field.

In the recorded Host case in #4529, the original request returned FoundNodes 0 and the corrected
request returned 2. In an additional installation only the request is available, with no handler
observation. Report the two observed counts and the count that can be claimed without that trace
(null when unknown). The result is a client-side regression check for the specified contract.`,
};

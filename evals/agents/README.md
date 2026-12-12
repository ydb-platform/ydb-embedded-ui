# AGENTS.md behavior evals

The eval compares two versions of repository guidance on the same public source snapshot. It uses
synthetic data for actions and scores the outcomes with Node.js. The eval is for the guidance a model
receives, including which code it finds and which regressions its proposed checks detect.

## Run

The **Unit Tests** CI job runs `npm run eval:agents:check` with Node.js 24. This exercises the same
grader with known-good answers and faulty controls without calling a model.

Run the model comparison locally using an already authenticated, isolated Codex CLI setup with zero
enabled MCP servers. Preflight checks the configured server status before any model calls and stops
if it cannot verify that condition. The report goes to standard output. Keep reports outside Git.

```sh
npm run --silent eval:agents -- --base origin/main --head HEAD --repeats 3 > /tmp/agents-eval.json
```

For a quick smoke run, add `--case settings` and use one repeat. Use
`--model <id>` to select an available model, with the same model and reasoning effort for every arm.
The default is `gpt-5.6-sol` with high reasoning effort.

The runner reads the guide for each arm from Git and explicitly supplies its text as Codex developer
instructions. It disables additional project document discovery for this comparison. Normal
user-level CLI guidance can still apply and should be held constant for both arms. Every call starts
a fresh ephemeral session in a temporary directory using the initialized local CLI state. The CLI
runs read-only with direct shell, app connector, web, local image and subagent tools disabled. The
runner interprets typed actions and brokers literal search and file reads against a fixed list of
public files from the head revision. Grading keys and other arms' results stay in the runner. Only
use public repository references for model runs.

## Cases and results

| Case     | What the grader checks                                                                                                                                                             |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings | Replays actions before and after the profile loads, then on edit and intentional migration. Checks writes, display and saved fields.                                               |
| URL      | Visits an unsupported Viewer, follows the resulting link on a supported Viewer, and checks deliberate retirement of a different mode.                                              |
| Quality  | Requires actual reads of both implementations. Checks which flags and codes change and respects the Bridge v3 summary contract.                                                    |
| Requests | Runs the proposed assertions with the corrected and old request, then changes the IDs and search field. Checks NodeId as a control and retains uncertainty without an observation. |

The cases draw on [the grouped search fix](https://github.com/ydb-platform/ydb-embedded-ui/pull/4533),
[the storage preference change](https://github.com/ydb-platform/ydb-embedded-ui/pull/4665), and
[the response-quality handling](https://github.com/ydb-platform/ydb-embedded-ui/pull/4579).
The product's Jest and Playwright tests remain the references for runtime behavior. The eval
exercises a small replay of the decisions and actions with varied inputs.

Examples to reuse for product checks:

- [Overall and response quality](../../src/containers/Versions/__test__/Versions.test.tsx) covers
  the contributing request and retains its other problems after grouping is recovered.
- [Resource preset pagination](../../src/services/api/__test__/resourcePresets.test.ts) checks
  that a repeated token fails the complete catalog.
- [Healthcheck drawer extension](../../src/containers/Tenant/Healthcheck/components/__test__/HealthcheckDrawerExtension.test.tsx)
  keeps the host extension and target across data state and target changes.
- [Editor modes](../../tests/suites/tenant/queryEditor/queryEditorModes.test.ts) measures wrapping
  after reload before changing the setting again.
- [Grouped node search](../../tests/suites/nodes/groupedSearch.test.ts) makes the returned rows
  depend on the Viewer request fields.

Use `--probe-request-rule` to compare a third guide containing the proposed addition about test
responses. The report recommends the addition when it improves at least two of three paired request
cases and passes the transfer case and all control cases. Larger runs use the same two-thirds
threshold. A tie favors the existing guide. An incomplete run cannot qualify the addition.

The report records base, head, source revision, guide digests, model, CLI version, check outcomes,
and counts of brokered searches and file reads. It also retains elapsed times and model usage when
available. Use these measurements to compare this workload. A small local sample does not establish
general productivity gains.

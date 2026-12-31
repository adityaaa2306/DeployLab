# DeployLab

**Healthy infrastructure does not guarantee healthy agent workflows.** DeployLab qualifies an upgrade by checking what happened to a customer's work before, during and after the release.

[GitHub to Slack simulation](https://deploylab-qualification.aditya-nimba-3116.chatgpt.site/#simulation) · [ShareLocal repository run](https://deploylab-qualification.aditya-nimba-3116.chatgpt.site/#sharelocal) · [EcoRouteAI repository run](https://deploylab-qualification.aditya-nimba-3116.chatgpt.site/#ecoroute) · [View live-service evidence](docs/evidence/compose.json) · [Inspect chart provenance](docs/provenance.md) · [MIT license](LICENSE)

The demo takes one GitHub issue to a synthetic Slack channel. The candidate answers its readiness probe and returns HTTP 200. After the sender misses an acknowledgment, the same issue produces two messages. In a second experiment, the provider rejects revoked consent and the adapter still reports success. DeployLab compares both responses with an independent message ledger and blocks the release.

![DeployLab desktop report showing three candidate failures and the webhook execution timeline](docs/dashboard.png)

## Compare three runs

Choose a run at the top of the dashboard. The synthetic adapter is blocked. The [ShareLocal](https://github.com/adityaaa2306/ShareLocal) repository run passed all nine checks using the actual Go client and relay on a local TLS connection.

Open any HTTP result to see the expected and observed status, response size, digest and source commit. Each phase served the original 729,880-byte report, returned HTTP 502 during an origin outage, then delivered identical bytes on the same link after restart. The final v0.3.0 recheck used a fresh session. It does not prove in-place rollback.

![ShareLocal repository run with baseline, candidate and baseline recheck](docs/sharelocal.png)

The dashboard embeds [the recorded ShareLocal run](docs/evidence/sharelocal.json) unless a newer local `reports/sharelocal.json` exists. JSON, JUnit and Markdown exports follow the selected run. Standalone HTML contains all three runs and opens on the selected one.

### EcoRouteAI job recovery and routing

The [EcoRouteAI run](https://deploylab-qualification.aditya-nimba-3116.chatgpt.site/#ecoroute) exercised real Python modules against a shared SQLite database. The candidate passed all seven contracts. On both runs of the older code, a scheduler ETA overwrote the active model’s planning message. DeployLab blocks this release under an all-phases policy because the fallback would bring the issue back.

| Phase | Revision | Checks passed |
| --- | --- | ---: |
| Baseline | `529354d` | 6/7 |
| Candidate | `c031304` | 7/7 |
| Baseline recheck | `529354d` | 6/7 |

Every phase recovered a job after a process exited with an outstanding claim. The router assigned all 18 chunks of the candidate README. The budget and clinical policy inputs were supplied by the probe, and carbon values are estimates. No LLM ran. See [experiment details](integrations/ecoroute/README.md) and [recorded results](docs/evidence/ecoroute.json).

![EcoRouteAI qualification with a passing candidate and a failing fallback](docs/ecoroute.png)

## Run it locally

Install Node.js 24, pnpm 11.25.0 and GNU Make. The first install needs registry access or a populated pnpm cache.

```sh
git clone https://github.com/adityaaa2306/DeployLab.git
cd DeployLab
npm install -g pnpm@11.25.0
make install
make demo
```

Open `reports/index.html` after the build, or use the [hosted example](https://deploylab-qualification.aditya-nimba-3116.chatgpt.site). The generated HTML contains the UI, font, styles and evidence. No server, credentials, cluster, LLM or external runtime requests are needed. Select any segment in a release bar to inspect that phase. Click a timeline step for the full observation.

| Command | Behavior |
| --- | --- |
| `make demo` | Run the deliberately faulty fixture and build all four reports. Completes successfully when the experiment runs, even with a blocked verdict. |
| `make sharelocal` | Test the pinned ShareLocal releases and refresh the dashboard with new evidence. Requires Go 1.23+, Git, tar and GitHub access. See [the experiment](integrations/sharelocal/README.md). |
| `make ecoroute` | Run the EcoRouteAI experiment and rebuild the dashboard. Requires uv, Git, tar and network access. Expect a nonzero exit for the blocked verdict. |
| `make test` | Type-check TypeScript and run the Vitest suite. |
| `make chart-diff` | Compare sanitized snapshots of the two published chart archives offline. Prints JSON. |
| `make chart-render` | Download and verify the pinned archives, render both with Helm and check strict YAML parsing. The sample currently fails this separate check. |
| `make cluster-demo` | Create a disposable kind cluster, install, upgrade, interrupt workers and roll back. |
| `make compose-demo` | Exercise the same live services in Docker Compose with container replacement. |
| `make policy` | Lint the lab charts, validate Kubernetes schemas and enforce Rego policies with Conftest. |
| `make report` | Rebuild HTML from the latest report JSON, running the fixture first if absent. |
| `make gate` | Rerun the fixture, generate reports and return a nonzero status for a rejected release. |
| `make browser` | Run the demo and Chromium interaction checks, including offline HTML export and mobile layout. Set `CHROME_PATH` if Chromium is outside `/usr/bin/chromium`. |

### Try the controls

```sh
# The faulty candidate should be rejected
make gate

# Change the adapter and migrate the customer values
make gate CANDIDATE=fixed VALUES=fixtures/migrated.yaml

# Simulate a forward-only migration and refuse automated downgrade
pnpm deploylab run --candidate unsafe --values fixtures/migrated.yaml --gate
```

The CLI uses **0** for successful execution or an accepted gate, **1** for a rejected gate and **2** for invalid inputs or incomplete execution. Use `pnpm exec tsx src/cli.ts run --gate` when the exact code matters. GNU Make returns 2 on a failed recipe. CLI runs write JSON, Markdown and JUnit. Run `make report` to package that result as interactive HTML. Each completed run replaces the current evidence in `reports/`.

## Measured outcomes

| Executed experiment | Baseline 1.4.0 | Candidate 1.5.0-rc.1 | Rollback 1.4.0 | Gate |
| --- | ---: | ---: | ---: | --- |
| Offline fixture | 15/15 | 12/15 | 15/15 | Blocked |
| [Docker Compose](docs/evidence/compose.json) | 15/15 | 12/15 | 15/15 | Blocked |
| Corrected fixture, candidate 1.5.0-rc.2 | 15/15 | 15/15 | 15/15 | Approved |

These are counts of passing contracts from individual runs. The version labels belong to DeployLab's synthetic adapter. They are independent of Composio's Helm chart versions.

| Failed contract | Evidence | Release action |
| --- | --- | --- |
| Webhook retry deduplication | Two deliveries, one logical event, two messages | Key the durable write by tenant and logical event instead of delivery attempt. |
| Revoked OAuth consent | Provider 401, adapter 200, success true, zero messages | Surface the denial and require renewed consent. |
| Customer override compatibility | `minio.enabled` declared in 0.1.0 and absent from 1.1.0 defaults | Check the storage configuration and migrate the customer override. |

In Compose, PostgreSQL held 15 messages after baseline, 31 after candidate and 46 after rollback. All 31 pre-rollback records survived unchanged. A fresh retry after rollback produced one message. **Rollback restored behavior but could not retract the duplicate already delivered.** Reconciliation remains an operator decision.

The live test queried a waiting Temporal workflow, replaced its worker, signaled the same workflow and verified a new worker committed one message. Each phase also disconnected the database through Toxiproxy and verified recovery on retry. The fixture uses a serialized checkpoint, in-memory ledger and simulated disconnect instead.

Local verification included 12 Vitest cases, desktop and mobile Chromium checks, Helm lint, 10 valid lab resources in kubeconform and 20 passing Conftest checks. Local kind creation stopped because the rootless Docker host lacks systemd cgroup delegation. No Kubernetes result is inferred from Compose. Check [GitHub Actions](https://github.com/adityaaa2306/DeployLab/actions/workflows/qualify.yml) for hosted kind executions.

## How qualification works

```mermaid
flowchart LR
  Y[Customer values] --> H[Public chart analyzer]
  A[SHA-256 pinned Helm snapshots] --> H
  C[YAML workload contracts] --> R[TypeScript runner]
  H --> R
  R -->|Signed issue and injected faults| F[Fastify adapter]
  R -->|Restart and resume| T[Temporal workflow]
  F --> P[Toxiproxy]
  T --> P
  P --> D[(PostgreSQL message ledger)]
  R -->|Independent read| D
  R --> O[OpenTelemetry events and assertions]
  O --> G[Release gate]
  G --> V[React dashboard and CI reports]
```

The diagram shows the live path. A phase checks readiness and retained state, executes each contract in isolation, and compares observations against YAML expectations. The gate requires the baseline and candidate to meet policy, preserved prior records, and a fully passing rollback suite. Any critical failure blocks regardless of the configured budget. Missing or modified prior state and a declared forward-only migration stop automatic rollback. An infrastructure exception fails the command without claiming recovery.

The timeline displays ordered OpenTelemetry span events. Step numbers describe causality, not elapsed time. Root-cause rules classify observed discrepancies and offer remediation. They do not infer behavior inside a third-party service.

### Change the contract

Copy [the suite](contracts/github-slack.yaml) and pass `SUITE=path/to/suite.yaml` and `VALUES=path/to/values.yaml` to `make demo` or `make gate`. A minimal suite looks like this.

```yaml
acceptance:
  maxFailures: 0
  minPassRate: 1
scenarios:
  - id: lost-ack
    name: Webhook retry deduplication
    fault: retry
    severity: critical
    expect: { messages: 1, deliveries: 2, status: 200, payload: true }
```

Zod rejects unknown faults, duplicate IDs and missing required assertions. The [contract definitions](src/contracts.ts) enumerate supported observations. The [probe driver](src/probes.ts) controls injection separately from the [adapter](src/service.ts). A third module [evaluates evidence](src/engine.ts).

The shipped scenarios cover valid and forged signatures, identical replay, lost acknowledgments, interruption before commit, expiry, eight concurrent refresh callers, revoked consent, worker replacement, storage outage, invalid Slack input, tenant isolation, missing scope, override compatibility and bundled dependencies. The schema probe exercises rejection of an incompatible input. It does not establish full OpenAPI compatibility.

## Relevance to Composio deployments

Composio's [BYOC architecture](https://docs.composio.dev/docs/deployment/byoc-architecture) places runtime services and customer data inside the customer's account. The customer approves releases. The public chart repository already includes template checks, configuration rollout tests, managed VPC permission checks, packaging metadata and a nightly on-prem trigger job. DeployLab adds a portable way to attach per-customer workload outcomes and rollback evidence to a release review.

**Public charts** come from Composio's actual 0.1.0 and 1.1.0 archives. The offline comparison found 90 tracked changes. A separate [Helm render](docs/evidence/render.json) produced 31 and 44 resources respectively. Strict parsing rejected a repeated label in the newer Namespace manifest. See [source pins, reproduction steps and caveats](docs/provenance.md). The corrected fixture's approval covers the selected contracts only. It does not clear the independent strict rendering finding.

**The GitHub to Slack workload** uses synthetic provider services. No proprietary Composio backend, customer credentials, GitHub API, Slack API or Temporal Cloud account is used. OAuth states, signatures and permissions are representative lab protocols. The public archives are never installed. The lab uses its own [application](cluster/) and [dependency](infra/) charts.

### Run the live lab

Use a Docker host with Compose v2, Bash and OpenSSL. For Kubernetes add kind 0.30, kubectl and Helm 3.18.6. Use a host with cgroup delegation for rootless kind. The policy target also needs kubeconform 0.7.0 and Conftest 0.62.0. Image pulls and schema downloads require network access. If Docker builds cannot reach npm, a Linux host matching the container architecture and glibc can reuse its frozen install with `LAB_DOCKERFILE=Dockerfile.local make compose-demo`.

Keep localhost ports 25432, 27233, 28080 and 28474 available. Use an isolated lab machine. Fault controls have no authentication. Credentials are generated per run. The scripts create a unique project or cluster, use a separate kubeconfig and remove disposable services and volumes on exit. The application upgrade changes the adapter profile in the same image. The database and Temporal service remain outside the application release. Temporal uses its development server and the experiment tests worker loss only.

The [CI workflow](.github/workflows/qualify.yml) verifies rejection of the known faulty build and gates the corrected control on pushes and pull requests. A manual run gates the chosen synthetic candidate. Pushes and manual runs also exercise the deliberately faulty kind demo and verify that it was rejected. Reports upload as workflow artifacts, including on gate failure. JUnit contains a separate release acceptance case, so the default report has three scenario failures plus one gate failure.

### Enterprise extension points

* Implement the [Lab interface](src/lab.ts) in an authorized staging account. Verify provider deliveries through the official SDK and read a sandbox downstream sink independently of adapter success.
* Supply sanitized per-customer values and immutable release identifiers. Validate actual migration compatibility and backup restorability before permitting a downgrade.
* Associate reports with a release review and export selected trace attributes to the customer's collector. Keep evidence inside the authorized boundary. Contract names, key paths and diagnostic text are visible in exports. Never provide secrets in those fields.

<details>
<summary>Mobile report</summary>

<img src="docs/mobile.png" width="390" alt="Mobile DeployLab dashboard filtered to three regressions">

</details>

Independent MIT-licensed project. Composio-derived fixtures retain their [upstream notice](fixtures/LICENSE).

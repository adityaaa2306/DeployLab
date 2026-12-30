# Evidence boundaries

## Public release artifacts

DeployLab reads Composio's [published Helm index](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/index.yaml) at revision `bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1`. These historical packages are a reproducible pair. They do not describe a current customer's private installation.

| Published chart | SHA-256 |
|---|---|
| [0.1.0](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/helm-release/composio-0.1.0.tgz) | `c64582de77fedada551ed28b3ad3718f9e7c471b1add06b06d5ac9895240c732` |
| [1.1.0](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/helm-release/composio-1.1.0.tgz) | `8c6ff78ca1a459475b7e92249ae3d2da14a2b70c729f6a1a78f41e6a17c90705` |

Run `pnpm exec tsx scripts/snapshot.ts` with curl, tar and network access. Alternatively pass a directory containing both archives. The extractor verifies each digest before reading any metadata, checks the declared version and finds top-level bundled dependencies by inspecting their Chart.yaml files. It projects values.yaml to paths and types, with scalar values retained only for enabled flags, image tags, replica counts, storage backend and TLS mode. Review those fields before updating the pins. Check `git diff --exit-code -- fixtures` for reproducibility. The extracted data carries the [upstream license](../fixtures/LICENSE).

The comparison covers 35 additions, 50 removals and five other tracked changes. Both archives bundle Redis 17.11.3 and Temporal 0.68.1. Redis can be disabled in favor of an external provider. The lab flags missing enabled packages, type drift, undeclared paths, no Redis provider, zero replica counts, latest image tags and disabled database TLS. This is a conservative customer policy. Helm can accept unknown keys without using them. Arrays are opaque and maps are flattened. Keys with dots can collide with nested paths. Templates, subchart defaults, schemas, secret availability and runtime reachability require separate validation.

The demo pins the frontend tag to avoid a pre-existing latest tag and enables MinIO. The 1.1.0 defaults omit minio.enabled. Dropping that key in the control fixture demonstrates a policy pass. Migrating a real installation also requires validating the intended storage backend and data transfer.

## Why these experiments

* The [public chart CI](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/.github/workflows/ci.yaml) checks templates, scheduling, ConfigMap rollouts and managed VPC permissions. A [nightly job](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/.github/workflows/nightly-onprem-trigger-tests.yml) invokes a separate on-prem trigger harness. Its private coverage is unknown.
* The [Replicated packaging contract](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/scripts/README.md) binds images, runner and qualification metadata. A DeployLab report documents observed outcomes. It cannot serve as an official qualification input or a deployment lock.
* The [current BYOC guide](https://docs.composio.dev/docs/deployment/byoc) replaces the former [bring-your-own-cloud page](https://docs.composio.dev/docs/bring-your-own-cloud). The [AWS architecture](https://docs.composio.dev/docs/deployment/byoc-architecture) describes a private endpoint, EKS, RDS, ElastiCache, customer-approved releases and outbound Temporal Cloud traffic. Do not infer current BYOC topology from older bundled charts.
* [Token custody](https://docs.composio.dev/docs/security/token-custody) and the [ConnectedAccounts model](https://github.com/ComposioHQ/composio/blob/52e94b70149d1cc7fed5e58b253f89819096459f/ts/packages/core/src/models/ConnectedAccounts.ts) inform expiry, renewal and revocation experiments. The synthetic account models status transitions without issuing bearer tokens.
* [Receiving events](https://docs.composio.dev/docs/setting-up-triggers/subscribing-to-events) and the [Triggers model](https://github.com/ComposioHQ/composio/blob/52e94b70149d1cc7fed5e58b253f89819096459f/ts/packages/core/src/models/Triggers.ts) describe signed deliveries. DeployLab signs synthetic raw bodies with HMAC-SHA256 and generates an ephemeral key. This protocol intentionally differs from Composio's webhook-id, timestamp and signature format. Use the official SDK for authorized integrations.
* [Thermos workflow metrics](https://github.com/ComposioHQ/helm-charts/blob/bec66eda0cc09198ae0391f52e6ff4e3ca1fcaa1/temporal-workflow-metrics.md) cover auth refresh and trigger workflows. The lab checks an observable message after worker replacement. Its own Temporal workflow and PostgreSQL schema have no dependency on private code.

## Rendering the public charts

The separate `make chart-render` check downloads both pinned archives, verifies their bytes, runs Helm with the supplied values, and parses the YAML stream in memory. Only kind counts and parser error codes are saved. The script uses Helm's normal local template mode. It never installs the public chart or invokes its hooks. Use trusted, sanitized values because chart templates can evaluate input.

With Helm 3.18.6 and the example customer settings, the two archives produced 31 and 44 documents declaring a resource kind. The newer chart rendered `app.kubernetes.io/managed-by: Helm` twice under `metadata.labels` in the `knative-serving` Namespace. The strict YAML parser flags this as a duplicate key. A permissive parser might keep the last value. This finding alone does not establish a Kubernetes outage. See [the render evidence](evidence/render.json).

The separate offline key check measures whether a customer's contract refers to declared defaults. Inspection did not find a direct `.Values.minio` reference in either archive's top-level templates. A baseline declaration alone does not prove a MinIO deployment, and dropping that declaration does not prove data loss.

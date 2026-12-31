# EcoRouteAI qualification

Run `make ecoroute` from the DeployLab checkout after `make install`. Install uv, Git and tar first. The target uses Python 3.12, installs the locked subset of dependencies in an isolated environment and fetches two pinned public revisions. No provider credentials are required. A blocked gate returns a nonzero status after building the dashboard. The direct runner uses `pnpm exec tsx scripts/ecoroute.ts` once dependencies are installed.

## Scope

The [probe](probe.py) imports the actual Python modules from each pinned backend. It passes paragraphs and headings from the candidate README to the adaptive chunker, extracts features, and invokes the tier router. The standard and tight budget inputs are 10 and 0.1 grams. The third case applies a clinical label under the tight budget to exercise a policy floor. The document itself is ordinary software documentation. The budget contract checks for a reduction in predicted emissions. It does not enforce a hard cap. The estimates come from EcoRouteAI's tier constants. There is no inference, measured energy use, embedding service or live carbon feed.

Each phase uses separate Python processes against one disposable SQLite file. The first enqueues and claims a job through the backend, then exits abruptly with code 73. A fresh process with the same worker ID calls the orphan recovery function and retries with a one-second base backoff. A competing worker then requests a claim. The probe stores the routing result as a completed lab job. A third process verifies all tier sequences through the job reader. This exercises the queue and persistence modules directly. It does not start a web API or generate a summary.

## Status experiment

The test sends a planning message via the progress API used by each revision's compile path, then submits the same scheduler update through `jobs.set_progress`. Both events are controlled inputs. The probe independently reads the SQLite message column before and after the update. The [older implementation](https://github.com/adityaaa2306/EcoRouteAI/blob/529354d0bcec1c015d8c620c0dbcdd5f8cd80e85/backend/src/agents/models.py) writes planning directly. The [newer implementation](https://github.com/adityaaa2306/EcoRouteAI/blob/c0313042a0dfc7924a8a865114147fa7dec4c41f/backend/src/perf/progress.py) tracks the active compile cycle and protects its message. The recorded result is a historical improvement, with a risk if the earlier code is restored.

The [runner](../../scripts/ecoroute.ts) evaluates seven critical checks per phase and requires all three phases to pass. The last phase reopens the shared database with the older code. This is a code compatibility recheck, not a deployed service rollback. The saved [evidence](../../docs/evidence/ecoroute.json) is replaced in the local dashboard by `reports/ecoroute.json` when available.

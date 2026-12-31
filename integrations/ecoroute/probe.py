"""Call EcoRouteAI's queue, chunking, routing and progress APIs in isolated processes."""
import collections
import hashlib
import json
import os
import pathlib
import sqlite3
import sys
import time

phase, action = sys.argv[1:]
root = pathlib.Path.cwd()
db = root / "jobs.db"
os.environ.update(DATABASE_URL="sqlite:///" + str(db), PERSIST_JOBS_TO_DB="true",
                  WORKER_RETRY_BACKOFF_SEC="1", APP_ENV="development")
sys.path.insert(0, str(root / phase / "backend"))
from src.db import Base, init_engine, jobs, models
from src.perf import progress
from src.agents.chunk_features import extract_chunk_features
from src.chunking.service import build_adaptive_chunks
from src.core.chunk_router import route_chunks

engine = init_engine()
worker = "deploylab-worker"
if action == "claim":
    Base.metadata.create_all(engine)
    jobs.enqueue_job(phase, filename="README.md")
    claim = jobs.claim_next_job(worker)
    if not claim or claim["job_id"] != phase:
        raise RuntimeError("Expected a durable claim")
    # Deliberately skip cleanup and leave the claim in SQLite.
    os._exit(73)

def read_status():
    with sqlite3.connect(db) as conn:
        return conn.execute("select message from jobs where id=?", (phase,)).fetchone()[0]

if action == "inspect":
    records = {}
    for job in ("baseline", "candidate", "recheck"):
        row = jobs.get_job(job)
        if row:
            records[job] = dict(status=row["status"], routes=[
                d["tier"] for d in (row.get("result") or {}).get("chunk_routing", [])])
    print(json.dumps(records))
    sys.exit()

orphan = jobs.get_job(phase)
released = jobs.release_orphaned_claims_for_worker(worker)
deadline = time.monotonic() + 8
while not (claim := jobs.claim_next_job(worker)):
    if time.monotonic() > deadline:
        raise RuntimeError("Recovery timeout")
    time.sleep(.15)
duplicate = jobs.claim_next_job("second-worker")
doc = (root / "candidate" / "README.md").read_bytes()
elements = [{"type": "Title" if t.startswith("#") else "Text", "content": t}
            for t in doc.decode().split("\n\n") if t.strip()]
chunks, _, _ = build_adaptive_chunks(elements, phase)
features = extract_chunk_features(chunks)

def route(domain, remaining):
    return route_chunks(features, routing_decision={"domain_risk": domain},
                        budget_enabled=True, carbon_remaining_g=remaining)

def summary(decisions):
    return {"tiers": dict(collections.Counter(d.tier for d in decisions)),
            "estimate": round(sum(d.expected_carbon_g for d in decisions), 4)}

normal = route("general", 10)
tight = route("general", .1)
clinical = route("clinical", .1)

# Use each revision's own compile progress API. The two messages are test inputs.
planning = "Executive Summary · Planning: " + normal[0].model
scheduler = "Executive Summary: 0/1 · ETA 2s · workers 1/6"
if hasattr(progress, "publish_lifecycle_progress"):
    progress.publish_lifecycle_progress(phase, phase="Planning", message=planning, progress=88.)
else:
    jobs.set_progress(phase, 88., planning)
before = read_status()
jobs.set_progress(phase, 88., scheduler)
after = read_status()
jobs.upsert_job(phase, status="complete", progress=100., message="Routing complete",
                result={"chunk_routing": [d.to_dict() for d in normal]})
print(json.dumps(dict(
    orphan=orphan["status"], released=released, attempt=claim["attempt_count"],
    sameJob=claim["job_id"] == phase, duplicate=duplicate is not None,
    document=hashlib.sha256(doc).hexdigest(), chunks=len(chunks),
    routes=[d.tier for d in normal], indexes=[d.chunk_index for d in normal],
    normal=summary(normal), tight=summary(tight), clinical=summary(clinical),
    planning=planning, scheduler=scheduler, before=before, after=after,
)))

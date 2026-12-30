#!/usr/bin/env bash
set -euo pipefail
mode=${1:-kind}
mkdir -p .cache
export COMPOSE_PROJECT_NAME=deploylab-$(date +%s)$$
export KUBECONFIG="$PWD/.cache/kube-$$"
export LAB_NAME=$COMPOSE_PROJECT_NAME
PGPASSWORD=$(openssl rand -hex 24)
SIGNING_KEY=$(openssl rand -hex 32)
export PGPASSWORD SIGNING_KEY
if [[ $mode == kind ]]; then
  for tool in docker kind kubectl helm; do command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 2; }; done
  trap 'kind delete cluster --name "$LAB_NAME"; rm -f "$KUBECONFIG"' EXIT
  kind create cluster --name "$LAB_NAME" --wait 120s
fi
docker build -f "${LAB_DOCKERFILE:-Dockerfile}" -t deploylab:local .
if [[ $mode == kind ]]; then
  kind load docker-image deploylab:local --name "$LAB_NAME"
  printf 'PGPASSWORD=%s\nSIGNING_KEY=%s\n' "$PGPASSWORD" "$SIGNING_KEY" |
    kubectl create secret generic lab-auth --from-env-file=/dev/stdin
  helm install deps infra --wait --timeout 6m
else
  trap 'docker compose down --volumes' EXIT
  docker compose up -d db proxy temporal
fi
pnpm exec tsx src/cli.ts run --mode "$mode"

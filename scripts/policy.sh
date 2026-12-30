#!/usr/bin/env bash
set -euo pipefail
mkdir -p .cache
helm lint cluster infra
for chart in infra cluster; do
 helm template lab "$chart" --set release=faulty > ".cache/$chart.yaml"
 kubeconform -strict -summary -kubernetes-version 1.34.0 ".cache/$chart.yaml"
 conftest test ".cache/$chart.yaml"
done

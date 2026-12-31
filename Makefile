SHELL := /bin/bash
.DEFAULT_GOAL := demo
CLI = pnpm exec tsx src/cli.ts
CANDIDATE ?= faulty
VALUES ?= fixtures/customer.yaml
SUITE ?= contracts/github-slack.yaml
ARGS = --candidate "$(CANDIDATE)" --values "$(VALUES)" --suite "$(SUITE)"

.PHONY: demo report test gate chart-diff cluster-demo compose-demo policy browser html install
install:
	pnpm install --frozen-lockfile

demo:
	$(CLI) run $(ARGS)
	$(MAKE) html

html:
	pnpm exec vite build --logLevel error
	cp dist/index.html reports/index.html
	@echo "Open reports/index.html"

report:
	@test -s reports/report.json || $(CLI) run $(ARGS)
	$(MAKE) html

gate:
	@code=0; $(CLI) run $(ARGS) --gate || code=$$?; \
	if [ $$code -lt 2 ]; then $(MAKE) html || exit 2; fi; exit $$code

chart-diff:
	@$(CLI) chart-diff --values "$(VALUES)"

test:
	@mkdir -p .cache
	@test -s reports/report.json || $(CLI) run
	pnpm exec tsc --noEmit
	pnpm exec vitest run

browser: demo
	@mkdir -p .cache
	pnpm exec tsx scripts/browser.ts

policy:
	bash scripts/policy.sh

cluster-demo:
	bash scripts/live.sh kind
	$(MAKE) html

compose-demo:
	bash scripts/live.sh compose
	$(MAKE) html

.PHONY: chart-render
chart-render:
	pnpm exec tsx scripts/render.ts "$(VALUES)"

.PHONY: sharelocal
sharelocal: report
	@code=0; pnpm exec tsx scripts/sharelocal.ts || code=$$?; \
	if [ $$code -lt 2 ] && [ -s reports/sharelocal.json ]; then $(MAKE) html || exit 2; fi; exit $$code

.PHONY: ecoroute
ecoroute:
	uv venv --allow-existing --python 3.12 .cache/eco-env
	uv pip install --python .cache/eco-env/bin/python -r integrations/ecoroute/requirements.txt
	@code=0; pnpm exec tsx scripts/ecoroute.ts || code=$$?; \
	if [ $$code -lt 2 ] && [ -s reports/ecoroute.json ]; then $(MAKE) report || exit 2; fi; exit $$code

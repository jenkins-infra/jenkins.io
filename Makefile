BUILD_DIR ?= build
OUTPUT_DIR ?= $(BUILD_DIR)/_site
VERSION ?= $(BUILD_NUMBER)-$(shell git rev-parse --short HEAD)
BRANCH ?= $(shell git rev-parse --abbrev-ref HEAD)
DOCKER_ORG ?= jenkinsciinfra
STAGING_DIR ?= $(BUILD_DIR)/staging
PREVIEW_PORT ?= 4242
STAGING_INDEXABLE ?= 0
LTS_SNAPSHOTS ?=
SITE_WORK_DIR ?= $(BUILD_DIR)/rendered
INDEXABLE ?= 1
BASELINE_DIR ?= $(BUILD_DIR)/legacy-site
ASSETS_DIR ?= $(BUILD_DIR)/vendor-assets/assets/bower
FONTS_DIR ?= $(BUILD_DIR)/vendor-assets/css/fonts

## Generate everything (default target)
all: fetch-reset
	$(MAKE) archive
## Download external dependencies and resources necessary to build the site.
prepare: scripts-permission fetch depends assets

## Runs a live-reloading development server on 127.0.0.1 at port 4242.
run: prepare
	$(MAKE) real_generate INDEXABLE=0 SITE_WORK_DIR="$(BUILD_DIR)/development" OUTPUT_DIR="$(BUILD_DIR)/development-site"
	PORT="$(PREVIEW_PORT)" LISTEN=true ./scripts/node node scripts/serve-site.mjs --watch "$(BUILD_DIR)/development-site" "$(BUILD_DIR)"

## Explicitly generate static website files.
generate: prepare
	$(MAKE) real_generate

real_generate:
	$(MAKE) site-build STAGING_DIR="$(SITE_WORK_DIR)" STAGING_INDEXABLE="$(INDEXABLE)"
	./scripts/node node scripts/assemble-site.mjs "$(SITE_WORK_DIR)" "$(OUTPUT_DIR)"

## Inventory a previously saved static site for comparison.
site-baseline: $(BUILD_DIR)/node
	@mkdir -p "$(STAGING_DIR)"
	./scripts/node node scripts/site-inventory.mjs "$(BASELINE_DIR)" > "$(STAGING_DIR)/baseline.json"

## Build isolated Antora and React artifacts without changing the published site.
site-build: $(BUILD_DIR)/node $(BUILD_DIR)/release-history.json
	./scripts/node node antora/build.mjs --build-dir "$(BUILD_DIR)" --output-dir "$(STAGING_DIR)/antora" $(if $(filter 1,$(STAGING_INDEXABLE)),--indexable) $(if $(LTS_SNAPSHOTS),--snapshots "$(LTS_SNAPSHOTS)")
	./scripts/node node scripts/generate-lts-nginx.mjs "$(STAGING_DIR)/antora/doc/lts/routes.json" "$(STAGING_DIR)/nginx"
	./scripts/node node website/build.mjs --build-dir "$(BUILD_DIR)" --output-dir "$(STAGING_DIR)/react" --legacy-origin local \
		--release-history "$(BUILD_DIR)/release-history.json" --lts-routes "$(STAGING_DIR)/antora/doc/lts/routes.json" \
		$(if $(filter 1,$(STAGING_INDEXABLE)),--indexable)

$(BUILD_DIR)/release-history.json: scripts/fetch-release-history.mjs | $(BUILD_DIR)/node
	./scripts/node node scripts/fetch-release-history.mjs "$@"

## Serve the assembled staging site.
site-preview: site-stage
	PORT="$(PREVIEW_PORT)" LISTEN=true ./scripts/node node scripts/serve-site.mjs --standalone "$(STAGING_DIR)/site"

## Assemble the isolated static site from both renderers.
site-stage: site-build
	./scripts/node node scripts/assemble-site.mjs "$(STAGING_DIR)"

## Check the generated site and preview routing.
site-check: site-stage
	./scripts/node node --test scripts/assemble-site.test.mjs scripts/asciidoctor-warnings.test.mjs scripts/code-copy.test.mjs scripts/fetch-external-resources.test.mjs scripts/lts-aliases.test.mjs scripts/serve-site.test.mjs website/*.test.mjs
	./scripts/node node antora/build.mjs --check-pins
	./scripts/node node antora/test-output.mjs "$(STAGING_DIR)/antora"
	./scripts/node node website/check.mjs "$(STAGING_DIR)/react"
	./scripts/node node scripts/check-site-output.mjs "$(STAGING_DIR)/site" "$(STAGING_INDEXABLE)"

## Compare generated URLs and assets with a saved site.
site-audit: site-stage
	./scripts/node node scripts/site-audit.mjs "$(BASELINE_DIR)" "$(STAGING_DIR)/site" > "$(STAGING_DIR)/audit.json"

## Build and verify an indexable release candidate without publishing it.
release-candidate: $(BUILD_DIR)/fetch
	$(MAKE) site-check STAGING_INDEXABLE=1 STAGING_DIR="$(BUILD_DIR)/release-candidate"

## Checks for broken links.
check-broken-links: generate
	bash -o pipefail -c './scripts/node node scripts/check-site-links.mjs "$$1" | tee "$$2"' -- "$(OUTPUT_DIR)" "$(BUILD_DIR)/check-broken-links.txt"

# Fetching and generating content from external sources
# NOTE: Fetch only runs once until flag is reset
fetch: $(BUILD_DIR)/fetch $(BUILD_DIR)/release-history.json

# Force fetching of resources.
fetch-reset:
	@rm -f "$(BUILD_DIR)/fetch" "$(BUILD_DIR)/release-history.json"

$(BUILD_DIR)/fetch: scripts/fetch-external-resources.mjs package-lock.json content/_tmp | $(BUILD_DIR)/node
	./scripts/node node scripts/fetch-external-resources.mjs
	@touch $(BUILD_DIR)/fetch

# Ensure scripts are marked +x
# chmod only runs on these scripts during fresh build or when one of these scripts changes.
scripts-permission: $(BUILD_DIR)/scripts-permission

$(BUILD_DIR)/scripts-permission: ./scripts/node | $(BUILD_DIR)
	chmod u+x $?
	@touch $(BUILD_DIR)/scripts-permission

## Build the Antora/React nginx image from the current checkout and pinned LTS sources.
docker_build: $(BUILD_DIR)/node
	@set -e; snapshots=$$(mktemp -d "$(BUILD_DIR)/lts-snapshots.XXXXXXXX"); \
		trap 'find "$$snapshots" -maxdepth 1 -type f -delete; rmdir "$$snapshots"' EXIT; \
		./scripts/node node antora/build.mjs --export-snapshots "$$snapshots"; \
		docker buildx build --load --build-context "lts-snapshots=$$snapshots" -t "$(DOCKER_ORG)/jenkinsio" .

docker_run:
	docker run -it --rm -p 4242:80 $(DOCKER_ORG)/jenkinsio

docker_push:
	docker push $(DOCKER_ORG)/jenkinsio

#-----------------------------------------------------#


# Handling dependencies
depends: $(BUILD_DIR)/node

# Update dependencies to latest within the allowed version ranges.
# When we update we also clean to ensure build output includes only dependencies.
update: clean
	$(MAKE) depends
	./scripts/node npm update

# When we pull dependencies, also pull docker image.
# Without this, images can get stale and out of sync from CI system.
# The bind-mounted node_modules can also be replaced by an install on another platform.
$(BUILD_DIR)/node: package.json package-lock.json scripts/node node_modules node-deps-check | $(BUILD_DIR)
	@if [ -n "$(filter-out node-deps-check,$?)" ] || \
		! ./scripts/node node --input-type=module -e 'await import("rolldown")' >/dev/null 2>&1; then \
		echo "Installing Node dependencies for the active runtime"; \
		./scripts/node pull && \
		./scripts/node npm ci --include=dev --include=optional && \
		./scripts/node node --input-type=module -e 'await import("rolldown")' && \
		touch "$@"; \
	fi

node-deps-check:

assets: $(BUILD_DIR)/node
	$(MAKE) stage-assets

stage-assets:
	@mkdir -p $(FONTS_DIR)
	@mkdir -p $(ASSETS_DIR)
	@find node_modules -type f \( -iname "*.eot" -o -iname "*.woff" -o -iname "*.ttf" \) \
		-not -path "node_modules/.cache/*" -exec cp {} "$(FONTS_DIR)" \;
	@for d in bootstrap jquery '@popperjs/core'; do \
		echo "Copying node_modules/$$d/dist/* into $(ASSETS_DIR)/$$d/"; \
		mkdir -p $(ASSETS_DIR)/$$d; \
		cp -R node_modules/$$d/dist/* $(ASSETS_DIR)/$$d/ ; \
	done;
	mkdir -p $(ASSETS_DIR)/anchor-js/
	cp node_modules/anchor-js/*.js $(ASSETS_DIR)/anchor-js/

#-----------------------------------------------------#


# Archive tasks
#-----------------------------------------------------#
## Generate and archive the configured site output.
archive: generate
	@mkdir -p "$(BUILD_DIR)/archives"
	@stage=$$(mktemp -d "$(BUILD_DIR)/archive.XXXXXXXX") && \
		trap 'rm -f "$$stage/jenkins.io-$(VERSION)" "$$stage/site.zip"; rmdir "$$stage"' EXIT && \
		ln -s "$(abspath $(OUTPUT_DIR))" "$$stage/jenkins.io-$(VERSION)" && \
		(cd "$$stage" && zip --quiet -r site.zip "jenkins.io-$(VERSION)" -x '*/.jenkins-site-output.json') && \
		mv "$$stage/site.zip" "$(BUILD_DIR)/archives/jenkins.io-$(VERSION).zip"
#-----------------------------------------------------#

## Check for typos.
check:
	scripts/check-hard-coded-URL-references
	scripts/check-typos
	scripts/check-filename

# Miscellaneous tasks
#-----------------------------------------------------#
# Build targets for directories.
$(sort $(BUILD_DIR) node_modules content/_tmp):
	mkdir -p $@

## Remove all build output and dependencies in preparation for a full rebuild, but leave any changed or untracked files alone.
clean:
	git clean -Xfd

## Show this help message.
help:
	@awk '/^##/{c=substr($$0,3);next}c&&/^[[:alpha:]][[:alnum:]_-]+:/{print substr($$1,1,index($$1,":")),c}1{c=0}' $(MAKEFILE_LIST) | column -s: -t | sort

#-----------------------------------------------------#

.PHONY: all archive assets stage-assets check check-broken-links clean depends \
		docker_build docker_run docker_push fetch fetch-reset generate prepare real_generate run update help \
		site-baseline site-build site-preview site-stage site-check site-audit release-candidate node-deps-check

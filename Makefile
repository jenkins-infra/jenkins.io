
BUILD_DIR ?= build
OUTPUT_DIR ?= $(BUILD_DIR)/_site
AWESTRUCT_CONFIG=--source-dir=content --output-dir=$(OUTPUT_DIR)
ASSETS_DIR ?= $(OUTPUT_DIR)/assets/bower
FONTS_DIR ?= $(OUTPUT_DIR)/css/fonts
VERSION ?= $(BUILD_NUMBER)-$(shell git rev-parse --short HEAD)
BRANCH ?= $(shell git rev-parse --abbrev-ref HEAD)
DOCKER_ORG ?= jenkinsciinfra
MIGRATION_DIR ?= $(BUILD_DIR)/migration
PREVIEW_PORT ?= 4242

## Generate everything (default target)
all: fetch-reset
	$(MAKE) archive
## Download external dependencies and resources necessary to build the site.
prepare: scripts-permission fetch depends assets

## Runs a live-reloading development server on 127.0.0.1 at port 4242.
run: prepare scripts/awestruct
	LISTEN=true ./scripts/awestruct --dev --bind 0.0.0.0 $(AWESTRUCT_CONFIG)

## Explicitly generate static website files.
generate: prepare scripts/awestruct
	$(MAKE) real_generate

real_generate:
	./scripts/awestruct --generate --verbose $(AWESTRUCT_CONFIG)

## Inventory the existing generated site for migration comparisons (run make first).
migration-baseline: $(BUILD_DIR)/node
	@mkdir -p "$(MIGRATION_DIR)"
	./scripts/node node scripts/site-inventory.mjs "$(OUTPUT_DIR)" > "$(MIGRATION_DIR)/baseline.json"

## Build isolated Antora and React artifacts without changing the published site.
migration-build: $(BUILD_DIR)/node $(BUILD_DIR)/release-history.json
	./scripts/node node antora/build.mjs --output-dir "$(MIGRATION_DIR)/antora"
	./scripts/node node website/build.mjs --build-dir "$(BUILD_DIR)" --output-dir "$(MIGRATION_DIR)/react" --legacy-origin local \
		--release-history "$(BUILD_DIR)/release-history.json" --lts-routes "$(MIGRATION_DIR)/antora/doc/lts/routes.json"

$(BUILD_DIR)/release-history.json: scripts/fetch-release-history.mjs | $(BUILD_DIR)/node
	./scripts/node node scripts/fetch-release-history.mjs "$@"

## Preview the migrated routes with the existing site as a fallback (run make first).
migration-preview: migration-build
	PORT="$(PREVIEW_PORT)" LISTEN=true ./scripts/node node scripts/migration-preview.mjs "$(OUTPUT_DIR)" "$(MIGRATION_DIR)"

## Check the migration artifacts and preview routing.
migration-check: migration-build
	./scripts/node node --test scripts/asciidoctor-warnings.test.mjs scripts/code-copy.test.mjs scripts/migration-preview.test.mjs website/projects.test.mjs website/releases.test.mjs website/security.test.mjs
	./scripts/node node antora/build.mjs --check-pins
	./scripts/node node antora/test-output.mjs "$(MIGRATION_DIR)/antora"
	./scripts/node node website/check.mjs "$(MIGRATION_DIR)/react"

## Report which legacy URLs and assets still have no same-path generated replacement.
migration-audit: migration-build
	./scripts/node node scripts/migration-audit.mjs "$(OUTPUT_DIR)" "$(MIGRATION_DIR)/react" "$(MIGRATION_DIR)/antora" > "$(MIGRATION_DIR)/audit.json"

## Checks for broken links.
check-broken-links: generate
	bash -o pipefail -c './scripts/check-broken-links | tee build/check-broken-links.txt'
	! grep BROKEN build/check-broken-links.txt

# Fetching and generating content from external sources
# NOTE: Fetch only runs once until flag is reset
fetch: $(BUILD_DIR)/fetch

# Force fetching of resources.
fetch-reset:
	@rm -f "$(BUILD_DIR)/fetch" "$(BUILD_DIR)/release-history.json"

$(BUILD_DIR)/fetch: $(BUILD_DIR)/ruby scripts/release.rss.rb scripts/fetch-external-resources content/_tmp | $(OUTPUT_DIR)
	./scripts/ruby bundle exec ./scripts/release.rss.rb 'https://updates.jenkins.io/release-history.json' > $(OUTPUT_DIR)/releases.rss
	./scripts/ruby bundle exec ./scripts/fetch-external-resources
	@touch $(BUILD_DIR)/fetch

# Ensure scripts are marked +x
# chmod only runs on these scripts during fresh build or when one of these scripts changes.
scripts-permission: $(BUILD_DIR)/scripts-permission

$(BUILD_DIR)/scripts-permission: ./scripts/ruby ./scripts/node ./scripts/awestruct ./scripts/release.rss.rb ./scripts/fetch-external-resources ./scripts/check-broken-links | $(OUTPUT_DIR)
	chmod u+x $?
	@touch $(BUILD_DIR)/scripts-permission

docker_build:
	docker build -t $(DOCKER_ORG)/jenkinsio .

docker_run:
	docker run -it --rm -p 4242:80 $(DOCKER_ORG)/jenkinsio

docker_push:
	docker push $(DOCKER_ORG)/jenkinsio

#-----------------------------------------------------#


# Handling dependencies
depends: $(BUILD_DIR)/ruby $(BUILD_DIR)/node

# Update dependencies to latest within the allowed version ranges.
# When we update we also clean to ensure build output includes only dependencies.
update: clean depends
	./scripts/ruby bundle update
	./scripts/node npm update

# When we pull dependencies, also pull docker image.
# Without this, images can get stale and out of sync from CI system.
# If the dev deletes vendor/gems independent of other changes, the build reinstalls it.
$(BUILD_DIR)/ruby: Gemfile Gemfile.lock scripts/ruby vendor/gems | $(OUTPUT_DIR)
	./scripts/ruby pull
	./scripts/ruby bundle config set --local path 'vendor/gems'
	./scripts/ruby bundle install
	@touch $(BUILD_DIR)/ruby

# When we pull dependencies, also pull docker image.
# Without this, images can get stale and out of sync from CI system.
# The bind-mounted node_modules can also be replaced by an install on another platform.
$(BUILD_DIR)/node: package.json package-lock.json scripts/node node_modules node-deps-check | $(OUTPUT_DIR)
	@if [ -n "$(filter-out node-deps-check,$?)" ] || \
		! ./scripts/node node --input-type=module -e 'await import("rolldown")' >/dev/null 2>&1; then \
		echo "Installing Node dependencies for the active runtime"; \
		./scripts/node pull && \
		./scripts/node npm ci --include=dev --include=optional && \
		./scripts/node node --input-type=module -e 'await import("rolldown")' && \
		touch "$@"; \
	fi

node-deps-check:

assets: $(BUILD_DIR)/assets

$(BUILD_DIR)/assets: $(BUILD_DIR)/node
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
	@touch $(BUILD_DIR)/assets

#-----------------------------------------------------#


# Archive tasks
#-----------------------------------------------------#
## Generate and archive the configured site output.
archive: generate
	@mkdir -p "$(BUILD_DIR)/archives"
	@stage=$$(mktemp -d "$(BUILD_DIR)/archive.XXXXXXXX") && \
		trap 'rm -f "$$stage/jenkins.io-$(VERSION)" "$$stage/site.zip"; rmdir "$$stage"' EXIT && \
		ln -s "$(abspath $(OUTPUT_DIR))" "$$stage/jenkins.io-$(VERSION)" && \
		(cd "$$stage" && zip --quiet -r site.zip "jenkins.io-$(VERSION)") && \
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
$(OUTPUT_DIR) node_modules vendor/gems content/_tmp:
	mkdir -p $@

## Remove all build output and dependencies in preparation for a full rebuild, but leave any changed or untracked files alone.
clean:
	git clean -Xfd

## Show this help message.
help:
	@awk '/^##/{c=substr($$0,3);next}c&&/^[[:alpha:]][[:alnum:]_-]+:/{print substr($$1,1,index($$1,":")),c}1{c=0}' $(MAKEFILE_LIST) | column -s: -t | sort

#-----------------------------------------------------#

.PHONY: all archive assets check check-broken-links clean depends \
		docker_build docker_run docker_push fetch fetch-reset generate prepare real_generate run update help \
		migration-baseline migration-build migration-preview migration-check migration-audit node-deps-check

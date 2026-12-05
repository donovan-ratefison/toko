.DEFAULT_GOAL := help
.PHONY: help install dev app icon-dev build test test-ts test-rust bench lint typecheck check showcase

help: ## Show the commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-10s %s\n", $$1, $$2}'

install: ## Install JavaScript dependencies
	pnpm install

dev: ## Browser build with the memory adapter (http://localhost:1420, add ?stress=500)
	pnpm dev

# On some Intel i915 GPUs, the GPU hangs in the WebKitGTK compositor and freezes the desktop.
# If it hangs again, use: make app WEBKIT_DISABLE_COMPOSITING_MODE=1 (CPU rendering).
export WEBKIT_DISABLE_DMABUF_RENDERER ?= 1

app: icon-dev ## Desktop app in dev mode (SQLite)
	pnpm tauri dev

icon-dev: ## Register the Toko icon for the dev app (Wayland shows the icon of the desktop entry named after the binary)
	install -Dm644 src-tauri/icons/icon.png $(HOME)/.local/share/icons/hicolor/512x512/apps/toko.png
	printf '[Desktop Entry]\nType=Application\nName=Toko\nIcon=toko\nExec=toko\nStartupWMClass=toko\nNoDisplay=true\n' > $(HOME)/.local/share/applications/toko.desktop
	# A new file date on the icon folder makes KDE drop its cached icon.
	touch $(HOME)/.local/share/icons/hicolor $(HOME)/.local/share/icons/hicolor/512x512/apps
	-kbuildsycoca6 --noincremental >/dev/null 2>&1

build: ## Desktop package (.deb only, no AppImage on this machine) in src-tauri/target/release/bundle
	pnpm tauri build --bundles deb

test: test-ts test-rust ## All tests

test-ts: ## Vitest
	pnpm test

test-rust: ## Rust tests (migration, FTS5)
	cd src-tauri && cargo test

showcase: ## Record the README videos with mock data into docs/showcase (needs ffmpeg)
	scripts/showcase.sh

bench: ## Search timing on 50,000 cards (release)
	cd src-tauri && cargo test --release --test migrations -- --ignored --nocapture

lint: ## ESLint
	pnpm lint

typecheck: ## TypeScript
	pnpm typecheck

check: typecheck lint test ## Typecheck, lint and all tests

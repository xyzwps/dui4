set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# Single entry point for repository commands
run example="p3_demo":
    cargo run -p dui4-widgets --example {{example}}

# Install JS dependencies (using the mirror configured in bunfig.toml)
install:
    bun install

# Remove all build artifacts so the next build starts from scratch
clean:
    cargo clean
    rm -rf npm/core/dist npm/solid/dist npm/ui/dist npm/fetch/dist npm/router/dist

# Build the TS surface to npm/core/dist
build-ts:
    bun node_modules/typescript/bin/tsc -p npm/core/tsconfig.json

# Build @dui4/solid to npm/solid/dist
build-ts-solid: build-ts
    bun node_modules/typescript/bin/tsc -p npm/solid/tsconfig.json

# Build @dui4/ui to npm/ui/dist
build-ts-ui: build-ts-solid
    bun node_modules/typescript/bin/tsc -p npm/ui/tsconfig.json
    bun npm/ui/scripts/build.ts

# Build @dui4/router to npm/router/dist
build-ts-router: build-ts-solid
    bun node_modules/typescript/bin/tsc -p npm/router/tsconfig.json
    bun npm/router/scripts/build.ts

# Check TS/JSON formatting and lint with Biome
lint:
    bunx biome check npm examples

# Format TS/JSON and apply safe Biome fixes
fmt:
    bunx biome check --write npm examples

# Build @dui4/fetch to npm/fetch/dist
build-ts-fetch:
    bun node_modules/typescript/bin/tsc -p npm/fetch/tsconfig.json

# Protocol codec tests for the TS side
test-ts:
    bun test npm/core/test

# Fetch package tests
test-fetch: build-ts-fetch
    bun test npm/fetch/test

# Solid binding tests
test-solid: build-ts-solid
    cd npm/solid && bun test --conditions=browser test

# UI component library tests
test-ui: build-ts-ui
    cd npm/ui && bun test --conditions=browser test

# Router tests
test-router: build-ts-router
    cd npm/router && bun test --conditions=browser test

# Bundle an example's JS and assets into target/bundles/<name>/
bundle name: build-ts-ui build-ts-fetch build-ts-router
    rm -rf "target/bundles/{{name}}"
    if [ -f "examples/{{name}}/index.tsx" ]; then bun npm/solid/scripts/bundle.ts examples/{{name}}/index.tsx target/bundles/{{name}}/index.js; elif [ -f "examples/{{name}}/index.ts" ]; then bun npm/solid/scripts/bundle.ts examples/{{name}}/index.ts target/bundles/{{name}}/index.js; else echo "No example found at examples/{{name}}" >&2; exit 1; fi

# Run an example from examples/ in development mode
e name: (bundle name)
    cd "examples/{{name}}" && cargo run --manifest-path ../../Cargo.toml -p dui4-qjs -- ../../target/bundles/{{name}}/index.js

# Package an example into a native executable with its assets next to it
pack example: (bundle example)
    cargo run --release -p dui4-qjs -- pack target/bundles/{{example}}/index.js target/{{example}}.exe

# Alias for packing an example
ec name: (pack name)

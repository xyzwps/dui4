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
    rm -rf npm/core/dist npm/solid/dist npm/ui/dist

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

# Protocol codec tests for the TS side
test-ts:
    bun test npm/core/test

# Solid binding tests
test-solid: build-ts-solid
    cd npm/solid && bun test --conditions=browser test

# UI component library tests
test-ui: build-ts-ui
    cd npm/ui && bun test --conditions=browser test

# Bundle an example's JS into target/bundles/<name>.js
bundle name: build-ts-ui
    if [ -f "examples/{{name}}/index.tsx" ]; then bun npm/solid/scripts/bundle.ts examples/{{name}}/index.tsx target/bundles/{{name}}.js; elif [ -f "examples/{{name}}/index.ts" ]; then bun npm/solid/scripts/bundle.ts examples/{{name}}/index.ts target/bundles/{{name}}.js; else echo "No example found at examples/{{name}}" >&2; exit 1; fi

# Run an example from examples/ in development mode
e name: (bundle name)
    cd "examples/{{name}}" && cargo run --manifest-path ../../Cargo.toml -p dui4-qjs -- ../../target/bundles/{{name}}.js

# Package an example into a single native executable (QuickJS runtime + embedded bundle)
pack example: (bundle example)
    cargo run --release -p dui4-qjs -- pack target/bundles/{{example}}.js target/{{example}}.exe

# Alias for packing an example
ec name: (pack name)

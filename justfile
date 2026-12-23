set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# Single entry point for repository commands
run example="p3_demo":
    cargo run -p nui-widgets --example {{example}}

# Install JS dependencies (using the mirror configured in bunfig.toml)
install:
    bun install

# Build the TS surface to npm/nui/dist
build-ts:
    bun node_modules/typescript/bin/tsc -p npm/nui/tsconfig.json

# Build @nui/solid to npm/solid/dist
build-ts-solid: build-ts
    bun node_modules/typescript/bin/tsc -p npm/solid/tsconfig.json

# Build the FFI dynamic library and place it in the platform package
build-ffi:
    cargo build -p nui-ffi
    cp target/debug/nui_ffi.dll npm/nui-win32-x64/nui_ffi.dll

# Protocol codec tests for the TS side
test-ts:
    bun test npm/nui/test

# Solid binding tests
test-solid: build-ts-solid
    cd npm/solid && bun test --conditions=browser test

# Run a TS example
run-ts example="ts-counter-no-tsx": build-ts
    bun examples/{{example}}/index.ts

# Run a Solid example
run-ts-solid example="ts-counter": build-ts-solid
    cd examples/{{example}} && bun --conditions=browser index.tsx

# Compile a TS example into a single exe
pack example="ts-counter-no-tsx": build-ts
    bun build --compile examples/{{example}}/index.ts --outfile target/{{example}}.exe

# Compile a Solid example into a single exe
pack-solid example="ts-counter": build-ts-solid
    bun npm/solid/scripts/pack.ts examples/{{example}}/index.tsx target/{{example}}.exe

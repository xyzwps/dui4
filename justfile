set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# Single entry point for repository commands
run example="p3_demo":
    cargo run -p nui-widgets --example {{example}}

# Install JS dependencies (using the mirror configured in bunfig.toml)
install:
    bun install

# Remove all build artifacts so the next build starts from scratch
clean:
    cargo clean
    rm -rf npm/nui/dist npm/solid/dist npm/ui/dist
    rm -f npm/nui-win32-x64/nui_ffi.dll

# Build the TS surface to npm/nui/dist
build-ts:
    bun node_modules/typescript/bin/tsc -p npm/nui/tsconfig.json

# Build @nui/solid to npm/solid/dist
build-ts-solid: build-ts
    bun node_modules/typescript/bin/tsc -p npm/solid/tsconfig.json

# Build @nui/ui to npm/ui/dist
build-ts-ui: build-ts-solid
    bun node_modules/typescript/bin/tsc -p npm/ui/tsconfig.json
    bun npm/ui/scripts/build.ts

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

# UI component library tests
test-ui: build-ts-ui
    cd npm/ui && bun test --conditions=browser test

# Run an example from examples/ in development mode
e name: build-ts-ui build-ffi
    if [ -f "examples/{{name}}/index.tsx" ]; then cd "examples/{{name}}" && bun --conditions=browser index.tsx; elif [ -f "examples/{{name}}/index.ts" ]; then bun "examples/{{name}}/index.ts"; else echo "No example found at examples/{{name}}" >&2; exit 1; fi

# Compile a TS example into a single exe
pack example="ts-counter-no-tsx": build-ts build-ffi
    bun build --compile examples/{{example}}/index.ts --outfile target/{{example}}.exe

# Compile a Solid example into a single exe
pack-solid example="ts-counter": build-ts-ui build-ffi
    bun npm/solid/scripts/pack.ts examples/{{example}}/index.tsx target/{{example}}.exe

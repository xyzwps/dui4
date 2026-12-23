set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# 仓库命令唯一入口
run example="p3_demo":
    cargo run -p nui-widgets --example {{example}}

# 安装 JS 依赖（按 bunfig.toml 的镜像）
install:
    bun install

# 编译 TS 面到 npm/nui/dist
build-ts:
    bun node_modules/typescript/bin/tsc -p npm/nui/tsconfig.json

# 编译 @nui/solid 到 npm/solid/dist
build-ts-solid: build-ts
    bun node_modules/typescript/bin/tsc -p npm/solid/tsconfig.json

# 构建 FFI 动态库并放进平台包
build-ffi:
    cargo build -p nui-ffi
    cp target/debug/nui_ffi.dll npm/nui-win32-x64/nui_ffi.dll

# TS 侧协议编解码测试
test-ts:
    bun test npm/nui/test

# Solid 绑定测试
test-solid: build-ts-solid
    cd npm/solid && bun test --conditions=browser test

# 跑 TS 例子
run-ts example="ts-counter-no-tsx": build-ts
    bun examples/{{example}}/index.ts

# 跑 Solid 例子
run-ts-solid example="ts-counter": build-ts-solid
    cd examples/{{example}} && bun --conditions=browser index.tsx

# 把 TS 例子打成单个 exe
pack example="ts-counter-no-tsx": build-ts
    bun build --compile examples/{{example}}/index.ts --outfile target/{{example}}.exe

# 把 Solid 例子打成单个 exe
pack-solid example="ts-counter": build-ts-solid
    bun npm/solid/scripts/pack.ts examples/{{example}}/index.tsx target/{{example}}.exe

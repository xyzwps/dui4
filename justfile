set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# 仓库命令唯一入口
run example="p3_demo":
    cargo run -p nui-widgets --example {{example}}

# 安装 JS 依赖（按 bunfig.toml 的镜像）
install:
    bun install

# 编译 TS 面到 js/nui/dist
build-ts:
    bun node_modules/typescript/bin/tsc -p js/nui/tsconfig.json

# 构建 FFI 动态库并放进平台包
build-ffi:
    cargo build -p nui-ffi
    cp target/debug/nui_ffi.dll js/nui-win32-x64/nui_ffi.dll

# TS 侧协议编解码测试
test-ts:
    bun test js/nui/test

# 跑 TS 例子
run-ts example="ts-counter": build-ts
    bun examples/{{example}}/index.ts

# 把 TS 例子打成单个 exe
pack example="ts-counter": build-ts
    bun build --compile examples/{{example}}/index.ts --outfile target/{{example}}.exe

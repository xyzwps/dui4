set windows-shell := ["C:/Program Files/Git/bin/bash.exe", "-c"]

# 仓库命令唯一入口
run example="p2_demo":
    cargo run -p nui-widgets --example {{example}}

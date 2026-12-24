// Embeds the dui4 icon resource into the executable so Explorer shows the brand icon
// for dev runs and for examples packed by `dui4-qjs pack` (which copies this binary).

#[cfg(windows)]
fn main() {
    println!("cargo:rerun-if-changed=dui4.ico");
    winresource::WindowsResource::new()
        .set_icon("dui4.ico")
        .compile()
        .expect("compile dui4 icon resource");
}

#[cfg(not(windows))]
fn main() {}

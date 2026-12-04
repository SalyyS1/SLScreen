use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=bin/wgc-capture.exe");
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let src_bin = manifest_dir.join("bin").join("wgc-capture.exe");
    let dst_bin = out_dir.join("wgc-capture.bin");

    if src_bin.is_file() {
        fs::copy(&src_bin, &dst_bin).expect("copy wgc-capture.exe into OUT_DIR");
        println!("cargo:rustc-env=SLSCREEN_HAS_WGC_BIN=1");
    } else {
        fs::write(&dst_bin, []).expect("write empty placeholder wgc-capture.bin");
        println!("cargo:rustc-env=SLSCREEN_HAS_WGC_BIN=0");
    }

    tauri_build::build();
}

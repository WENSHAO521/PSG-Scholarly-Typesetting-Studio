#!/bin/sh
# Rebuilds src/typeset/engine. Needs Rust with the wasm32-unknown-unknown target, wasm-bindgen-cli 0.2.132
# and wasm-opt from Binaryen. Takes about ten minutes.
set -eu
cd "$(dirname "$0")"
out=../src/typeset/engine
cargo build --release --locked --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir "$out" target/wasm32-unknown-unknown/release/typst_engine.wasm
rm -f "$out/typst_engine_bg.wasm.d.ts"
# Only features every supported browser has.
wasm-opt -Os --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int --enable-sign-ext \
  --enable-mutable-globals --enable-reference-types --enable-multivalue --enable-call-indirect-overlong \
  --strip-debug --strip-producers "$out/typst_engine_bg.wasm" -o "$out/typst_engine_bg.wasm"

#!/usr/bin/env bash
# Builds the Android app as Zobel: `pnpm android:build` with Zobel's application ID and name.
# Takes the same arguments, e.g.:
#
#   scripts/zobel/android-build.sh --version 0.1.0 --target aarch64   # or x86_64
#
# One target per run. The APK lands in src-tauri/gen/android/app/build/outputs/apk/<flavor>/release/
# (arm64 or x86_64). It is signed
# when src-tauri/gen/android/keystore.properties exists (see docs/zobel.md).
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

init_dir="${GRADLE_USER_HOME:-$HOME/.gradle}/init.d"
init_script="$init_dir/zobel-android.init.gradle"
mkdir -p "$init_dir"
cp scripts/zobel/android/zobel.init.gradle "$init_script"
trap 'rm -f "$init_script"' EXIT

# The one target this builds (the CMake settings below hold for one ABI only).
target=aarch64
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  case "${args[i]}" in
    --target | -t) target="${args[i + 1]:-}" ;;
    --target=*) target="${args[i]#--target=}" ;;
  esac
done

# whisper.cpp (plugins/tauri-plugin-zobel-ai) is C++ built with CMake, which the cmake crate
# runs without Android's toolchain file: these tell CMake's own Android support which NDK,
# ABI and API level to use. The bindings come prebuilt with whisper-rs; generating them
# would read the host's headers. The arm architecture enables the dot product and half
# precision instructions phones have had since about 2018 (the plugin turns older ones away).
# On x86_64 (emulators, Chromebooks, Waydroid) the plugin turns Whisper away altogether.
case "$target" in
  aarch64)
    abi=arm64-v8a
    export GGML_CPU_ARM_ARCH="${GGML_CPU_ARM_ARCH:-armv8.2-a+dotprod+fp16}"
    ;;
  x86_64)
    abi=x86_64
    # Not the build machine's own instructions (-march=native), which a device may lack.
    export GGML_NATIVE=OFF
    ;;
  *) echo "Zobel builds Android for aarch64 and x86_64, not $target" >&2; exit 1 ;;
esac
ndk_version="$(sed -n 's/^ANDROID_NDK_VERSION = "\(.*\)"$/\1/p' .mise/config.toml)"
export CMAKE_ANDROID_NDK="${ANDROID_NDK_HOME:-${NDK_HOME:-${ANDROID_HOME:-}/ndk/$ndk_version}}"
export CMAKE_ANDROID_ARCH_ABI="$abi"
export CMAKE_SYSTEM_VERSION="${CMAKE_SYSTEM_VERSION:-24}"
export WHISPER_DONT_GENERATE_BINDINGS=1
command -v cmake > /dev/null || { echo "cmake is needed for whisper.cpp" >&2; exit 1; }

ZOBEL_ANDROID=1 pnpm android:build "$@"

//! What the device offers: memory for a model and cores to run it on.

use serde::Serialize;

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Memory {
    pub(crate) total_bytes: u64,
    pub(crate) available_bytes: u64,
}

/// Reads `/proc/meminfo`, which Linux and Android both have. `MemAvailable` is what the
/// kernel could hand out without swapping, caches included, which is the honest answer to
/// "would this model fit".
#[must_use]
pub(crate) fn memory() -> Option<Memory> {
    let text = std::fs::read_to_string("/proc/meminfo").ok()?;
    parse_meminfo(&text)
}

fn parse_meminfo(text: &str) -> Option<Memory> {
    let field = |name: &str| {
        text.lines().find_map(|line| {
            let rest = line.strip_prefix(name)?.strip_prefix(':')?;
            let kib = rest.trim().strip_suffix("kB")?.trim().parse::<u64>().ok()?;
            Some(kib * 1024)
        })
    };
    Some(Memory {
        total_bytes: field("MemTotal")?,
        available_bytes: field("MemAvailable")?,
    })
}

/// Threads for Whisper. Phones mix fast and slow cores, and a thread on a slow core holds
/// back every step of the fast ones, so only the cores whose top clock is near the fastest
/// count. More than four rarely pays off on a phone and costs battery.
#[must_use]
pub(crate) fn whisper_threads() -> usize {
    let all = std::thread::available_parallelism().map_or(2, std::num::NonZero::get);
    let fast = fast_cores().unwrap_or(all);
    let limit = if cfg!(target_os = "android") { 4 } else { 8 };
    fast.clamp(1, limit)
}

fn fast_cores() -> Option<usize> {
    let mut clocks = Vec::new();
    for cpu in 0..64 {
        let path = format!("/sys/devices/system/cpu/cpu{cpu}/cpufreq/cpuinfo_max_freq");
        match std::fs::read_to_string(path) {
            Ok(text) => clocks.push(text.trim().parse::<u64>().ok()?),
            Err(_) if cpu == 0 => return None,
            Err(_) => break,
        }
    }
    count_fast(&clocks)
}

fn count_fast(clocks: &[u64]) -> Option<usize> {
    let top = *clocks.iter().max()?;
    Some(
        clocks
            .iter()
            .filter(|&&clock| clock * 10 >= top * 7)
            .count(),
    )
}

/// Why Whisper cannot run here, if it cannot. The Android build of whisper.cpp uses the
/// dot product and half precision instructions of ARMv8.2 (phones from about 2018 on);
/// an older core would crash on them, so it is turned away here instead.
#[must_use]
pub(crate) fn whisper_unsupported() -> Option<&'static str> {
    #[cfg(all(target_os = "android", target_arch = "aarch64"))]
    {
        if !std::arch::is_aarch64_feature_detected!("dotprod")
            || !std::arch::is_aarch64_feature_detected!("fp16")
        {
            return Some("cpu");
        }
    }
    // Whisper is built for ARM only on Android (scripts/zobel/android-build.sh).
    if cfg!(all(target_os = "android", not(target_arch = "aarch64"))) {
        return Some("cpu");
    }
    // The desktop app's whisper.cpp is built for a baseline rather than the build machine
    // (scripts/zobel/desktop-build.mjs): AVX2 and FMA on x86, ARMv8.2 on ARM except Macs.
    #[cfg(all(not(target_os = "android"), target_arch = "x86_64"))]
    {
        if !std::arch::is_x86_feature_detected!("avx2")
            || !std::arch::is_x86_feature_detected!("fma")
            || !std::arch::is_x86_feature_detected!("f16c")
        {
            return Some("cpu");
        }
    }
    #[cfg(all(
        not(target_os = "android"),
        not(target_os = "macos"),
        target_arch = "aarch64"
    ))]
    {
        if !std::arch::is_aarch64_feature_detected!("dotprod")
            || !std::arch::is_aarch64_feature_detected!("fp16")
        {
            return Some("cpu");
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_meminfo() {
        let text = "MemTotal:        7864320 kB\nMemFree:          123456 kB\nMemAvailable:    3145728 kB\n";
        let memory = parse_meminfo(text).unwrap();
        assert_eq!(memory.total_bytes, 7_864_320 * 1024);
        assert_eq!(memory.available_bytes, 3_145_728 * 1024);
    }

    #[test]
    fn meminfo_without_available_is_unknown() {
        assert!(parse_meminfo("MemTotal: 100 kB\n").is_none());
    }

    #[test]
    fn counts_the_fast_cores_of_a_phone() {
        // Four slow, three middle and one prime core.
        let clocks = [
            1_800_000, 1_800_000, 1_800_000, 1_800_000, 2_800_000, 2_800_000, 2_800_000, 3_300_000,
        ];
        assert_eq!(count_fast(&clocks), Some(4));
        assert_eq!(count_fast(&[2_000_000; 8]), Some(8));
        assert_eq!(count_fast(&[]), None);
    }
}

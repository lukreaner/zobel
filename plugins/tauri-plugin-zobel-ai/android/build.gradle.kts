import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.lukreaner.zobel.ai"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlin {
        compilerOptions {
            jvmTarget = JvmTarget.JVM_17
        }
    }
    // whisper.cpp is C++, and its Rust bindings link the NDK's shared C++ runtime, which no
    // other part of the app ships. It is copied from the NDK the app is built with.
    // A plain directory: the source set API takes no providers.
    sourceSets["main"].jniLibs.srcDir(layout.buildDirectory.get().asFile.resolve("zobel-cxx"))
}

val ndkDir = providers.environmentVariable("ANDROID_NDK_HOME")
    .orElse(providers.environmentVariable("NDK_HOME"))
val abis = mapOf(
    "arm64-v8a" to "aarch64-linux-android",
    "armeabi-v7a" to "arm-linux-androideabi",
    "x86_64" to "x86_64-linux-android",
    "x86" to "i686-linux-android",
)

val copyCxxRuntime by tasks.registering(Copy::class) {
    val ndk = ndkDir.orNull ?: throw GradleException("Zobel AI: set ANDROID_NDK_HOME to copy libc++_shared.so")
    val sysroot = file(ndk).resolve("toolchains/llvm/prebuilt").listFiles()?.firstOrNull()?.resolve("sysroot/usr/lib")
        ?: throw GradleException("Zobel AI: no NDK toolchain under $ndk")
    abis.forEach { (abi, triple) ->
        from(sysroot.resolve("$triple/libc++_shared.so")) { into(abi) }
    }
    into(layout.buildDirectory.dir("zobel-cxx"))
}

tasks.named("preBuild") { dependsOn(copyCxxRuntime) }

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation(project(":tauri-android"))
}

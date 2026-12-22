plugins {
    alias(libs.plugins.kotlinMultiplatform)
    alias(libs.plugins.composeMultiplatform)
    alias(libs.plugins.composeCompiler)
    alias(libs.plugins.androidApplication)
}

val appVersion = "4.3.0"

kotlin {
    androidTarget()
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            implementation(project(":shared"))
            implementation(compose.runtime)
            implementation(compose.foundation)
            implementation(compose.material3)
            implementation(compose.ui)
            implementation(compose.components.resources)
            implementation(libs.material.icons)
        }
        androidMain.dependencies {
            implementation(libs.androidx.activity.compose)
        }
        val desktopMain by getting
        desktopMain.dependencies {
            implementation(compose.desktop.currentOs)
        }
    }
}

compose.resources { packageOfResClass = "com.nulljosh.talli.res" }

android {
    namespace = "com.nulljosh.talli"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.nulljosh.talli.android"
        minSdk = 26
        targetSdk = 36
        versionCode = 40200
        versionName = appVersion
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures { buildConfig = true }
    // This lint is older than our Kotlin and only prints errors about it.
    lint { checkReleaseBuilds = false }
    sourceSets["debug"].manifest.srcFile("src/debug/AndroidManifest.xml")

    // The key lives in the repo's secrets and on Joshua's Mac, never in git.
    val keyFile = System.getenv("TALLI_KEY_FILE")
    if (!keyFile.isNullOrEmpty()) {
        signingConfigs.create("release") {
            storeFile = file(keyFile)
            storeType = "pkcs12"
            storePassword = System.getenv("TALLI_KEY_PASSWORD")
            keyAlias = "talli"
            keyPassword = System.getenv("TALLI_KEY_PASSWORD")
        }
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("release")
    }
}

compose.desktop {
    application {
        mainClass = "com.nulljosh.talli.MainKt"
        nativeDistributions {
            targetFormats(
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Msi,
                org.jetbrains.compose.desktop.application.dsl.TargetFormat.Deb,
            )
            packageName = "Talli"
            packageVersion = appVersion
            description = "See your next BC assistance cheque."
            vendor = "Jaybulb"
            linux {
                packageName = "talli"
                debMaintainer = "info@jaybulb.com"
                menuGroup = "Office"
                appCategory = "misc"
                shortcut = true
                iconFile.set(project.file("icon.png"))
            }
            windows {
                menu = true
                shortcut = true
            }
        }
    }
}

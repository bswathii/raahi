import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val localProperties = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use(::load)
}

// Emulator reaches the host's localhost via 10.0.2.2. Override with -PRAAHI_BACKEND_URL=... or in
// android/local.properties: one URL, or several comma-separated, tried in order at each ride start
// (scripts/phone.ps1 passes the laptop's Wi-Fi address, adb reverse and the tunnel).
val backendUrl: String = providers.gradleProperty("RAAHI_BACKEND_URL").orNull
    ?: localProperties.getProperty("RAAHI_BACKEND_URL")
    ?: "http://10.0.2.2:3000"

// Release builds talk to one hosted backend (render.yaml). Override in android/local.properties.
val releaseBackendUrl: String = providers.gradleProperty("RAAHI_RELEASE_BACKEND_URL").orNull
    ?: localProperties.getProperty("RAAHI_RELEASE_BACKEND_URL")
    ?: "https://raahi-backend.onrender.com"

// The hosted backend's APP_KEY (public mode). A speed bump, not a secret: it ships in the APK. Kept
// out of git in android/local.properties (or the RAAHI_APP_KEY environment variable).
val appKey: String = localProperties.getProperty("RAAHI_APP_KEY") ?: System.getenv("RAAHI_APP_KEY").orEmpty()

// Release signing: the keystore lives outside the repo; path and passwords come from
// android/local.properties or the environment, never from git. Without them the release is unsigned.
fun signingValue(name: String): String? = localProperties.getProperty(name) ?: System.getenv(name)
val releaseKeystore = signingValue("RAAHI_KEYSTORE")?.let(::file)?.takeIf { it.exists() }

// Debug builds: the seeded order's customer number for SMS/call tests, kept out of git in
// android/local.properties. Digits and + only.
val testCustomerPhone: String = localProperties.getProperty("RAAHI_TEST_CUSTOMER_PHONE").orEmpty()
    .filter { it.isDigit() || it == '+' }

android {
    namespace = "app.raahi"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.raahi"
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "1.1.0"

        buildConfigField("String", "APP_KEY", "\"$appKey\"")
        buildConfigField("String", "AGORA_APP_ID", "\"${System.getenv("AGORA_APP_ID") ?: ""}\"")
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = signingValue("RAAHI_KEYSTORE_PASSWORD")
                keyAlias = signingValue("RAAHI_KEY_ALIAS") ?: "raahi"
                keyPassword = signingValue("RAAHI_KEY_PASSWORD") ?: signingValue("RAAHI_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            buildConfigField("String", "BACKEND_URL", "\"${backendUrl.trimEnd('/')}\"")
            buildConfigField("String", "TEST_CUSTOMER_PHONE", "\"$testCustomerPhone\"")
        }
        release {
            buildConfigField("String", "BACKEND_URL", "\"${releaseBackendUrl.trimEnd('/')}\"")
            buildConfigField("String", "TEST_CUSTOMER_PHONE", "\"\"")
            signingConfigs.findByName("release")?.let { signingConfig = it }
            // Phones only: the emulator ABIs (x86, x86_64) stay in debug builds.
            ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
            // R8 stays off for debug simplicity with ML Kit native libraries.
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    implementation(libs.mlkit.text.devanagari)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.view)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    debugImplementation(libs.androidx.compose.ui.tooling)
    testImplementation(libs.junit)
}

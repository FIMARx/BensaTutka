# BensaTutka Android + Android Auto App

Native Kotlin Android companion app (`fi.bensatutka.app`) wrapping [bensatutka.fi](https://bensatutka.fi) with:

- **Native Android Auto** (`androidx.car.app` POI / Fueling & EV Charging): shows the 6 cheapest nearby fuel or EV charging stations on the car head unit (`PlaceListMapTemplate`), switches between `95E10`, `98E5`, `Diesel`, `EV DC`, and `EV AC`, and hands off turn-by-turn navigation directly to Google Maps or Waze (`CarContext.ACTION_NAVIGATE`).
- **Native Home-Screen Widget**: shows the cheapest nearby station within 15 km, lets you tap the fuel pill to cycle grades, refreshes live prices, and opens the station directly in BensaTutka.
- **Full Mobile Experience**: edge-to-edge WebView with GPS, camera (pylon OCR), microphone (voice price reporting), file picker (CSV import), offline retry view, and `https://bensatutka.fi` App Links support.

## Building locally

Requires Android SDK Platform 35 and JDK 17+ (Gradle downloads a JDK 17 toolchain automatically if needed).

```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

Debug APK output: `android/app/build/outputs/apk/debug/app-debug.apk`.

## Testing Android Auto on desktop

1. Install the **Android Auto Desktop Head Unit (DHU)** from Android SDK Manager (`extras;google;auto`).
2. Enable Developer Mode in Android Auto on your Android phone, start the head unit server, and forward port `5277` via `adb forward tcp:5277 tcp:5277`.
3. Install `app-debug.apk` (`adb install -r app/build/outputs/apk/debug/app-debug.apk`) and launch `desktop-head-unit`.

## Releasing to Google Play

1. Create a release keystore locally (never commit `.jks` or `.keystore` files to Git).
2. Configure signing in `android/app/build.gradle.kts` via environment variables and build the Play App Bundle:
   ```bash
   ./gradlew bundleRelease
   ```
3. Upload `app-release.aab` to Google Play Console (one-time \$25 developer registration) and opt into the **Android Auto** release track under *Release → Setup → Advanced settings → Form factors*.
4. Add your Play App Signing SHA-256 fingerprint to `public/.well-known/assetlinks.json` so `https://bensatutka.fi` links open seamlessly inside the installed app.

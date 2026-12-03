#!/usr/bin/env bash
# Builds MelodyMaker.apk without Gradle, using the Android SDK command-line tools.
# Ubuntu/Debian: sudo apt install android-sdk-platform-23 aapt apksigner zipalign dalvik-exchange default-jdk
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_SDK:-/usr/lib/android-sdk}
JAR=$(ls "$SDK"/platforms/*/android.jar | tail -1)
DX=$(command -v dx || command -v dalvik-exchange)
rm -rf build && mkdir -p build/gen build/classes build/dex
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$JAR"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java') 2>&1 | grep -v '^warning' || true
"$DX" --dex --output=build/dex/classes.dex build/classes
aapt package -f -0 arsc -M AndroidManifest.xml -S res -A assets -I "$JAR" -F build/unsigned.apk
(cd build/dex && aapt add ../unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
KS=${KEYSTORE:-debug.keystore}
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias melodymaker \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Melody Maker,O=Personal,C=US" >/dev/null 2>&1
apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out MelodyMaker.apk build/aligned.apk
apksigner verify -v MelodyMaker.apk | head -4
ls -la MelodyMaker.apk

#!/usr/bin/env bash
# Builds the Update Night Android app (release APK) inside the toolchain image
# of apps/native/android-build/Dockerfile. No Expo cloud, no account.
#
#   docker build -t un-android:1 apps/native/android-build
#   docker run --rm -v "$PWD":/src -w /src -v un-android-home:/home/builder \
#     -e HOME=/home/builder --user "$(id -u):$(id -g)" \
#     un-android:1 bash apps/native/android-build/build.sh
#
# Output: apps/native/android/app/build/outputs/apk/release/app-release.apk,
# signed with the key in ANDROID_KEYSTORE when that file exists (alias
# ANDROID_KEY_ALIAS, password in ANDROID_KEYSTORE_PASSWORD), else with the
# debug key of the Expo template. The key never goes into the repo.
set -euo pipefail

: "${EXPO_PUBLIC_SERVER_URL:=https://api.updatenight.com}"
: "${EXPO_PUBLIC_SITE_URL:=https://updatenight.com}"
: "${ANDROID_ABIS:=arm64-v8a,x86_64}"
export EXPO_PUBLIC_SERVER_URL EXPO_PUBLIC_SITE_URL
export EXPO_PUBLIC_TURNSTILE_SITE_KEY="${EXPO_PUBLIC_TURNSTILE_SITE_KEY:-}"
export CI=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production

bun install --frozen-lockfile
echo "INSTALL_OK"

cd apps/native
bunx expo prebuild --platform android --clean --no-install
echo "PREBUILD_OK"

cd android
# The template's 2 GB heap is too small for two ABIs of React Native 0.83.
sed -i 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8/' gradle.properties
./gradlew --no-daemon assembleRelease -PreactNativeArchitectures="$ANDROID_ABIS"
echo "GRADLE_OK"

apk=app/build/outputs/apk/release/app-release.apk
if [ -n "${ANDROID_KEYSTORE:-}" ] && [ -f "$ANDROID_KEYSTORE" ]; then
	build_tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
	"$build_tools/apksigner" sign --ks "$ANDROID_KEYSTORE" \
		--ks-key-alias "${ANDROID_KEY_ALIAS:-updatenight}" \
		--ks-pass env:ANDROID_KEYSTORE_PASSWORD \
		--key-pass env:ANDROID_KEYSTORE_PASSWORD \
		--out app/build/outputs/apk/release/updatenight-release.apk "$apk"
	"$build_tools/apksigner" verify --print-certs \
		app/build/outputs/apk/release/updatenight-release.apk | head -3
	echo "SIGN_OK"
fi
ls -la app/build/outputs/apk/release/

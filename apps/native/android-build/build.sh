#!/usr/bin/env bash
# Builds the Update Night Android app (release APK and AAB) inside the toolchain image
# of apps/native/android-build/Dockerfile. No Expo cloud, no account.
#
#   docker build -t un-android:1 apps/native/android-build
#   docker run --rm -v "$PWD":/src -w /src -v un-android-home:/home/builder \
#     -e HOME=/home/builder --user "$(id -u):$(id -g)" \
#     un-android:1 bash apps/native/android-build/build.sh
#
# Output: app-release.apk (outputs/apk/release) and app-release.aab
# (outputs/bundle/release) under apps/native/android/app/build,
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

# With a key, Gradle signs the APK and the AAB with it (the Android Studio
# "injected signing" properties, passed as environment so the password is in
# no command line). Without one the template's debug key signs them.
signed=0
if [ -n "${ANDROID_KEYSTORE:-}" ] && [ -f "$ANDROID_KEYSTORE" ]; then
	signed=1
	export "ORG_GRADLE_PROJECT_android.injected.signing.store.file=$ANDROID_KEYSTORE"
	export "ORG_GRADLE_PROJECT_android.injected.signing.store.password=$ANDROID_KEYSTORE_PASSWORD"
	export "ORG_GRADLE_PROJECT_android.injected.signing.key.alias=${ANDROID_KEY_ALIAS:-updatenight}"
	export "ORG_GRADLE_PROJECT_android.injected.signing.key.password=$ANDROID_KEYSTORE_PASSWORD"
fi
./gradlew --no-daemon assembleRelease bundleRelease -PreactNativeArchitectures="$ANDROID_ABIS"
echo "GRADLE_OK"

apk=app/build/outputs/apk/release/app-release.apk
aab=app/build/outputs/bundle/release/app-release.aab
build_tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$build_tools/apksigner" verify --print-certs "$apk" | grep -E "certificate (DN|SHA-256)"
jarsigner -verify "$aab" | tail -1
if [ "$signed" = 1 ]; then
	echo "SIGN_OK"
fi
ls -la app/build/outputs/apk/release/ app/build/outputs/bundle/release/

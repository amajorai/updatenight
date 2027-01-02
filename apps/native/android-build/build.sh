#!/usr/bin/env bash
# Builds the Update Night Android app (release APK and Play bundle AAB) inside
# the toolchain image of apps/native/android-build/Dockerfile. No Expo cloud,
# no store account, nothing is uploaded.
#
#   docker build -t un-android:1 apps/native/android-build
#   docker run --rm -v "$PWD":/src -w /src -v un-android-home:/home/builder \
#     -e HOME=/home/builder --user "$(id -u):$(id -g)" \
#     un-android:1 bash apps/native/android-build/build.sh
#
# Output under apps/native/android/app/build/outputs:
#   apk/release/app-release.apk     (install on a phone)
#   bundle/release/app-release.aab  (Play Console upload)
#
# Signing: with ANDROID_KEYSTORE pointing at a keystore file, Gradle signs both
# with it (ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS default "updatenight",
# ANDROID_KEY_PASSWORD default the store password). For Play this is the upload
# key. Without it the debug key of the Expo template signs them, which Play
# refuses. The key and its passwords never go into the repo or a command line.
#
# ANDROID_WALK=1 makes the test build of walk.sh instead: it only knows an API
# on the same machine, may speak plain http to it, and gives no Play bundle.
set -euo pipefail

if [ "${ANDROID_WALK:-}" = 1 ]; then
	EXPO_PUBLIC_SERVER_URL=http://localhost:3000
	EXPO_PUBLIC_SITE_URL=http://localhost:3001
	# Cloudflare's published test key: its check always passes.
	EXPO_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
	ANDROID_ABIS=x86_64
	ANDROID_KEYSTORE=""
fi
: "${EXPO_PUBLIC_SERVER_URL:=https://api.updatenight.com}"
: "${EXPO_PUBLIC_SITE_URL:=https://updatenight.com}"
: "${ANDROID_ABIS:=arm64-v8a,x86_64}"
export EXPO_PUBLIC_SERVER_URL EXPO_PUBLIC_SITE_URL
export EXPO_PUBLIC_TURNSTILE_SITE_KEY="${EXPO_PUBLIC_TURNSTILE_SITE_KEY:-}"
export CI=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production

signed=0
if [ -n "${ANDROID_KEYSTORE:-}" ]; then
	if [ ! -f "$ANDROID_KEYSTORE" ]; then
		echo "ANDROID_KEYSTORE is set but the file is missing" >&2
		exit 2
	fi
	if [ -z "${ANDROID_KEYSTORE_PASSWORD:-}" ]; then
		echo "ANDROID_KEYSTORE_PASSWORD is empty" >&2
		exit 2
	fi
	ANDROID_KEYSTORE=$(realpath "$ANDROID_KEYSTORE")
	export ANDROID_KEYSTORE
	signed=1
fi

bun install --frozen-lockfile
echo "INSTALL_OK"

cd apps/native
bun x expo prebuild --platform android --clean --no-install
echo "PREBUILD_OK"

cd android
# The template's 2 GB heap is too small for two ABIs of React Native 0.83.
sed -i 's/^org.gradle.jvmargs=.*/org.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8/' gradle.properties
tasks=(assembleRelease bundleRelease)
if [ "${ANDROID_WALK:-}" = 1 ]; then
	tasks=(assembleRelease)
	manifest=app/src/main/AndroidManifest.xml
	sed -i -E 's/ android:usesCleartextTraffic="[^"]*"//; s/<application /<application android:usesCleartextTraffic="true" /' "$manifest"
	grep -q 'usesCleartextTraffic="true"' "$manifest"
fi

# Gradle reads ORG_GRADLE_PROJECT_<name> as the project property <name>. The
# Android "injected signing" names contain dots, which a shell cannot export,
# so node starts Gradle with them in its environment (never in argv). gradlew
# runs under bash: dash (/bin/sh here) drops such names before Java starts.
SIGN_RELEASE=$signed node -e '
const { spawnSync } = require("node:child_process");
const env = { ...process.env };
delete env.SIGN_RELEASE;
if (process.env.SIGN_RELEASE === "1") {
	const p = "ORG_GRADLE_PROJECT_android.injected.signing.";
	env[`${p}store.file`] = env.ANDROID_KEYSTORE;
	env[`${p}store.password`] = env.ANDROID_KEYSTORE_PASSWORD;
	env[`${p}key.alias`] = env.ANDROID_KEY_ALIAS || "updatenight";
	env[`${p}key.password`] = env.ANDROID_KEY_PASSWORD || env.ANDROID_KEYSTORE_PASSWORD;
}
const r = spawnSync("bash", ["./gradlew", ...process.argv.slice(1)], { stdio: "inherit", env });
process.exit(r.status ?? 1);
' -- --no-daemon "${tasks[@]}" -PreactNativeArchitectures="$ANDROID_ABIS"
echo "GRADLE_OK"

apk=app/build/outputs/apk/release/app-release.apk
aab=app/build/outputs/bundle/release/app-release.aab
build_tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$build_tools/apksigner" verify --print-certs "$apk" | grep -E "certificate (DN|SHA-256)"
if [ "${ANDROID_WALK:-}" = 1 ]; then
	echo "SIGN_OK debug key, test build for walk.sh"
	exit 0
fi
jarsigner -verify "$aab" | tail -1
if [ "$signed" = 1 ]; then
	echo "SIGN_OK release key"
else
	echo "SIGN_OK debug key (not accepted by Play; set ANDROID_KEYSTORE for the upload key)"
fi
ls -la app/build/outputs/apk/release/ app/build/outputs/bundle/release/

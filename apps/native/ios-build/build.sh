#!/usr/bin/env bash
# Builds the Update Night iPhone app for the simulator on a Mac (Xcode 26.2 or
# newer, CocoaPods, Bun), starts it twice and takes two pictures. No certificate,
# no Apple or Expo account, nothing is uploaded. .github/workflows/ios.yml runs it.
#
#   bash apps/native/ios-build/build.sh
#
# Output under apps/native/ios/build/out:
#   UpdateNight-simulator.zip   (unzip, then: xcrun simctl install booted *.app)
#   home-light.png, home-dark.png
set -euo pipefail

: "${EXPO_PUBLIC_SERVER_URL:=https://api.updatenight.com}"
: "${EXPO_PUBLIC_SITE_URL:=https://updatenight.com}"
export EXPO_PUBLIC_SERVER_URL EXPO_PUBLIC_SITE_URL
export EXPO_PUBLIC_TURNSTILE_SITE_KEY="${EXPO_PUBLIC_TURNSTILE_SITE_KEY:-}"
export CI=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production LANG=en_US.UTF-8

app_id=com.updatenight.app
cd "$(dirname "$0")/../../.."

xcodebuild -version
bun install --frozen-lockfile
echo "INSTALL_OK"

cd apps/native
bun x expo prebuild --platform ios --clean --no-install
echo "PREBUILD_OK"

cd ios
pod install
echo "PODS_OK"

# Expo names the workspace and its scheme after the app name.
workspace=$(find . -maxdepth 1 -name "*.xcworkspace" | head -1)
if [ -z "$workspace" ]; then
	echo "prebuild made no Xcode workspace" >&2
	exit 1
fi
scheme=$(basename "$workspace" .xcworkspace)
# "-" is the sign-to-run-locally mark, not a certificate. Without it the
# simulator refuses the app its keychain, where the session and theme are kept.
xcodebuild build -quiet \
	-workspace "$workspace" \
	-scheme "$scheme" \
	-configuration Release \
	-sdk iphonesimulator \
	-destination "generic/platform=iOS Simulator" \
	-derivedDataPath build/derived \
	ARCHS=arm64 \
	CODE_SIGN_IDENTITY=- \
	DEVELOPMENT_TEAM=
echo "XCODE_OK"

app=$(find build/derived/Build/Products/Release-iphonesimulator -maxdepth 1 -name "*.app" | head -1)
if [ -z "$app" ]; then
	echo "the build made no .app" >&2
	exit 1
fi
rm -rf build/out
mkdir -p build/out
ditto -c -k --keepParent "$app" build/out/UpdateNight-simulator.zip

# The newest iPhone simulator this Xcode has.
device=$(xcrun simctl list devices available --json | node -e '
const { devices } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const version = (key) => (key.match(/iOS-(\d+)-(\d+)/) ?? []).slice(1).map(Number);
const phones = Object.entries(devices)
	.filter(([key]) => key.includes(".iOS-"))
	.sort(([a], [b]) => version(b)[0] - version(a)[0] || version(b)[1] - version(a)[1])
	.flatMap(([, list]) => list.filter(({ name }) => name.startsWith("iPhone")));
if (!phones[0]) {
	throw new Error("no iPhone simulator");
}
console.log(phones[0].udid);
')
trap 'xcrun simctl shutdown "$device" || true' EXIT
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"

# Prints why the app stopped: its own error lines and the newest crash report.
why_stopped() {
	local name report
	name=$(basename "$app" .app)
	xcrun simctl spawn "$device" log show --last 2m --style compact \
		--predicate "process == \"$name\" AND (messageType == error OR messageType == fault OR subsystem == \"com.facebook.react.log\")" |
		tail -40 | cut -c1-600 || true
	report=$(ls -t "$HOME/Library/Logs/DiagnosticReports/$name"*.ips 2>/dev/null | head -1 || true)
	if [ -n "$report" ]; then
		head -c 6000 "$report"
	fi
}

# Fails when the app is not running any more, so a crash is not a green run.
picture() {
	sleep 25
	if ! xcrun simctl spawn "$device" launchctl list | grep "$app_id" >/dev/null; then
		echo "the app stopped before $1" >&2
		why_stopped >&2
		exit 1
	fi
	xcrun simctl io "$device" screenshot "build/out/$1"
}

xcrun simctl ui "$device" appearance light
xcrun simctl launch "$device" "$app_id"
picture home-light.png

xcrun simctl ui "$device" appearance dark
xcrun simctl terminate "$device" "$app_id"
xcrun simctl launch "$device" "$app_id"
picture home-dark.png
echo "PICTURES_OK"
ls -la build/out

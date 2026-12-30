#!/usr/bin/env bash
# Starts the finished Android app in an emulator and takes a picture of every
# page, in light, dark and with large text. It only reads the public API, signs
# in nowhere and uploads nothing. .github/workflows/android.yml runs it after
# build.sh, on a Linux machine with KVM and the Android command line tools.
#
#   bash apps/native/android-build/pictures.sh <app.apk> <output folder>
#
# It fails when the app stops on any page, and then prints why.
set -euo pipefail

apk=$(realpath "$1")
mkdir -p "$2"
out=$(realpath "$2")
app_id=com.updatenight.app
api=${EXPO_PUBLIC_SERVER_URL:-https://api.updatenight.com}
image="system-images;android-35;google_apis;x86_64"
avd=updatenight
# GitHub's machines send avdmanager to another folder than the emulator reads.
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

# A real story and a real tool, so their pages have something to show.
first() {
	curl --fail --silent --show-error --retry 3 "$api$1" |
		node -p "const item = JSON.parse(require('node:fs').readFileSync(0, 'utf8')).items[0]; $2"
}
story=$(first "/api/news?limit=1" "item._id")
entry=$(first "/api/entries?limit=1" "item.kind + '/' + item.slug")
# They go into a command on the emulator, so only plain names pass.
if ! [[ "$story" =~ ^[0-9a-f]{24}$ && "$entry" =~ ^[a-z]+/[a-z0-9._-]+$ ]]; then
	echo "no usable story or tool in the API: '$story' '$entry'" >&2
	exit 1
fi

# sdkmanager asks for licences; "yes" ends with a broken pipe, which is fine.
(yes || true) | sdkmanager --licenses >/dev/null
sdkmanager "platform-tools" "emulator" "$image" >/dev/null
echo no | avdmanager create avd --force --name "$avd" --package "$image" --device pixel_6 >/dev/null
echo "EMULATOR_INSTALLED"

emulator -avd "$avd" -no-window -no-audio -no-boot-anim -no-snapshot \
	-gpu swiftshader_indirect -memory 4096 -cores 4 >"$RUNNER_TEMP/emulator.log" 2>&1 &
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
timeout 120 adb wait-for-device || { tail -40 "$RUNNER_TEMP/emulator.log" >&2; exit 1; }
booted=""
for _ in $(seq 1 90); do
	booted=$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)
	[ "$booted" = 1 ] && break
	sleep 4
done
[ "$booted" = 1 ] || { echo "the emulator did not start" >&2; tail -40 "$RUNNER_TEMP/emulator.log" >&2; exit 1; }
echo "EMULATOR_OK"

# A slow emulator says "System UI isn't responding" over the pictures.
adb shell settings put global hide_error_dialogs 1
adb install -r "$apk"
adb logcat -c || true

why_stopped() {
	adb logcat -d -v brief "AndroidRuntime:E" "ReactNativeJS:W" "ReactNative:E" "libc:F" "*:S" | tail -60 | cut -c1-600
}

# picture <name> <path in the app>: a cold start on that page, as from a link.
picture() {
	adb shell am force-stop "$app_id"
	adb shell am start -W -a android.intent.action.VIEW -d "updatenight://$2" "$app_id" >/dev/null
	sleep 18
	keep "$1"
}

keep() {
	if [ -z "$(adb shell pidof "$app_id" | tr -d '\r' || true)" ]; then
		echo "the app stopped on $1" >&2
		why_stopped >&2
		exit 1
	fi
	adb exec-out screencap -p >"$out/$1.png"
	echo "picture $1"
}

pages() {
	picture "home-$1" "/"
	picture "directory-$1" "/directory"
	picture "search-$1" "/search"
	picture "saved-$1" "/saved"
	picture "profile-$1" "/profile"
	picture "sign-in-$1" "/sign-in"
	picture "entry-$1" "/entry/$entry"
	picture "story-$1" "/news/$story"
}

adb shell cmd uimode night no
pages light
# Back on a page opened from a link leads to the app's home, not out of it.
adb shell input keyevent KEYCODE_BACK
sleep 5
keep "story-then-back"
picture "unknown-page" "/no-such-page"
picture "gone-story" "/news/000000000000000000000000"

adb shell cmd uimode night yes
pages dark

adb shell cmd uimode night no
adb shell settings put system font_scale 1.3
pages large-text
adb shell settings put system font_scale 1.0

# What the app itself wrote as warnings and errors on the way.
why_stopped >"$out/app-log.txt" || true
echo "PICTURES_OK"

#!/usr/bin/env bash
# Starts an Android emulator and waits until it can be used. To be sourced by a
# script with `set -euo pipefail`, on a Linux machine with KVM and the Android
# command line tools; it stops the emulator when that script ends.

image="system-images;android-35;google_apis;x86_64"
avd=updatenight
# GitHub's machines send avdmanager to another folder than the emulator reads.
export ANDROID_USER_HOME="$HOME/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"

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

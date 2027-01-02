#!/usr/bin/env bash
# Uses the finished Android app in an emulator as a person does: sign in, the
# second step, photos, reactions, saves, and a connection that goes away. The
# app is a test build (ANDROID_WALK=1 in build.sh) that only knows the API on
# this machine, with made-up people. It never talks to updatenight.com.
#
#   bash apps/native/android-build/walk.sh <app.apk> <output folder>
set -euo pipefail

apk=$(realpath "$1")
mkdir -p "$2"
SHOTS_DIR=$(realpath "$2")
export SHOTS_DIR
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# shellcheck source=emulator.sh
. "$here/emulator.sh"
adb install -r "$apk"
node "$here/../e2e/android/walk.mjs"

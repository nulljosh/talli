#!/bin/bash
# Runs inside the emulator step: the test build through every screen, then the release build opened once.
node qa/server.mjs &
sleep 1
python3 qa/drive.py android out/debug.apk shots; result=$?
if [ -f out/Talli.apk ]; then
  adb uninstall com.nulljosh.talli.android
  adb shell cmd uimode night no
  adb install out/Talli.apk && adb shell am start -W -n com.nulljosh.talli.android/com.nulljosh.talli.MainActivity
  sleep 6
  adb exec-out screencap -p > shots/release-build.png
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb shell cat /sdcard/ui.xml | grep -q "See your next" && echo "PASS the release build opens" || { echo "FAIL the release build opens"; result=1; }
fi
kill %1
exit $result

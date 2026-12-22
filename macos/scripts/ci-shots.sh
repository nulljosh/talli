#!/bin/bash
# Pictures of the Mac app on made-up data, light and dark: macos/scripts/ci-shots.sh <Talli.app> <out folder>
# Only for a Mac nobody is using (GitHub's runner): it opens the app in front and clears its settings.
set -u
[ -n "${CI:-}" ] || { echo "this takes over the screen; it only runs on GitHub"; exit 1; }
APP=$1; OUT=$2; FAIL=0; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); mkdir -p "$OUT"
swiftc -O "$HERE/window-id.swift" -o "$T/win" && swiftc -O "$HERE/ci-icon.swift" -o "$T/icon" || exit 1
upto() { perl -e 'alarm shift; exec @ARGV' "$@"; }  # upto <seconds> <command>: nothing here may hang the run
# macOS never answers when an Intel runner asks it to draw the icon, so that one picture is optional
upto 60 "$T/icon" "$APP" "$OUT" || echo "no icon picture: macOS did not draw it"
# The widgets, drawn to files from a bundle that has the built widget's own images
W="$T/W.app/Contents"; R="$HERE/../.."; mkdir -p "$W/MacOS" "$W/Resources"; cp "$APP/Contents/PlugIns/TalliWidgets.appex/Contents/Resources/Assets.car" "$W/Resources/"
echo '<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.widget-pictures</string><key>CFBundleExecutable</key><string>w</string></dict></plist>' > "$W/Info.plist"
swiftc -parse-as-library -swift-version 5 -suppress-warnings "$R/ios/Views/SkyScene.swift" "$R"/widgets-macos/{Models,Providers,Views}/*.swift "$HERE/ci-widgets.swift" -o "$W/MacOS/w" && upto 180 "$W/MacOS/w" "$OUT" || FAIL=1
shot() {  # shot <name> <light|dark> [demo flags, see MacDemo]
  local name=$1 look=$2 pid id; shift 2
  defaults delete com.heyitsmejosh.tally > /dev/null 2>&1   # a saved window size would win over the default one
  open -n -F --env UITEST_SNAPSHOT=1 --env UITEST_APPEARANCE="$look" "$APP" --args -AppleLocale en_CA "$@"; sleep 5
  pid=$(pgrep -f "$APP/Contents/MacOS/Talli" | head -1); id=$("$T/win" "${pid:-0}" | head -1)
  if [ -n "$id" ] && upto 30 screencapture -x -o -l"$id" "$OUT/$name-$look.png"; then
    echo "QA PASS $name $look $(sips -g pixelWidth -g pixelHeight "$OUT/$name-$look.png" | awk '/pixel/ {printf "%s ", $2}')"
  else echo "QA FAIL $name $look: no window"; screencapture -x "$OUT/$name-$look-screen.png"; FAIL=1; fi
  [ -n "$pid" ] && kill "$pid"; sleep 1
}
shot warmup light; rm -f "$OUT"/warmup*
for look in light dark; do
  shot home $look -demoDays 29
  shot status $look -demoTab 1
  shot messages $look -demoTab 2
  shot settings $look -demoTab 3
done
for look in light dark; do
  shot home-ask $look -demoAsk YES -demoDays 29
  shot home-report $look -demoReport YES -demoDays 29
  shot home-late $look -demoLate YES
  shot sign-in $look -demoSignedOut YES
  shot home-wide $look -demoDays 29 -demoSize wide
  shot home-small $look -demoDays 29 -demoSize min
  shot sign-in-small $look -demoSignedOut YES -demoSize min
done
exit $FAIL

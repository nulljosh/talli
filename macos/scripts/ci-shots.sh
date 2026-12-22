#!/bin/bash
# Pictures of the Mac app on made-up data, light and dark: macos/scripts/ci-shots.sh <Talli.app> <out folder>
# Only for a Mac nobody is using (GitHub's runner): it opens the app in front and clears its settings.
set -u
[ -n "${CI:-}" ] || { echo "this takes over the screen; it only runs on GitHub"; exit 1; }
APP=$1; OUT=$2; FAIL=0; HERE=$(cd "$(dirname "$0")" && pwd); T=$(mktemp -d); mkdir -p "$OUT"
swiftc -O "$HERE/window-id.swift" -o "$T/win" && swiftc -O "$HERE/ci-screen.swift" -o "$T/screen" && swiftc -O "$HERE/ci-icon.swift" -o "$T/icon" || exit 1
"$T/screen"
"$T/icon" "$APP" "$OUT"
shot() {  # shot <name> <light|dark> [demo flags, see MacDemo]
  local name=$1 look=$2 pid id; shift 2
  defaults delete com.heyitsmejosh.tally > /dev/null 2>&1   # a saved window size would win over the default one
  open -n -F --env UITEST_SNAPSHOT=1 --env UITEST_APPEARANCE="$look" "$APP" --args "$@"; sleep 5
  pid=$(pgrep -f "$APP/Contents/MacOS/Talli" | head -1); id=$("$T/win" "${pid:-0}" | head -1)
  if [ -n "$id" ] && screencapture -x -o -l"$id" "$OUT/$name-$look.png"; then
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
shot home-late light -demoLate YES
shot sign-in light -demoSignedOut YES
shot home-small light -demoDays 29 -demoSmall YES
shot home-small dark -demoDays 29 -demoSmall YES
exit $FAIL

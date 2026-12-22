#!/bin/bash
# Signs the Mac app that GitHub built (artifact "mac-unsigned" of the mac shots workflow):
#   scripts/sign-mac.sh <Talli-mac-unsigned.zip> [out folder]
# Makes Talli-<version>-mac.zip with the Developer ID, for GitHub releases, and Talli-<version>.pkg for the Mac App Store.
# The .pkg needs MAC.provisionprofile and MAC_WIDGET.provisionprofile in ~/.appstoreconnect/talli; without them it's skipped.
# DEVID.provisionprofile and DEVID_WIDGET.provisionprofile are used for the zip when they are there.
# NOTARIZE=1 also sends the zip to Apple's notary and staples the answer, which a public download needs.
# The certificates never leave this Mac. It doesn't publish, upload to the store or submit.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd); KEYS=${KEYS:-$HOME/.appstoreconnect}; ZIP=$1
OUT=$(mkdir -p "${2:-$REPO/.asc/artifacts}" && cd "${2:-$REPO/.asc/artifacts}" && pwd); ID=com.heyitsmejosh.tally
WORK=$(mktemp -d); KC="$WORK/sign.keychain-db"; KP=$(uuidgen)
BEFORE=$(security list-keychains -d user | tr -d '" ')
cleanup() { security list-keychains -d user -s $BEFORE; security delete-keychain "$KC" 2>/dev/null || true; rm -rf "${WORK:?}"; }
trap cleanup EXIT

mkdir "$WORK/devid" "$WORK/store"; ditto -x -k "$ZIP" "$WORK/devid"; APP="$WORK/devid/Talli.app"
[ "$(defaults read "$APP/Contents/Info.plist" CFBundleIdentifier)" = $ID ] || { echo "not Talli"; exit 1; }
[ "$(lipo -archs "$APP/Contents/MacOS/Talli" | tr ' ' '\n' | sort | xargs)" = "arm64 x86_64" ] || { echo "not a universal build"; exit 1; }
VERSION=$(defaults read "$APP/Contents/Info.plist" CFBundleShortVersionString)
xattr -cr "$APP"; chmod -R a+rX "$APP"; ditto "$APP" "$WORK/store/Talli.app"   # the store refuses files only we can read

# On macOS 13 a new keychain sometimes can't find Apple's chain, so each one is tried on a small file first
keys() {
  security list-keychains -d user -s $BEFORE; security delete-keychain "$KC" 2>/dev/null || true
  KC="$WORK/sign$(uuidgen).keychain-db"
  security create-keychain -p "$KP" "$KC"; security unlock-keychain -p "$KP" "$KC"; security set-keychain-settings "$KC"
  security import "$KEYS/devid/devid.p12" -k "$KC" -P "$(cat "$KEYS/devid/devid.p12.pass")" -T /usr/bin/codesign > /dev/null
  security import "$KEYS/ios/dist.p12" -k "$KC" -P "$(cat "$KEYS/ios/dist.p12.pass")" -T /usr/bin/codesign > /dev/null
  security import "$KEYS/temida/installer.p12" -k "$KC" -P "$(cat "$KEYS/ios/dist.p12.pass")" -T /usr/bin/productbuild > /dev/null
  security import "$KEYS/devid/g2.cer" -k "$KC" > /dev/null 2>&1 || true
  security import "$KEYS/wwdr-g3.cer" -k "$KC" > /dev/null 2>&1 || true
  security set-key-partition-list -S apple-tool:,apple: -s -k "$KP" "$KC" > /dev/null
  security list-keychains -d user -s "$KC" $BEFORE
  DEVID=$(security find-identity -v -p codesigning "$KC" | awk '/Developer ID Application/ {print $2; exit}')
  DIST=$(security find-identity -v -p codesigning "$KC" | awk '/Apple Distribution/ {print $2; exit}')
  INST=$(security find-identity -v "$KC" | awk -F'"' '/Mac Developer Installer/ {print $2; exit}')
  [ -n "$DEVID" ] && [ -n "$DIST" ] && [ -n "$INST" ] || { echo "a signing certificate is missing"; exit 1; }
  cp /bin/ls "$WORK/try"; codesign --force -s "$DEVID" "$WORK/try" 2> /dev/null && codesign --force -s "$DIST" "$WORK/try" 2> /dev/null
}
for n in 1 2 3 4 5 6 7 8 9 10; do keys && break; [ $n = 10 ] && { echo "codesign can't use the certificates"; exit 1; }; sleep 15; done

# sign <bundle> <identity> <entitlements> <bundle id> <profile>: with a profile, the signature also names the app and the team
sign() {
  local e="$WORK/e.plist"; cp "$3" "$e"
  if [ -f "$5" ]; then
    security cms -D -i "$5" > "$WORK/p.plist"; local team; team=$(plutil -extract TeamIdentifier.0 raw "$WORK/p.plist")
    /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string $team.$4" -c "Add :com.apple.developer.team-identifier string $team" "$e"
    cp "$5" "$1/Contents/embedded.provisionprofile"; chmod a+r "$1/Contents/embedded.provisionprofile"; xattr -c "$1/Contents/embedded.provisionprofile"
  fi
  codesign --force --options runtime --timestamp --entitlements "$e" -s "$2" "$1"
}
# both <app> <identity> <app profile> <widget profile>: the widget first, then the app around it
both() {
  sign "$1/Contents/PlugIns/TalliWidgets.appex" "$2" "$REPO/macos/TalliWidgets.entitlements" $ID.widgets "$KEYS/talli/$4.provisionprofile"
  sign "$1" "$2" "$REPO/macos/Talli.entitlements" $ID "$KEYS/talli/$3.provisionprofile"
  codesign --verify --deep --strict "$1"
}

both "$APP" "$DEVID" DEVID DEVID_WIDGET
DOWNLOAD="$OUT/Talli-$VERSION-mac.zip"; rm -f "$DOWNLOAD"; ditto -c -k --keepParent "$APP" "$DOWNLOAD"
if [ -n "${NOTARIZE:-}" ]; then
  asc notarization submit --file "$DOWNLOAD" --wait --output json > "$WORK/notary.json"; grep -q Accepted "$WORK/notary.json" || { cat "$WORK/notary.json"; exit 1; }
  xcrun stapler staple -q "$APP"; rm -f "$DOWNLOAD"; ditto -c -k --keepParent "$APP" "$DOWNLOAD"
fi
spctl -a -t exec -vv "$APP" 2>&1 | sed "s|^$WORK/devid/||" || true
echo "ready: $DOWNLOAD"

if [ -f "$KEYS/talli/MAC.provisionprofile" ] && [ -f "$KEYS/talli/MAC_WIDGET.provisionprofile" ]; then
  both "$WORK/store/Talli.app" "$DIST" MAC MAC_WIDGET
  productbuild --component "$WORK/store/Talli.app" /Applications --sign "$INST" --keychain "$KC" "$OUT/Talli-$VERSION.pkg" > /dev/null
  pkgutil --check-signature "$OUT/Talli-$VERSION.pkg" | sed -n 2,3p
  echo "ready: $OUT/Talli-$VERSION.pkg"
else echo "no .pkg: MAC.provisionprofile and MAC_WIDGET.provisionprofile are not in $KEYS/talli"; fi

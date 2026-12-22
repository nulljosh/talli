#!/bin/bash
# Signs the iPhone app that GitHub built (artifact "ios-unsigned" of the ios shots workflow) and makes the .ipa to upload:
#   scripts/sign-ios.sh <Talli-unsigned.zip> [out folder]
# GitHub builds it because the store wants the newest Xcode; the certificate never leaves this Mac. It doesn't upload or submit.
# Upload with: asc builds upload --app 6782366555 --ipa <file>
set -euo pipefail
KEYS=${KEYS:-$HOME/.appstoreconnect}; ZIP=$1; OUT=$(mkdir -p "${2:-.asc/artifacts}" && cd "${2:-.asc/artifacts}" && pwd)
WORK=$(mktemp -d); KC="$WORK/sign.keychain-db"; KP=$(uuidgen)
BEFORE=$(security list-keychains -d user | tr -d '" ')
cleanup() { security list-keychains -d user -s $BEFORE; security delete-keychain "$KC" 2>/dev/null || true; rm -rf "${WORK:?}"; }
trap cleanup EXIT

mkdir "$WORK/Payload"; ditto -x -k "$ZIP" "$WORK/Payload"; APP="$WORK/Payload/Talli.app"
[ "$(defaults read "$APP/Info.plist" CFBundleIdentifier)" = com.heyitsmejosh.tally ] || { echo "not Talli"; exit 1; }
VERSION=$(defaults read "$APP/Info.plist" CFBundleShortVersionString)
# On macOS 13 a new keychain sometimes can't find Apple's chain, so each one is tried on a small file first
keys() {
  security list-keychains -d user -s $BEFORE; security delete-keychain "$KC" 2>/dev/null || true
  KC="$WORK/sign$(uuidgen).keychain-db"
  security create-keychain -p "$KP" "$KC"; security unlock-keychain -p "$KP" "$KC"; security set-keychain-settings "$KC"
  security import "$KEYS/ios/dist.p12" -k "$KC" -P "$(cat "$KEYS/ios/dist.p12.pass")" -T /usr/bin/codesign > /dev/null
  security import "$KEYS/wwdr-g3.cer" -k "$KC" > /dev/null
  security set-key-partition-list -S apple-tool:,apple: -s -k "$KP" "$KC" > /dev/null
  security list-keychains -d user -s "$KC" $BEFORE
  WHO=$(security find-identity -v -p codesigning "$KC" | awk '/Apple Distribution/ {print $2; exit}')
  [ -n "$WHO" ] || { echo "a signing certificate is missing"; exit 1; }
  cp /bin/ls "$WORK/try"; codesign --force -s "$WHO" "$WORK/try" 2> /dev/null
}
for n in 1 2 3 4 5 6 7 8 9 10; do keys && break; [ $n = 10 ] && { echo "codesign can't use the certificate"; exit 1; }; sleep 15; done

xattr -cr "$APP"; chmod -R a+rX "$APP"
# sign <bundle> <profile name>: the profile's entitlements, minus what the project doesn't ask for.
# Keeping its wildcard keychain group would move the default group and sign everyone out.
sign() {
  local p="$KEYS/talli/$2.mobileprovision" e="$WORK/$2.plist"
  security cms -D -i "$p" > "$WORK/p.plist"; plutil -extract Entitlements xml1 -o "$e" "$WORK/p.plist"
  plutil -remove keychain-access-groups "$e"
  if plutil -extract 'com\.apple\.security\.application-groups' xml1 -o /dev/null "$e" 2>/dev/null; then
    plutil -replace 'com\.apple\.security\.application-groups' -json '["group.com.heyitsmejosh.tally"]' "$e"; fi
  cp "$p" "$1/embedded.mobileprovision"
  find "$1" \( -name "*.framework" -o -name "*.dylib" \) -prune -exec codesign --force --timestamp -s "$WHO" {} \;
  codesign --force --timestamp --entitlements "$e" -s "$WHO" "$1"
}
# inside out: watch app, widget, then the app around them
sign "$APP/Watch/TalliWatch.app" WATCH
sign "$APP/PlugIns/TalliWidgets.appex" WIDGET
sign "$APP" APP
codesign --verify --deep --strict "$APP"
(cd "$WORK" && rm -f "$OUT/Talli-$VERSION.ipa" && zip -qry "$OUT/Talli-$VERSION.ipa" Payload)
echo "ready: $OUT/Talli-$VERSION.ipa"

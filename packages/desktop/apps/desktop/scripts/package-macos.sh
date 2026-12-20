#!/usr/bin/env bash
# Packages a built UMBA CODE.app into distributable macOS installers (DMG + ZIP).
#
#   apps/desktop/scripts/package-macos.sh <App.app> <output-directory>
#
# The app keeps whatever code signature it was built with. Production releases must be signed
# with a Developer ID Application certificate and notarized before distribution; this script
# packages ad-hoc/development builds as clearly-labelled unsigned test artifacts and can sign
# the DMG container when UMBA_CODESIGN_IDENTITY is set.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <App.app> <output-directory>" >&2
  exit 1
fi

app=$(realpath "$1")
mkdir -p "$2"
out=$(realpath "$2")
plist="$app/Contents/Info.plist"
[ -d "$app" ] || { echo "Missing app bundle: $app" >&2; exit 1; }
[ -f "$plist" ] || { echo "Missing Info.plist: $plist" >&2; exit 1; }

plist_value() {
  /usr/libexec/PlistBuddy -c "Print :$1" "$plist"
}

app_name=$(plist_value CFBundleName)
version=$(plist_value CFBundleShortVersionString)
executable=$(plist_value CFBundleExecutable)
[ -x "$app/Contents/MacOS/$executable" ] || { echo "Missing executable: $app/Contents/MacOS/$executable" >&2; exit 1; }

archs=$(lipo -archs "$app/Contents/MacOS/$executable" | tr -s ' ' '\n' | paste -sd- -)
case "$archs" in
  arm64) arch=arm64 ;;
  x86_64) arch=x64 ;;
  arm64-x86_64|x86_64-arm64) arch=universal ;;
  *) echo "Unsupported executable architecture: $archs" >&2; exit 1 ;;
esac

slug=$(printf '%s' "$app_name" | tr ' ' '-')
stem="UMBA-CODE-${version}-macos-${arch}"
dmg="$out/${stem}.dmg"
zip="$out/${stem}.zip"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/umba-dmg.XXXXXX")
cleanup() { rm -rf "$tmp"; }
trap cleanup EXIT HUP INT TERM

# Verify the bundle before packaging so a broken build cannot be shipped.
codesign --verify --deep --strict "$app"
"$app/Contents/MacOS/$executable" --version

mkdir -p "$tmp/root"
/usr/bin/ditto "$app" "$tmp/root/$app_name.app"
ln -s /Applications "$tmp/root/Applications"

rm -f "$dmg" "$zip"
hdiutil create -quiet -fs HFS+ -format UDZO -imagekey zlib-level=9 \
  -volname "$app_name" -srcfolder "$tmp/root" -ov "$dmg"
/usr/bin/ditto -c -k --norsrc --keepParent "$app" "$zip"

if [ -n "${UMBA_CODESIGN_IDENTITY:-}" ]; then
  codesign --force --timestamp --sign "$UMBA_CODESIGN_IDENTITY" "$dmg"
fi

(
  cd "$out"
  shasum -a 256 "${stem}.dmg" "${stem}.zip" > "${stem}.sha256"
)
echo "$dmg"
echo "$zip"

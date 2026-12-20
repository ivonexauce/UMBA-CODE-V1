#!/usr/bin/env bash
# Packages a built UMBA CODE.app into distributable macOS installers (DMG + ZIP).
#
#   apps/desktop/scripts/package-macos.sh <App.app> <output-directory>
#
# The app keeps whatever code signature it was built with. Production releases must be signed
# with a Developer ID Application certificate, hardened runtime, notarized and stapled before
# distribution:
#
#   UMBA_CODESIGN_IDENTITY       Developer ID Application identity to sign app + DMG
#   UMBA_MAC_NOTARIZE=1          notarize/staple the app and DMG (requires notary credentials)
#   UMBA_MAC_REQUIRE_SIGNED=1    fail closed without an identity, and require notarization
#                                unless UMBA_MAC_NOTARIZE=0 is set explicitly
#   UMBA_CODESIGN_ADHOC=1        local testing only (hardened runtime ad-hoc signature, no
#                                notarization possible)
#
# Without those variables the script packages ad-hoc/development builds as clearly-labelled
# unsigned test artifacts. Developer ID credentials themselves are never generated here.
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <App.app> <output-directory>" >&2
  exit 1
fi

script_dir=$(cd "$(dirname "$0")" && pwd)
signing_script="$script_dir/macos-signing.sh"
app=$(realpath "$1")
mkdir -p "$2"
out=$(realpath "$2")
plist="$app/Contents/Info.plist"
[ -d "$app" ] || { echo "Missing app bundle: $app" >&2; exit 1; }
[ -f "$plist" ] || { echo "Missing Info.plist: $plist" >&2; exit 1; }

signed=0
if [ -n "${UMBA_CODESIGN_IDENTITY:-}" ] || [ "${UMBA_CODESIGN_ADHOC:-0}" = 1 ]; then
  signed=1
fi
if [ "${UMBA_MAC_REQUIRE_SIGNED:-0}" = 1 ] && [ "$signed" = 0 ]; then
  echo "UMBA_MAC_REQUIRE_SIGNED=1 requires UMBA_CODESIGN_IDENTITY (Developer ID Application)" >&2
  exit 1
fi
notarize=${UMBA_MAC_NOTARIZE:-}
if [ -z "$notarize" ]; then
  if [ "${UMBA_MAC_REQUIRE_SIGNED:-0}" = 1 ]; then notarize=1; else notarize=0; fi
fi
if [ "$notarize" = 1 ] && [ "$signed" = 0 ]; then
  echo "UMBA_MAC_NOTARIZE=1 requires UMBA_CODESIGN_IDENTITY" >&2
  exit 1
fi
if [ "$notarize" = 1 ] && [ "${UMBA_CODESIGN_ADHOC:-0}" = 1 ]; then
  echo "Ad-hoc signatures cannot be notarized; unset UMBA_CODESIGN_ADHOC" >&2
  exit 1
fi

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

# Verify (and, in signed mode, sign/notarize/staple) the bundle before packaging so a broken
# or unnotarized build cannot be shipped as a production artifact.
if [ "$signed" = 1 ]; then
  bash "$signing_script" sign-app "$app"
  if [ "$notarize" = 1 ]; then
    bash "$signing_script" notarize "$app"
  fi
else
  codesign --verify --deep --strict "$app"
fi
"$app/Contents/MacOS/$executable" --version

mkdir -p "$tmp/root"
/usr/bin/ditto "$app" "$tmp/root/$app_name.app"
ln -s /Applications "$tmp/root/Applications"

rm -f "$dmg" "$zip"
hdiutil create -quiet -fs HFS+ -format UDZO -imagekey zlib-level=9 \
  -volname "$app_name" -srcfolder "$tmp/root" -ov "$dmg"
/usr/bin/ditto -c -k --norsrc --keepParent "$app" "$zip"

if [ "$signed" = 1 ]; then
  bash "$signing_script" sign-dmg "$dmg"
  if [ "$notarize" = 1 ]; then
    bash "$signing_script" notarize "$dmg"
    bash "$signing_script" verify-app "$app"
    bash "$signing_script" verify-dmg "$dmg"
  fi
fi

(
  cd "$out"
  shasum -a 256 "${stem}.dmg" "${stem}.zip" > "${stem}.sha256"
)
echo "$dmg"
echo "$zip"

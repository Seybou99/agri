#!/bin/sh
# Compile l'app en Release et l'installe sur l'iPhone branché.
#
# Pourquoi : avec iOS 27, l'installation par Expo CLI (SDK 54) plante ou reste
# bloquée. On compile avec xcodebuild et on installe avec devicectl (Apple).
#
# Usage : npm run ios:device            (iPhone « iPhone Doumbia »)
#         npm run ios:device -- "Autre iPhone"
set -u
DEVICE_NAME="${1:-iPhone Doumbia}"
BUNDLE_ID="com.senegundo.app"

# 1. Identifiant de l'iPhone à partir de son nom
JSON="$(mktemp)"
xcrun devicectl list devices --json-output "$JSON" >/dev/null 2>&1
UDID="$(node -e '
  const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).result.devices;
  const clean = (s) => s.replace(/\u00a0/g, " ");
  const hit = d.find((x) => clean(x.deviceProperties.name) === process.argv[2]);
  process.stdout.write(hit ? hit.hardwareProperties.udid : "");
' "$JSON" "$DEVICE_NAME")"
rm -f "$JSON"
if [ -z "$UDID" ]; then
  echo "✗ iPhone « $DEVICE_NAME » introuvable. Branchez-le, déverrouillez-le et réessayez."
  exit 1
fi

# 2. Compilation (iPhone déverrouillé et branché)
echo "› Compilation (plusieurs minutes)…"
LOG="$(mktemp)"
if ! xcodebuild -workspace ios/SeneGundo.xcworkspace -scheme SeneGundo \
  -configuration Release -destination "id=$UDID" \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build >"$LOG" 2>&1; then
  grep -E "error:|BUILD FAILED" "$LOG" | head -20
  echo "✗ Compilation échouée. Journal complet : $LOG"
  exit 1
fi

# 3. Emplacement de l'app compilée
APP="$(xcodebuild -workspace ios/SeneGundo.xcworkspace -scheme SeneGundo \
  -configuration Release -destination "id=$UDID" -showBuildSettings 2>/dev/null |
  awk -F' = ' '/ TARGET_BUILD_DIR = /{d=$2} / WRAPPER_NAME = SeneGundo.app/{print d "/" $2; exit}')"
if [ ! -d "$APP" ]; then
  echo "✗ App compilée introuvable. Journal : $LOG"
  exit 1
fi

# 4. Installation et lancement
echo "› Installation sur ${DEVICE_NAME}…"
xcrun devicectl device install app --device "$UDID" "$APP" || exit 1
xcrun devicectl device process launch --device "$UDID" "$BUNDLE_ID" || exit 1
echo "✓ SeneGundo installée et lancée sur $DEVICE_NAME"

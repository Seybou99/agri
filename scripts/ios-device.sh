#!/bin/sh
# Compile l'app en Release et l'installe sur l'iPhone branché.
#
# Pourquoi : avec iOS 27, l'installation par Expo CLI (SDK 54) plante
# (« Cannot convert object to primitive value ») alors que la compilation réussit.
# On laisse Expo compiler, puis on installe avec l'outil d'Apple (devicectl).
#
# Usage : npm run ios:device            (iPhone « iPhone Doumbia »)
#         npm run ios:device -- "Autre iPhone"
set -u
DEVICE_NAME="${1:-iPhone Doumbia}"
BUNDLE_ID="com.senegundo.app"
STAMP="$(mktemp)"

# 1. Compilation (l'étape d'installation d'Expo peut échouer : on la remplace ensuite)
npx expo run:ios --device "$DEVICE_NAME" --configuration Release --no-bundler

# 2. L'app vient-elle d'être compilée ?
APP="$(find "$HOME/Library/Developer/Xcode/DerivedData" -maxdepth 5 -type d \
  -path '*/SeneGundo-*/Build/Products/Release-iphoneos/SeneGundo.app' -newer "$STAMP" 2>/dev/null | head -1)"
rm -f "$STAMP"
if [ -z "$APP" ]; then
  echo "✗ Compilation échouée : aucune app récente. Lisez les erreurs au-dessus."
  exit 1
fi

# 3. Identifiant de l'iPhone à partir de son nom
JSON="$(mktemp)"
xcrun devicectl list devices --json-output "$JSON" >/dev/null 2>&1
UDID="$(node -e '
  const d = require(process.argv[1]).result.devices;
  const hit = d.find((x) => x.deviceProperties.name.replace(/ /g, " ") === process.argv[2]);
  process.stdout.write(hit ? hit.hardwareProperties.udid : "");
' "$JSON" "$DEVICE_NAME")"
rm -f "$JSON"
if [ -z "$UDID" ]; then
  echo "✗ iPhone « $DEVICE_NAME » introuvable. Branchez-le, déverrouillez-le et réessayez."
  exit 1
fi

# 4. Installation et lancement
echo "› Installation sur $DEVICE_NAME…"
xcrun devicectl device install app --device "$UDID" "$APP" || exit 1
xcrun devicectl device process launch --device "$UDID" "$BUNDLE_ID" || exit 1
echo "✓ SeneGundo installée et lancée sur $DEVICE_NAME"

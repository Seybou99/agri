#!/bin/sh
# Teste les règles Firestore sur un émulateur local : aucun accès à la vraie base.
# Demande Java 21 (brew install openjdk@21) et la CLI Firebase.
set -e
if ! java -version >/dev/null 2>&1; then
  PATH="$(brew --prefix openjdk@21)/bin:$PATH"
  export PATH
fi
exec firebase emulators:exec --only firestore --project demo-senegundo "node --experimental-strip-types --test --test-force-exit --test-concurrency=1 tests/rules/*.rules.mjs"

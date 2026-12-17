#!/bin/sh
set -eu

# Use the same pinned extension locally and in the preview. Keep downloaded
# binaries outside the checkout and verify them before loading Java code.
extension_dir="${TMPDIR:-/tmp}/cui-wiremock-extensions"
umask 077
mkdir -p "${extension_dir}"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d ' ' -f 1
  else
    shasum -a 256 "$1" | cut -d ' ' -f 1
  fi
}

verified_jar() {
  path="$1"
  checksum="$2"
  jar="${extension_dir}/${path##*/}"
  if [ ! -f "$jar" ] || [ "$(sha256 "$jar")" != "$checksum" ]; then
    download=$(mktemp "${extension_dir}/download.XXXXXX")
    trap 'rm -f "$download"' EXIT
    url="https://repo.maven.apache.org/maven2/org/wiremock/$path"
    if command -v curl >/dev/null 2>&1; then
      curl --fail --silent --show-error --location --retry 3 --max-time 60 "$url" --output "$download" || exit 1
    else
      wget -q --tries=3 --timeout=60 -O "$download" "$url" || exit 1
    fi
    [ "$(sha256 "$download")" = "$checksum" ] || exit 1
    mv "$download" "$jar" || exit 1
  fi
  printf '%s' "$jar"
}

state_sha=8898a2700ca16f2d235fa42253e3f400cc08117f9190fdfe1686014c31619ae7
runtime_sha=d097b19bd483c5038479b13a5c71e9faf8f2f5106584f0c120a7770ab0bdb367
extension_jar=$(verified_jar extensions/wiremock-state-extension-standalone/0.10.1/wiremock-state-extension-standalone-0.10.1.jar \
  "$state_sha")
if [ -z "${WIREMOCK_CLASSPATH:-}" ]; then
  WIREMOCK_CLASSPATH=$(verified_jar wiremock-standalone/3.13.2/wiremock-standalone-3.13.2.jar \
    "$runtime_sha")
fi
source_file="$(dirname "$0")/CuiContracts.java"
[ "$(sha256 "$WIREMOCK_CLASSPATH")" = "$runtime_sha" ] || { echo 'Unexpected WireMock runtime' >&2; exit 1; }
classes=$(mktemp -d "$extension_dir/classes.XXXXXXXX")
trap 'rm -rf "$classes"' EXIT
cp "$source_file" "$classes/CuiContracts.java"
mkdir -p "$classes/META-INF/services"
javac -proc:none --release 11 -cp "$WIREMOCK_CLASSPATH" -d "$classes" "$classes/CuiContracts.java"
cat > "$classes/META-INF/services/com.github.tomakehurst.wiremock.extension.Extension" <<'SERVICES'
CuiContracts
CuiContracts$Owners
SERVICES
java -cp "$classes:$WIREMOCK_CLASSPATH:$extension_jar" wiremock.Run "$@" &
server=$!
trap 'kill "$server" 2>/dev/null || true' TERM INT
wait "$server"

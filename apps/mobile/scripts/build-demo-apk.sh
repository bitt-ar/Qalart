#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${MOBILE_DIR}/../.." && pwd)"
START_PATH="${QALART_DEMO_START_PATH:-/demo/index.html}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --start-path)
      if [[ $# -lt 2 ]]; then
        echo "Error: --start-path requires a value." >&2
        exit 1
      fi
      START_PATH="$2"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      echo "Usage: $0 [--start-path /demo/]" >&2
      exit 1
      ;;
  esac
done

echo "==> Building mobile web export (NEXT_PUBLIC_QALART_DEMO=1)..."
(cd "${REPO_ROOT}" && NEXT_PUBLIC_QALART_DEMO=1 npm run build --workspace=@qalart/mobile)

echo "==> Syncing Capacitor Android project..."
(cd "${MOBILE_DIR}" && npx cap sync android)

echo "==> Assembling com.qalart.demo debug APK (startPath=${START_PATH})..."
(cd "${MOBILE_DIR}/android" && MSYS2_ARG_CONV_EXCL="-PqalartDemoStartPath" ./gradlew :app:assembleDebug -PqalartDemo -PqalartDemoStartPath="${START_PATH}")

APK_PATH="${MOBILE_DIR}/android/app/build/outputs/apk/debug/app-debug.apk"
echo "==> Done: ${APK_PATH}"

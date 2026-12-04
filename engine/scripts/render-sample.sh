#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_PDF="${1:-${ROOT_DIR}/out.pdf}"

node "${ROOT_DIR}/generate.js" "${ROOT_DIR}/sample.json" "${OUT_PDF}"

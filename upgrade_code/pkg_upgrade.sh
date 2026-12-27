#!/bin/bash

# Strict mode: exit immediately on errors, undefined variables, or pipe failures
set -euo pipefail

GH_RUN_ID="${1:-}"
DB="${2:-}"

if [[ -z "$GH_RUN_ID" || -z "$DB" ]]; then
    echo "Error: Missing arguments."
    echo "Usage: <GH_RUN_ID> <DB_NAME>"
    exit 1
fi

echo "=== Starting Sigil Upgrade ==="

CUR_DATE=$(date +%Y%m%d)
PUBLISH_DIR="$HOME/publish/deb"

echo "[1/5] Cleaning up old packages in $PUBLISH_DIR..."
# Use -f to avoid errors if no files match
rm -f "$PUBLISH_DIR"/*"$CUR_DATE"*.deb
rm -f "$PUBLISH_DIR"/*latest*.deb

echo "[2/5] Downloading DEB package (Run ID: $GH_RUN_ID)..."
# Download directly into the temporary directory
gh run download "$GH_RUN_ID" -R iantirta-com/iantirta-sigil -n built-deb-package

# Find the downloaded .deb file
shopt -s nullglob
DEB_FILES=("$PUBLISH_DIR"/*latest*.deb)
shopt -u nullglob

if [[ ${#DEB_FILES[@]} -eq 0 ]]; then
    echo "Error: No .deb file was found in the downloaded artifact."
    exit 1
fi

echo "[3/5] Installing the package..."
# 'apt-get install ./*.deb' is safer than 'dpkg -i' as it handles dependencies
sudo apt-get install -y "${DEB_FILES[@]}"

echo "[4/5] Running database migrations/updates..."
# The bash -c command string must be wrapped in quotes
sudo -u sigil /bin/bash -c "sigil --addons-path /usr/lib/python3/dist-packages/sigil/addons -d '$DB' -u all --stop-after-init"

echo "[5/5] Restarting Sigil service..."
sudo systemctl restart sigil

echo "=== Upgrade Completed Successfully! ==="

#!/bin/bash

# Strict mode
set -euo pipefail

DB="${1:-}"

if [[ -z "$DB" ]]; then
    echo "Error: Missing Database Name."
    echo "Usage: <DB_NAME>"
    exit 1
fi

echo "=== [1/3] Triggering GitHub Actions Build ==="
gh workflow run build-deb.yml

echo "Waiting 5 seconds for GitHub to register the run..."
sleep 5

# Fetch the ID of the workflow run we just triggered
GH_RUN_ID=$(gh run list --workflow=build-deb.yml --limit 1 --json databaseId --jq '.[0].databaseId')

if [[ -z "$GH_RUN_ID" || "$GH_RUN_ID" == "null" ]]; then
    echo "Error: Could not retrieve GitHub Run ID."
    exit 1
fi

echo "=== [2/3] Watching GitHub Run: $GH_RUN_ID ==="
# --exit-status is CRITICAL: it stops the script if the GitHub build fails!
gh run watch "$GH_RUN_ID" --exit-status

echo "=== [3/3] Executing Remote Upgrade on GCP ==="
# Path to the script on your remote server (based on your previous messages)
REMOTE_SCRIPT="upgrade_code/pkg_upgrade.sh"

ssh gcp "bash $REMOTE_SCRIPT $GH_RUN_ID $DB"

echo "=== All Done! ==="

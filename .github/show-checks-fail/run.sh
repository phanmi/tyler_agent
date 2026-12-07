#!/usr/bin/env bash
# Runs the two test scripts as CI's "Backend container smoke" job does. With EXPECT set, they
# have to fail, and the last failure has to have those words. It belongs to the throwaway branch
# that shows that each check fails without what it checks, and is never merged.
set -uo pipefail

output="$({ bash deploy/smoke-test-image.sh tyler-backend:ci \
    && sudo bash deploy/test-deploy-on-host.sh tyler-backend:ci; } 2>&1)"
status=$?
echo "$output"
echo "----"

if [[ -z "${EXPECT:-}" ]]; then
    echo "RESULT: nothing was broken, and the scripts ended with status ${status}."
    exit "$status"
fi
if [[ "$status" -eq 0 ]]; then
    echo "RESULT: NOT CAUGHT. Both scripts passed."
    exit 1
fi
last_failure="$(grep '^FAILED: ' <<<"$output" | tail -n 1)"
if [[ "$last_failure" != *"$EXPECT"* ]]; then
    echo "RESULT: FAILED FOR ANOTHER REASON. Expected: ${EXPECT}. Last failure: ${last_failure}"
    exit 1
fi
echo "RESULT: CAUGHT. ${last_failure}"

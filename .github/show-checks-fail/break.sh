#!/usr/bin/env bash
# Breaks one part of what deploy-on-host.sh does after a deployment that was cut off. It belongs
# to the throwaway branch that shows that the check fails without it, and is never merged.
#
# Usage: break.sh <name>
set -euo pipefail

readonly DEPLOY="deploy/deploy-on-host.sh"
readonly WAIT_STEP='    backend_runs "$1" && wait_until_ready && return 0'
readonly BACKEND_STEP='    restore_previous_backend "$(web_folder_image "$PREVIOUS_WEB_DIR")"'
readonly PAGE_STEP='    restore_previous_web || start_proxy_again || echo "$PROXY_NOT_RESTORED"'

case "$1" in
    none) ;;
    # As before the fix: a container of the image from before that runs is taken as restored.
    no-wait-for-running-backend)
        awk -v wait="$WAIT_STEP" \
            '$0 == wait { print "    backend_runs \"$1\" && return 0"; next } { print }' "$DEPLOY" >"${DEPLOY}.broken"
        mv "${DEPLOY}.broken" "$DEPLOY"
        ;;
    # As before D25: the page goes back first, and the backend after it. The image is then the
    # one that the web folder in place names.
    page-before-backend)
        grep --invert-match --line-regexp --fixed-strings "$BACKEND_STEP" "$DEPLOY" | awk -v page="$PAGE_STEP" \
            '{ print } $0 == page { print "    restore_previous_backend \"$(web_folder_image \"$WEB_DIR\")\"" }' >"${DEPLOY}.broken"
        mv "${DEPLOY}.broken" "$DEPLOY"
        ;;
    *)
        echo "unknown break: $1" >&2
        exit 1
        ;;
esac

if [[ "$1" != none ]] && git diff --quiet; then
    echo "the break changed nothing" >&2
    exit 1
fi
git diff

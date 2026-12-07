#!/usr/bin/env bash
# Breaks one part of what deploy-on-host.sh does after a deployment that was cut off. It belongs
# to the throwaway branch that shows that the check fails without it, and is never merged.
#
# Usage: break.sh <name>
set -euo pipefail

readonly DEPLOY="deploy/deploy-on-host.sh"
readonly BACKEND_STEP='    restore_previous_backend "$(web_folder_image "$PREVIOUS_WEB_DIR")"'
readonly PAGE_STEP='    restore_previous_web || start_proxy_again || echo "$PROXY_NOT_RESTORED"'

# Prints the script without the recovery's backend step.
without_backend_step() {
    grep --invert-match --line-regexp --fixed-strings "$BACKEND_STEP" "$DEPLOY"
}

case "$1" in
    none) ;;
    # As before the fix: the page goes back first, and the backend after it. The image is then
    # the one that the web folder in place names.
    page-before-backend)
        without_backend_step | awk -v page="$PAGE_STEP" \
            '{ print } $0 == page { print "    restore_previous_backend \"$(web_folder_image \"$WEB_DIR\")\"" }' >"${DEPLOY}.broken"
        mv "${DEPLOY}.broken" "$DEPLOY"
        ;;
    # The recovery puts only the page back.
    recovery-leaves-backend)
        without_backend_step >"${DEPLOY}.broken"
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

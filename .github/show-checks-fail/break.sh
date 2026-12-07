#!/usr/bin/env bash
# Breaks one half of what deploy-on-host.sh does after a deployment that was cut off. It belongs
# to the throwaway branch that shows that the two new checks fail without it, and is never merged.
#
# Usage: break.sh <name>
set -euo pipefail

readonly DEPLOY="deploy/deploy-on-host.sh"

case "$1" in
    none) ;;
    # As before the fix: the page of the deployment that was cut off stays in place, and the
    # previous web folder is thrown away.
    cut-off-page-stays)
        sed -i '/^recover_cut_off_deployment() {$/,/^}$/ s/^    \[\[ -d "\$PREVIOUS_WEB_DIR" \]\] || return 0$/&\n    [[ ! -d "$WEB_DIR" ]] || { rm -rf "$PREVIOUS_WEB_DIR"; return 0; }/' "$DEPLOY"
        ;;
    # As before the fix: a rollback goes to the image of the container on the host.
    rollback-to-container-image)
        sed -i 's/^    previous="\$(web_folder_image "\$PREVIOUS_WEB_DIR")"$/    previous="$(docker container inspect --format '"'"'{{.Config.Image}}'"'"' "$CONTAINER" 2>\/dev\/null || true)"/' "$DEPLOY"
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

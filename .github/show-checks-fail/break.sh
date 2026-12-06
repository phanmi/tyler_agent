#!/usr/bin/env bash
# Breaks one thing that a check of the two test scripts is there for. It belongs to the
# throwaway branch that shows that each check fails without what it checks, and is never merged.
#
# Usage: break.sh <name>
set -euo pipefail

readonly DEPLOY="deploy/deploy-on-host.sh"
readonly HERE=".github/show-checks-fail"

case "$1" in
    none) ;;
    no-forwarded-headers) sed -i '/SERVER_FORWARD_HEADERS_STRATEGY=native/d' Dockerfile ;;
    no-log-filter) sed -i '/^\timport logging.caddy$/d' caddy/Caddyfile.server ;;
    no-security-policy) sed -i '/^\tContent-Security-Policy /d' caddy/site.caddy ;;
    restore-does-nothing) sed -i '/^restore_previous_web() {$/a\    return 0' "$DEPLOY" ;;
    no-data-volume-check) sed -i '/^    require_data_volume$/d' "$DEPLOY" ;;
    no-web-folder-check) sed -i '/^    require_web_folder$/d' "$DEPLOY" ;;
    no-proxy-check) sed -i '/^    require_running_proxy$/d' "$DEPLOY" ;;
    no-recovery) sed -i '/^    recover_web_folder$/d' "$DEPLOY" ;;
    stop-before-reload) git apply "${HERE}/stop-before-reload.patch" ;;
    rollback-claims-restored) sed -i 's/restore_previous_web || proxy_note=.*/restore_previous_web || true/' "$DEPLOY" ;;
    holder-keeps-volume) sed -i 's/docker rm --volumes "\$holder"/docker rm "$holder"/' "$DEPLOY" ;;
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

#!/usr/bin/env bash
# Breaks one part of what deploy-on-host.sh does after a deployment that was cut off. It belongs
# to the throwaway branch that shows that the checks fail without it, and is never merged.
#
# Usage: break.sh <name>
set -euo pipefail

readonly DEPLOY="deploy/deploy-on-host.sh"

case "$1" in
    none) ;;
    # A Caddy that is not up after a reboot is not started again.
    no-proxy-restart)
        sed -i 's/^    restore_previous_web || start_proxy_again || echo "\$PROXY_NOT_RESTORED"$/    restore_previous_web || echo "$PROXY_NOT_RESTORED"/' "$DEPLOY"
        ;;
    # The recovery puts only the page back, as before the fix.
    recovery-leaves-backend)
        sed -i '/^    restore_previous_web || start_proxy_again || echo "\$PROXY_NOT_RESTORED"$/a\    return 0' "$DEPLOY"
        ;;
    # The page of the deployment that was cut off stays in place, and the previous web folder
    # is thrown away, as before the first fix.
    cut-off-page-stays)
        sed -i '/^recover_cut_off_deployment() {$/,/^}$/ s/^    \[\[ -d "\$PREVIOUS_WEB_DIR" \]\] || return 0$/&\n    [[ ! -d "$WEB_DIR" ]] || { rm -rf "$PREVIOUS_WEB_DIR"; return 0; }/' "$DEPLOY"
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

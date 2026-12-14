#!/usr/bin/env bash
# Starts the Caddy container that serves Tyler on a host: the page out of the web folder, and
# /api from the backend container. deploy-on-host.sh puts the web folder in place and has this
# Caddy load its configuration again.
#
# The host runs this once, on its first boot: Terraform puts this file into
# infra/aws/bootstrap.sh.tftpl. smoke-test-image.sh and test-deploy-on-host.sh run it too, so
# that they test Caddy as the host starts it.
#
# Usage: start-proxy-on-host.sh <container> <web-root> <caddy-image> <network> <site-host>
#            <backend-address> [docker run option...]
#   <web-root>         the host's folder that holds the web folder
#   <site-host>        the name that Caddy serves and gets its certificate for
#   <backend-address>  the backend container, as host:port
set -euo pipefail

readonly USAGE="Usage: start-proxy-on-host.sh <container> <web-root> <caddy-image> <network> <site-host> <backend-address> [docker run option...]"
readonly CONTAINER="${1:?$USAGE}"
readonly WEB_ROOT="${2:?$USAGE}"
readonly CADDY_IMAGE="${3:?$USAGE}"
readonly NETWORK="${4:?$USAGE}"
readonly SITE_HOST="${5:?$USAGE}"
readonly BACKEND_ADDRESS="${6:?$USAGE}"
shift 6

# Where Caddy sees the web root, whatever folder of the host it is. deploy-on-host.sh names the
# configuration by this path.
readonly MOUNTED_WEB_ROOT="/opt/tyler"
readonly MOUNTED_WEB_DIR="${MOUNTED_WEB_ROOT}/web"
readonly CADDYFILE_IN_WEB_DIR="caddy/Caddyfile.server"

# Until the first deployment a host has no page and no configuration from an image. Caddy starts
# with this one, and gets its certificate with it. A web folder that is there already is kept.
write_placeholder_configuration() {
    local caddyfile="${WEB_ROOT}/web/${CADDYFILE_IN_WEB_DIR}"
    [[ ! -e "$caddyfile" ]] || return 0
    mkdir -p "$(dirname "$caddyfile")"
    cat >"$caddyfile" <<'CADDYFILE'
{$TYLER_SITE_HOST} {
	respond "Tyler is not deployed yet" 503
}
CADDYFILE
}

# The web root is mounted, and not the web folder in it: a deployment replaces the web folder,
# and a mount of the folder itself would stay with the old one.
start_caddy() {
    docker run --detach --name "$CONTAINER" --network "$NETWORK" \
        --env TYLER_SITE_HOST="$SITE_HOST" \
        --env TYLER_FRONTEND_DIR="${MOUNTED_WEB_DIR}/frontend" \
        --env TYLER_BACKEND_ADDRESS="$BACKEND_ADDRESS" \
        --volume "${WEB_ROOT}:${MOUNTED_WEB_ROOT}:ro" \
        "$@" \
        "$CADDY_IMAGE" \
        caddy run --config "${MOUNTED_WEB_DIR}/${CADDYFILE_IN_WEB_DIR}" --adapter caddyfile >/dev/null
}

write_placeholder_configuration
start_caddy "$@"

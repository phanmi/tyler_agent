#!/usr/bin/env bash
# Sourced by smoke-test-image.sh and test-deploy-on-host.sh: how the two start and reach the
# Caddy container that serves the page in front of the backend, and how they print a container's
# log when a check fails. The script that sources this file defines fail().

PROXY_SUPPORT_DIR="$(dirname "${BASH_SOURCE[0]}")"
readonly PROXY_SUPPORT_DIR
readonly START_PROXY_SCRIPT="${PROXY_SUPPORT_DIR}/start-proxy-on-host.sh"
readonly HOST_SETTINGS="${PROXY_SUPPORT_DIR}/../infra/aws/host.tf"

# Caddy serves this name with a certificate from its own authority, and needs no public name
# for that.
readonly PROXY_SITE_HOST="localhost"
readonly PROXY_URL="https://${PROXY_SITE_HOST}"
# The port of this machine that Caddy's port 443 is published on.
readonly PROXY_HTTPS_PORT=18443
readonly PROXY_READY_TIMEOUT_SECONDS=60
readonly PROXY_REQUEST_TIMEOUT_SECONDS=10
readonly LOG_TAIL_LINES=60

# Prints the end of a container's log to the error output, and nothing for a container that is
# not there. A container's two outputs are joined: Caddy writes its whole log to its error output.
print_container_log() {
    if docker container inspect "$1" >/dev/null 2>&1; then
        docker logs "$1" 2>&1 | tail -n "$LOG_TAIL_LINES" >&2 || true
    fi
}

# Prints the Caddy image that the host runs, so that the tests run the same version.
host_caddy_image() {
    local image
    image="$(sed -n 's/^ *caddy_image *= *"\([^"]*\)".*$/\1/p' "$HOST_SETTINGS")"
    [[ -n "$image" ]] || fail "found no caddy_image in ${HOST_SETTINGS}"
    echo "$image"
}

# Starts Caddy as the host's first boot does: Docker starts it again when it ends by itself.
# It is published on this machine only.
# Usage: start_test_proxy <container> <web-root> <network> <backend-address>
start_test_proxy() {
    local caddy_image
    caddy_image="$(host_caddy_image)"
    bash "$START_PROXY_SCRIPT" "$1" "$2" "$caddy_image" "$3" "$PROXY_SITE_HOST" "$4" \
        --restart unless-stopped \
        --publish "127.0.0.1:${PROXY_HTTPS_PORT}:443"
}

# Sends a request as a browser that opened https://localhost would, whichever port of this
# machine Caddy is published on: the backend compares the page's address with what Caddy
# forwards. No client here trusts Caddy's own authority, and the tests are about what Caddy
# serves, so the certificate is not checked. Takes curl's arguments.
proxy_curl() {
    curl --silent --insecure --max-time "$PROXY_REQUEST_TIMEOUT_SECONDS" \
        --connect-to "${PROXY_SITE_HOST}:443:127.0.0.1:${PROXY_HTTPS_PORT}" "$@"
}

# Prints the HTTP status, or 000 when nothing answered. Takes curl's arguments.
proxy_status() {
    proxy_curl --output /dev/null --write-out '%{http_code}' "$@" || true
}

# Caddy needs a moment to make its certificate.
# Usage: wait_for_proxy <expected-status> <path>
wait_for_proxy() {
    local deadline=$((SECONDS + PROXY_READY_TIMEOUT_SECONDS))
    until [[ "$(proxy_status "${PROXY_URL}${2}")" == "$1" ]]; do
        ((SECONDS < deadline)) \
            || fail "Caddy did not answer ${2} with HTTP ${1} within ${PROXY_READY_TIMEOUT_SECONDS} seconds"
        sleep 1
    done
}

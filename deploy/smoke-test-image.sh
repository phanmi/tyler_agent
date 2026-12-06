#!/usr/bin/env bash
# Exercises the real image: the startup token policy, Python worker readiness, token enforcement,
# the non-root user, and data surviving a container replacement. Then, with the host's Caddy in
# front and the image's web folder: the page without a token, the token for /api, signing in as
# a browser does, and Caddy's log without the token.
#
# Usage: smoke-test-image.sh <image>
set -euo pipefail

# shellcheck source=deploy/proxy-test-support.sh
source "$(dirname "${BASH_SOURCE[0]}")/proxy-test-support.sh"

readonly IMAGE="${1:?Usage: smoke-test-image.sh <image>}"
readonly CONTAINER="tyler-smoke-$$"
readonly REFUSED_CONTAINER="${CONTAINER}-no-token"
readonly PROXY_CONTAINER="${CONTAINER}-caddy"
# Created and never started: the web folder is copied out of it.
readonly WEB_HOLDER_CONTAINER="${CONTAINER}-web"
readonly NETWORK="${CONTAINER}-network"
readonly VOLUME="${CONTAINER}-data"
readonly HOST_PORT=18080
readonly BACKEND_PORT=8080
readonly BASE_URL="http://127.0.0.1:${HOST_PORT}"
readonly TOKEN_HEADER="X-Tyler-Token"
readonly HEALTH_PATH="/api/llm/settings"
readonly HEALTH_URL="${BASE_URL}${HEALTH_PATH}"
readonly PROXY_HEALTH_URL="${PROXY_URL}${HEALTH_PATH}"
# Where the image keeps the web folder. This matches the Dockerfile.
readonly IMAGE_WEB_DIR="/app/web"
readonly READY_TIMEOUT_SECONDS=90
readonly REFUSAL_TIMEOUT_SECONDS=60
readonly TIMEOUT_EXIT_CODE=124
readonly REQUEST_TIMEOUT_SECONDS=10
readonly STOP_GRACE_SECONDS=30
readonly LOG_TAIL_LINES=60
readonly OUTPUT_TAIL_BYTES=2000
readonly EXPECTED_UID=10001
readonly REFUSAL_MESSAGE="TYLER_ACCESS_TOKEN is required"
readonly WORKOUT_DATE="2026-01-15"
readonly WORKOUT_NAME="ContainerSmokeSquat"
TOKEN="$(openssl rand -hex 32)"
readonly TOKEN
readonly AUTH_HEADER="${TOKEN_HEADER}: ${TOKEN}"
# Holds the web folder for Caddy, and the cookie that signing in sets.
WORK_DIR="$(mktemp --directory)"
readonly WORK_DIR
readonly COOKIE_JAR="${WORK_DIR}/cookies"

cleanup() {
    docker rm --force "$CONTAINER" "$REFUSED_CONTAINER" "$PROXY_CONTAINER" "$WEB_HOLDER_CONTAINER" \
        >/dev/null 2>&1 || true
    docker volume rm --force "$VOLUME" >/dev/null 2>&1 || true
    docker network rm "$NETWORK" >/dev/null 2>&1 || true
    rm -rf "$WORK_DIR"
}
trap cleanup EXIT

print_container_log() {
    if docker container inspect "$1" >/dev/null 2>&1; then
        docker logs "$1" 2>&1 | tail -n "$LOG_TAIL_LINES" >&2 || true
    fi
}

fail() {
    echo "FAILED: $1" >&2
    print_container_log "$CONTAINER"
    print_container_log "$PROXY_CONTAINER"
    exit 1
}

# Prints the HTTP status, or 000 when nothing answered.
http_status() {
    curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --output /dev/null --write-out '%{http_code}' "$@" || true
}

start_backend() {
    docker run --init --detach --name "$CONTAINER" --network "$NETWORK" \
        --publish "127.0.0.1:${HOST_PORT}:${BACKEND_PORT}" \
        --volume "${VOLUME}:/data" \
        --env TYLER_ACCESS_TOKEN="$TOKEN" \
        "$IMAGE" >/dev/null
}

# The backend fails startup if the worker never becomes ready, so a 200 proves the worker launched.
wait_until_ready() {
    local deadline=$((SECONDS + READY_TIMEOUT_SECONDS))
    while ((SECONDS < deadline)); do
        [[ "$(http_status --header "$AUTH_HEADER" "$HEALTH_URL")" == "200" ]] && return 0
        [[ "$(docker inspect --format '{{.State.Running}}' "$CONTAINER")" == "true" ]] \
            || fail "backend exited during startup"
        sleep 1
    done
    fail "backend was not ready within ${READY_TIMEOUT_SECONDS} seconds"
}

stop_backend() {
    docker stop --time "$STOP_GRACE_SECONDS" "$CONTAINER" >/dev/null
    docker rm "$CONTAINER" >/dev/null
}

# Copies the web folder out of the image as a deployment does, and starts Caddy with it.
start_proxy() {
    docker create --name "$WEB_HOLDER_CONTAINER" "$IMAGE" >/dev/null
    docker cp "${WEB_HOLDER_CONTAINER}:${IMAGE_WEB_DIR}" "${WORK_DIR}/web" >/dev/null 2>&1 \
        || fail "the image has no ${IMAGE_WEB_DIR} folder"
    docker rm "$WEB_HOLDER_CONTAINER" >/dev/null
    start_test_proxy "$PROXY_CONTAINER" "$WORK_DIR" "$NETWORK" "${CONTAINER}:${BACKEND_PORT}"
    wait_for_proxy 200 /
}

check_refuses_to_start_without_token() {
    local output recent_output exit_code=0
    output="$(timeout "$REFUSAL_TIMEOUT_SECONDS" docker run --rm --name "$REFUSED_CONTAINER" "$IMAGE" 2>&1)" \
        || exit_code=$?
    recent_output="$(tail --bytes="$OUTPUT_TAIL_BYTES" <<<"$output")"
    [[ "$exit_code" -ne 0 && "$exit_code" -ne "$TIMEOUT_EXIT_CODE" ]] \
        || fail "backend started without a token (exit code ${exit_code}): ${recent_output}"
    grep --quiet "$REFUSAL_MESSAGE" <<<"$output" \
        || fail "startup failed for a reason other than the missing token: ${recent_output}"
}

check_runs_as_non_root() {
    [[ "$(docker exec "$CONTAINER" id -u)" == "$EXPECTED_UID" ]] \
        || fail "container is not running as UID ${EXPECTED_UID}"
}

check_token_is_enforced() {
    [[ "$(http_status "$HEALTH_URL")" == "401" ]] || fail "a request without the token was not rejected"
}

save_workout() {
    local status
    status="$(http_status --header "$AUTH_HEADER" --header 'Content-Type: application/json' \
        --data "{\"workoutName\":\"${WORKOUT_NAME}\",\"rep\":\"4X12\",\"weight\":20,\"workoutDate\":\"${WORKOUT_DATE}\"}" \
        "${BASE_URL}/api/workouts")"
    [[ "$status" == "201" ]] || fail "saving a workout returned HTTP ${status}"
}

check_workout_survived() {
    local body
    body="$(curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --header "$AUTH_HEADER" \
        "${BASE_URL}/api/workouts?date=${WORKOUT_DATE}" || true)"
    grep --quiet "$WORKOUT_NAME" <<<"$body" || fail "the saved workout did not survive replacing the container"
}

check_page_needs_no_token() {
    local headers
    headers="$(proxy_curl --output /dev/null --dump-header - "${PROXY_URL}/" || true)"
    grep --quiet '^HTTP/[0-9.]* 200' <<<"$headers" || fail "Caddy did not serve the page without a token"
    grep --quiet --ignore-case '^content-security-policy:' <<<"$headers" \
        || fail "Caddy served the page without a Content-Security-Policy header"
}

check_proxy_enforces_token() {
    [[ "$(proxy_status "$PROXY_HEALTH_URL")" == "401" ]] \
        || fail "a request through Caddy without the token was not rejected"
}

# A browser names the page's address in Origin when it signs in. The backend takes that address
# for its own only with the image's forwarded-headers setting, and answers 403 without it. The
# cookie that comes back is then used as the browser uses it.
check_sign_in_through_proxy() {
    local status
    status="$(proxy_status --request POST --header "$AUTH_HEADER" --header "Origin: ${PROXY_URL}" \
        --cookie-jar "$COOKIE_JAR" "${PROXY_URL}/api/session")"
    [[ "$status" == "204" ]] || fail "signing in through Caddy returned HTTP ${status}"
    status="$(proxy_status --cookie "$COOKIE_JAR" --header 'Sec-Fetch-Site: same-origin' "$PROXY_HEALTH_URL")"
    [[ "$status" == "200" ]] || fail "a request with the sign-in cookie through Caddy returned HTTP ${status}"
}

# Caddy writes a request's headers only with an error that it reports. The backend is stopped
# when this runs, so the request that carries the token gets such an error.
check_proxy_log_has_no_token() {
    local status log
    status="$(proxy_status --header "$AUTH_HEADER" "$PROXY_HEALTH_URL")"
    [[ "$status" == "502" ]] || fail "Caddy answered HTTP ${status} while the backend was stopped, and not 502"
    log="$(docker logs "$PROXY_CONTAINER" 2>&1)"
    grep --quiet "\"uri\":\"${HEALTH_PATH}\"" <<<"$log" || fail "Caddy's log has no entry for the failed request"
    ! grep --quiet "$TOKEN" <<<"$log" || fail "Caddy's log holds the access token"
}

check_refuses_to_start_without_token
docker network create "$NETWORK" >/dev/null
start_backend
wait_until_ready
start_proxy
check_runs_as_non_root
check_token_is_enforced
check_page_needs_no_token
check_proxy_enforces_token
check_sign_in_through_proxy
save_workout
stop_backend
check_proxy_log_has_no_token
start_backend
wait_until_ready
check_workout_survived
echo "Container smoke test passed."

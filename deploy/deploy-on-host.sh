#!/usr/bin/env bash
# Runs on the EC2 host as root, through SSM. Replaces the web folder that Caddy serves and the
# backend container with what the given image holds, as one version. If Caddy does not load the
# new configuration or the new backend does not become healthy, it restores the previous web
# folder and the previous image.
#
# The output reaches public GitHub Actions logs, so this prints neither the token nor container
# logs. Container logs are in CloudWatch.
#
# Usage: deploy-on-host.sh <image> <aws-region> <time-zone>
set -euo pipefail

readonly USAGE="Usage: deploy-on-host.sh <image> <aws-region> <time-zone>"
readonly IMAGE="${1:?$USAGE}"
readonly AWS_REGION="${2:?$USAGE}"
readonly TIME_ZONE="${3:?$USAGE}"

# These match infra/aws.
readonly CONTAINER="tyler-backend"
readonly PROXY_CONTAINER="caddy"
readonly NETWORK="tyler"
readonly DATA_MOUNT="/var/lib/tyler"
readonly WEB_ROOT="/opt/tyler"
readonly TOKEN_PARAMETER="/tyler/access-token"
readonly LOG_GROUP="/tyler/containers"

# The web folder holds the page and Caddy's configuration, as the image has them. Caddy sees the
# web root under the same path as the host does (start-proxy-on-host.sh).
readonly IMAGE_WEB_DIR="/app/web"
readonly WEB_DIR="${WEB_ROOT}/web"
readonly NEW_WEB_DIR="${WEB_ROOT}/web.new"
readonly PREVIOUS_WEB_DIR="${WEB_ROOT}/web.previous"
readonly CADDYFILE="${WEB_DIR}/caddy/Caddyfile.server"

readonly BACKEND_PORT=8080
readonly TOKEN_HEADER="X-Tyler-Token"
readonly HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/llm/settings"
# Longer than the 90 seconds the smoke test allows, because the host is a small burstable instance.
readonly READY_TIMEOUT_SECONDS=180
readonly REQUEST_TIMEOUT_SECONDS=10
readonly POLL_SECONDS=2
readonly STOP_GRACE_SECONDS=30
readonly LOG_HINT="See the ${CONTAINER} and ${PROXY_CONTAINER} streams in the ${LOG_GROUP} CloudWatch log group."
readonly LOCK_FILE="/run/tyler-deploy.lock"

fail() {
    echo "FAILED: $1" >&2
    exit 1
}

# A cancelled workflow leaves its command running here, so the workflow's own concurrency limit
# does not stop the next deployment from overlapping it. The lock ends when this script exits.
take_deployment_lock() {
    local lock_fd
    exec {lock_fd}>"$LOCK_FILE"
    flock --nonblock "$lock_fd" || fail "another deployment is still running on the host"
}

# Without the volume, Docker would create the directory on the root disk and the backend would
# start with empty data.
require_data_volume() {
    mountpoint --quiet "$DATA_MOUNT" || fail "${DATA_MOUNT} is not mounted"
}

# A host from before Caddy served the page has no web folder, and its Caddy could not see one.
# Stopping here leaves that host's backend running.
require_web_folder() {
    [[ -d "$WEB_DIR" ]] \
        || fail "${WEB_DIR} is missing, so this host cannot serve the page. Create the host again as infra/aws/README.md says."
}

pull_image() {
    aws ecr get-login-password --region "$AWS_REGION" \
        | docker login --username AWS --password-stdin "${IMAGE%%/*}" >/dev/null
    docker pull --quiet "$IMAGE" >/dev/null
}

# Copies the web folder out of the image, beside the one in use. The container is only created
# and never started. A deployment that was cut off can have left a copy behind.
copy_web_from_image() {
    local holder copied=true
    rm -rf "$NEW_WEB_DIR"
    holder="$(docker create "$IMAGE")"
    docker cp "${holder}:${IMAGE_WEB_DIR}" "$NEW_WEB_DIR" >/dev/null 2>&1 || copied=false
    docker rm "$holder" >/dev/null
    [[ "$copied" == true ]] \
        || fail "could not copy ${IMAGE_WEB_DIR} out of the image. An image from before the page was added has no such folder."
}

read_access_token() {
    TYLER_ACCESS_TOKEN="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
        --name "$TOKEN_PARAMETER" --query Parameter.Value --output text)"
    export TYLER_ACCESS_TOKEN
}

# Prints the image the current container runs, or nothing when there is no container.
current_image() {
    docker container inspect --format '{{.Config.Image}}' "$CONTAINER" 2>/dev/null || true
}

stop_backend() {
    docker stop --time "$STOP_GRACE_SECONDS" "$CONTAINER" >/dev/null
    docker rm "$CONTAINER" >/dev/null
}

start_backend() {
    docker run --init --detach --restart unless-stopped --name "$CONTAINER" --network "$NETWORK" \
        --publish "127.0.0.1:${BACKEND_PORT}:${BACKEND_PORT}" \
        --volume "${DATA_MOUNT}/backend:/data" \
        --env TYLER_ACCESS_TOKEN \
        --env TZ="$TIME_ZONE" \
        --log-driver awslogs \
        --log-opt awslogs-region="$AWS_REGION" \
        --log-opt awslogs-group="$LOG_GROUP" \
        --log-opt awslogs-stream="$CONTAINER" \
        "$1" >/dev/null
}

# Caddy takes the configuration only if it loads. Otherwise it keeps the one it runs, and the
# command fails. What the command prints goes to Caddy's own output, and so to CloudWatch,
# because this script's output is public.
load_proxy_configuration() {
    docker exec "$PROXY_CONTAINER" sh -c \
        "caddy reload --config '${CADDYFILE}' --adapter caddyfile >/proc/1/fd/2 2>&1"
}

# The previous web folder stays beside the new one until the deployment has succeeded, so that
# roll_back does not depend on what the previous image holds. A deployment that was cut off can
# have left an older one behind.
put_new_web_in_place() {
    rm -rf "$PREVIOUS_WEB_DIR" \
        && mv "$WEB_DIR" "$PREVIOUS_WEB_DIR" \
        && mv "$NEW_WEB_DIR" "$WEB_DIR" \
        && load_proxy_configuration
}

# Does nothing when the web folder was not replaced yet.
restore_previous_web() {
    [[ -d "$PREVIOUS_WEB_DIR" ]] || return 0
    rm -rf "$WEB_DIR"
    mv "$PREVIOUS_WEB_DIR" "$WEB_DIR"
    load_proxy_configuration || echo "Caddy did not load the previous configuration again." >&2
}

# Prints the HTTP status, or 000 when nothing answered.
health_status() {
    curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --output /dev/null --write-out '%{http_code}' \
        --header "${TOKEN_HEADER}: ${TYLER_ACCESS_TOKEN}" "$HEALTH_URL" || true
}

# The backend does not start unless the worker became ready, so a 200 proves both are up.
# A crash shows up as a restart, which ends the wait early.
wait_until_ready() {
    local deadline=$((SECONDS + READY_TIMEOUT_SECONDS))
    while ((SECONDS < deadline)); do
        [[ "$(health_status)" == "200" ]] && return 0
        [[ "$(docker inspect --format '{{.RestartCount}}' "$CONTAINER")" == "0" ]] || return 1
        sleep "$POLL_SECONDS"
    done
    return 1
}

remove_failed_backend() {
    docker rm --force "$CONTAINER" >/dev/null 2>&1 || true
}

# Brings back the previous web folder and the previous image, and ends the script: the deployment
# has failed whether or not they come back. The second argument says what failed.
roll_back() {
    local previous="$1" reason="$2"
    remove_failed_backend
    restore_previous_web
    [[ -n "$previous" ]] || fail "${reason} and there is no previous image. ${LOG_HINT}"
    echo "${reason^}. Restoring ${previous}"
    if start_backend "$previous" && wait_until_ready; then
        fail "${reason}, so the previous version was restored. ${LOG_HINT}"
    fi
    fail "${reason}, and the previous image did not become healthy either, so the backend is down. ${LOG_HINT}"
}

main() {
    take_deployment_lock
    require_data_volume
    require_web_folder
    pull_image
    copy_web_from_image
    read_access_token

    local previous
    previous="$(current_image)"
    if [[ -n "$previous" ]]; then
        stop_backend
    fi

    if ! put_new_web_in_place; then
        roll_back "$previous" "Caddy did not load the new configuration"
    fi
    if ! { start_backend "$IMAGE" && wait_until_ready; }; then
        roll_back "$previous" "the new image did not become healthy"
    fi

    rm -rf "$PREVIOUS_WEB_DIR"
    # Every image still in use stays, including the one the next deployment would roll back to.
    docker image prune --all --force >/dev/null
    echo "Deployed ${IMAGE}"
}

main

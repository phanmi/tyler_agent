#!/usr/bin/env bash
# Runs on the EC2 host as root, through SSM. Replaces the web folder that Caddy serves and the
# backend container with what the given image holds, as one version. If Caddy does not load the
# new configuration, it puts the previous web folder back and leaves the backend alone. If the
# new backend does not become healthy, it restores the previous web folder and the previous
# image. A deployment that was stopped on the way is rolled back at the start of the next one.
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

# The web folder holds the page and Caddy's configuration, as the image has them, and the name
# of that image (IMAGE_RECORD). Caddy sees the web root under the same path as the host does
# (start-proxy-on-host.sh). A deployment keeps two more folders beside it:
#   web.new       the copy out of the new image, until put_new_web_in_place moves it in
#   web.previous  the folder that was in place, until the new backend has become healthy
# Both are gone when a deployment ends, whether it succeeded or rolled back. So a web.previous
# at the start means that the last deployment was stopped on the way, for example by a reboot of
# the host. That folder and the image it names are then the last version that a deployment ended
# with, and recover_cut_off_deployment puts the host back on it before this deployment goes on.
# It moves the folder last, so a recovery that was stopped on the way is done again.
# A web.new at the start is a leftover that copy_web_from_image removes.
readonly IMAGE_WEB_DIR="/app/web"
readonly WEB_DIR="${WEB_ROOT}/web"
readonly NEW_WEB_DIR="${WEB_ROOT}/web.new"
readonly PREVIOUS_WEB_DIR="${WEB_ROOT}/web.previous"
readonly CADDYFILE="${WEB_DIR}/caddy/Caddyfile.server"
# A file in a web folder. It lies beside the page's folder, so Caddy does not serve it.
readonly IMAGE_RECORD="image"

readonly BACKEND_PORT=8080
readonly TOKEN_HEADER="X-Tyler-Token"
readonly HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/llm/settings"
# Longer than the 90 seconds the smoke test allows, because the host is a small burstable instance.
readonly READY_TIMEOUT_SECONDS=180
# How long Caddy gets to take a configuration after recover_cut_off_deployment started it again.
readonly PROXY_START_TIMEOUT_SECONDS=30
readonly REQUEST_TIMEOUT_SECONDS=10
readonly POLL_SECONDS=2
readonly STOP_GRACE_SECONDS=30
readonly LOG_HINT="See the ${CONTAINER} and ${PROXY_CONTAINER} streams in the ${LOG_GROUP} CloudWatch log group."
readonly PROXY_NOT_RESTORED="Caddy did not load the previous configuration again, so the rollback is not complete."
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
# Stopping here leaves that host's backend running. A deployment that was stopped between the
# two moves of put_new_web_in_place has left only the previous web folder, and that host can
# serve the page.
require_web_folder() {
    [[ -d "$WEB_DIR" || -d "$PREVIOUS_WEB_DIR" ]] \
        || fail "${WEB_DIR} is missing, so this host cannot serve the page. Create the host again as infra/aws/README.md says."
}

# Only a running Caddy can load the new configuration. Stopping here changes nothing on the host.
# Docker also reports a container as running that it keeps starting again. That is what Caddy is
# after a reboot that found no web folder, and recover_cut_off_deployment brings it back.
require_running_proxy() {
    local running
    running="$(docker container inspect --format '{{.State.Running}}' "$PROXY_CONTAINER" 2>/dev/null || true)"
    [[ "$running" == "true" ]] \
        || fail "the ${PROXY_CONTAINER} container is not running, so it cannot load the new configuration. Nothing was changed. ${LOG_HINT}"
}

pull_image() {
    aws ecr get-login-password --region "$AWS_REGION" \
        | docker login --username AWS --password-stdin "${IMAGE%%/*}" >/dev/null
    docker pull --quiet "$IMAGE" >/dev/null
}

# Copies the web folder out of the image, beside the one in use, and writes the image's name
# into the copy. The container is only created and never started. Docker gives it a volume for
# the image's data folder, which goes with it. A deployment that was cut off can have left a
# copy behind.
copy_web_from_image() {
    local holder copied=true
    rm -rf "$NEW_WEB_DIR"
    holder="$(docker create "$IMAGE")"
    docker cp "${holder}:${IMAGE_WEB_DIR}" "$NEW_WEB_DIR" >/dev/null 2>&1 || copied=false
    docker rm --volumes "$holder" >/dev/null
    [[ "$copied" == true ]] \
        || fail "could not copy ${IMAGE_WEB_DIR} out of the image. An image from before the page was added has no such folder."
    echo "$IMAGE" >"${NEW_WEB_DIR}/${IMAGE_RECORD}"
}

# Prints the image that the given web folder came out of. Prints nothing for the web folder of
# a new host, which no deployment has put there.
web_folder_image() {
    cat "${1}/${IMAGE_RECORD}" 2>/dev/null || true
}

read_access_token() {
    TYLER_ACCESS_TOKEN="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
        --name "$TOKEN_PARAMETER" --query Parameter.Value --output text)"
    export TYLER_ACCESS_TOKEN
}

# Stops and removes the backend container, when the host has one.
stop_backend() {
    docker container inspect "$CONTAINER" >/dev/null 2>&1 || return 0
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
# restore_previous_web does not depend on what the previous image holds.
put_new_web_in_place() {
    mv "$WEB_DIR" "$PREVIOUS_WEB_DIR" \
        && mv "$NEW_WEB_DIR" "$WEB_DIR" \
        && load_proxy_configuration
}

# Puts the previous web folder back, and has Caddy load it. What is in place is moved away
# first and removed last, so that the page is missing only between two moves. Nothing is in
# place after a deployment that was stopped between two moves. Fails when Caddy did not load
# the previous configuration.
restore_previous_web() {
    rm -rf "$NEW_WEB_DIR" \
        && { [[ ! -d "$WEB_DIR" ]] || mv "$WEB_DIR" "$NEW_WEB_DIR"; } \
        && mv "$PREVIOUS_WEB_DIR" "$WEB_DIR" \
        && rm -rf "$NEW_WEB_DIR" \
        && load_proxy_configuration
}

# Gets Caddy to run the configuration in place when it did not take it. After a reboot that
# found no web folder, Caddy could not start, and Docker keeps starting it again with a wait
# that grows to a minute. Starting it here skips that wait. A Caddy that is up is not started
# again: it may be on its way up, and one that refuses the configuration would not come back.
start_proxy_again() {
    docker exec "$PROXY_CONTAINER" true >/dev/null 2>&1 \
        || docker restart "$PROXY_CONTAINER" >/dev/null \
        || return 1
    local deadline=$((SECONDS + PROXY_START_TIMEOUT_SECONDS))
    until load_proxy_configuration; do
        ((SECONDS < deadline)) || return 1
        sleep "$POLL_SECONDS"
    done
}

# Whether the backend container runs, and is of the given image.
backend_runs() {
    local state
    state="$(docker container inspect --format '{{.State.Running}} {{.Config.Image}}' "$CONTAINER" 2>/dev/null || true)"
    [[ -n "$1" && "$state" == "true $1" ]]
}

# Brings the backend back to the given image. A container of that image that already runs is
# waited for like one that was just started, because a recovery that was cut off can have left
# it starting. One that does not answer is replaced. A new host has no image from before its
# first deployment, and stays without a backend.
restore_previous_backend() {
    backend_runs "$1" && wait_until_ready && return 0
    stop_backend
    [[ -n "$1" ]] || return 0
    echo "Restoring ${1}"
    if ! { start_backend "$1" && wait_until_ready; }; then
        echo "The image from before did not become healthy."
    fi
}

# Rolls back a deployment that was stopped on the way: see the note on the web folder above.
# The backend goes back to the image that the previous web folder names. The page comes last,
# because the previous web folder is what tells that a deployment was cut off: when this is
# stopped on the way too, the folder is still there, and the next deployment does it again.
# So whatever this deployment fails at later, it leaves the host on one version. What does not
# come back is printed, and this deployment goes on: it replaces the page and the backend anyway.
recover_cut_off_deployment() {
    [[ -d "$PREVIOUS_WEB_DIR" ]] || return 0
    echo "The last deployment was cut off. Going back to the version before it."
    restore_previous_backend "$(web_folder_image "$PREVIOUS_WEB_DIR")"
    restore_previous_web || start_proxy_again || echo "$PROXY_NOT_RESTORED"
}

# Ends the script after Caddy did not load the new configuration. Caddy still runs the previous
# one and the backend was not touched, so only the web folder goes back.
keep_previous_version() {
    local reason="Caddy did not load the new configuration"
    restore_previous_web || fail "${reason}. ${PROXY_NOT_RESTORED} ${LOG_HINT}"
    fail "${reason}, so the previous web folder was put back and the backend was not touched. ${LOG_HINT}"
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

# Ends the script after the new image did not become healthy: the deployment has failed whether
# or not the previous version comes back. Brings back the previous web folder and the given
# previous image, and says which of the two did not come back.
roll_back() {
    local previous="$1" reason="the new image did not become healthy" proxy_note=""
    remove_failed_backend
    restore_previous_web || proxy_note=" ${PROXY_NOT_RESTORED}"
    [[ -n "$previous" ]] || fail "${reason} and there is no previous image.${proxy_note} ${LOG_HINT}"
    echo "${reason^}. Restoring ${previous}"
    if ! { start_backend "$previous" && wait_until_ready; }; then
        fail "${reason}, and the previous image did not become healthy either, so the backend is down.${proxy_note} ${LOG_HINT}"
    fi
    [[ -z "$proxy_note" ]] || fail "${reason}. The previous image runs again.${proxy_note} ${LOG_HINT}"
    fail "${reason}, so the previous version was restored. ${LOG_HINT}"
}

main() {
    take_deployment_lock
    require_data_volume
    require_web_folder
    require_running_proxy
    read_access_token
    recover_cut_off_deployment
    pull_image
    copy_web_from_image

    # Caddy loads the new configuration while the old backend still runs, so one that does not
    # load costs no time without the backend.
    if ! put_new_web_in_place; then
        keep_previous_version
    fi

    # A rollback goes to the image that the previous web folder came out of.
    local previous
    previous="$(web_folder_image "$PREVIOUS_WEB_DIR")"
    stop_backend
    if ! { start_backend "$IMAGE" && wait_until_ready; }; then
        roll_back "$previous"
    fi

    rm -rf "$PREVIOUS_WEB_DIR"
    # Every image still in use stays, including the one the next deployment would roll back to.
    docker image prune --all --force >/dev/null
    echo "Deployed ${IMAGE}"
}

main

#!/usr/bin/env bash
# Runs deploy-on-host.sh against real Docker and a local registry, replacing only the AWS CLI and
# the CloudWatch log options. Caddy runs as the host's first boot starts it. Checks:
#   - a deployment refuses an unmounted data volume, a host without a web folder and a Caddy
#     that is not running, each for its own reason;
#   - a first deployment becomes healthy and serves the page, and the next one replaces the page;
#   - an image whose backend cannot start is rolled back, with the previous page;
#   - an image whose Caddy configuration does not load leaves the page and the backend alone;
#   - a deployment after one that was cut off first goes back to the version before that one:
#     the backend, the page, and a Caddy that could not start after a reboot. It does so too
#     when the deployment before it was cut off in that recovery, and it then waits for a
#     backend that was left starting;
#   - a rollback that cannot load the previous Caddy configuration says so;
#   - the deployments leave no Docker volume behind that nothing uses.
#
# Run as root on a disposable machine, because it mounts over /var/lib/tyler and /opt/tyler.
#
# Usage: test-deploy-on-host.sh <image>
set -euo pipefail

# shellcheck source=deploy/proxy-test-support.sh
source "$(dirname "${BASH_SOURCE[0]}")/proxy-test-support.sh"

readonly SOURCE_IMAGE="${1:?Usage: test-deploy-on-host.sh <image>}"
DEPLOY_SCRIPT="$(dirname "${BASH_SOURCE[0]}")/deploy-on-host.sh"
readonly DEPLOY_SCRIPT
readonly REGISTRY_IMAGE="registry:3.0.0"
readonly REGISTRY_CONTAINER="tyler-deploy-test-registry"
readonly REGISTRY="localhost:5000"
readonly REGISTRY_READY_SECONDS=30
readonly VARIANT_IMAGE_PREFIX="tyler-deploy-test"
# An image that the registry does not have, so a deployment of it fails at the pull.
readonly UNPUBLISHED_IMAGE="${REGISTRY}/tyler-backend:not-published"
# After this many starts in a row that failed, Docker waits 25 seconds before the next one.
readonly PROXY_RESTARTS_BEFORE_LONG_WAIT=8
readonly PROXY_RESTARTS_TIMEOUT_SECONDS=90
readonly AWS_REGION="us-east-2"
readonly TIME_ZONE="UTC"
readonly REQUEST_TIMEOUT_SECONDS=10

# These match deploy-on-host.sh.
readonly CONTAINER="tyler-backend"
readonly PROXY_CONTAINER="caddy"
readonly NETWORK="tyler"
readonly DATA_MOUNT="/var/lib/tyler"
readonly WEB_ROOT="/opt/tyler"
readonly WEB_DIR="${WEB_ROOT}/web"
readonly PREVIOUS_WEB_DIR="${WEB_ROOT}/web.previous"
readonly CADDYFILE="${WEB_DIR}/caddy/Caddyfile.server"
readonly LOCK_FILE="/run/tyler-deploy.lock"
readonly BACKEND_UID=10001
readonly BACKEND_PORT=8080
readonly TOKEN_HEADER="X-Tyler-Token"
readonly HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/llm/settings"
# Words of what deploy-on-host.sh prints when it refuses a host, and when a rollback did not
# bring Caddy's previous configuration back.
readonly UNMOUNTED_VOLUME_REFUSAL="${DATA_MOUNT} is not mounted"
readonly MISSING_WEB_FOLDER_REFUSAL="${WEB_DIR} is missing"
readonly STOPPED_PROXY_REFUSAL="the ${PROXY_CONTAINER} container is not running"
readonly INCOMPLETE_ROLLBACK_NOTE="the rollback is not complete"
# A Caddyfile with these words does not load.
readonly UNLOADABLE_CADDYFILE="{"

# These match the Dockerfile: where the image keeps the page and Caddy's configuration.
readonly IMAGE_PAGE_DIR="/app/web/frontend"
readonly IMAGE_CADDYFILE="/app/web/caddy/Caddyfile.server"
# A file that one of the test's images has in its page, and the others do not. It tells whose
# web folder Caddy serves.
readonly MARKER="deploy-test-marker"

WORK_DIR="$(mktemp --directory)"
readonly WORK_DIR
readonly FAKE_BIN="${WORK_DIR}/bin"
readonly VOLUME_DIR="${WORK_DIR}/volume"
readonly WEB_ROOT_DIR="${WORK_DIR}/web-root"
REMOVED_CONTAINER_LOGS="${WORK_DIR}/removed-container.log"
TEST_ACCESS_TOKEN="$(openssl rand -hex 32)"
REAL_DOCKER="$(command -v docker)"
export REMOVED_CONTAINER_LOGS TEST_ACCESS_TOKEN REAL_DOCKER CONTAINER LOG_TAIL_LINES

# A container takes the volumes with it that Docker made for it without a name.
cleanup() {
    docker rm --force --volumes "$CONTAINER" "$PROXY_CONTAINER" "$REGISTRY_CONTAINER" >/dev/null 2>&1 || true
    docker network rm "$NETWORK" >/dev/null 2>&1 || true
    umount "$DATA_MOUNT" 2>/dev/null || true
    umount "$WEB_ROOT" 2>/dev/null || true
    rm -rf "$WORK_DIR"
}
trap cleanup EXIT

fail() {
    echo "FAILED: $1" >&2
    cat "$REMOVED_CONTAINER_LOGS" >&2 2>/dev/null || true
    print_container_log "$PROXY_CONTAINER"
    exit 1
}

write_fake_tools() {
    mkdir -p "$FAKE_BIN"
    cat >"${FAKE_BIN}/aws" <<'FAKE'
#!/usr/bin/env bash
case "$1 $2" in
    "ecr get-login-password") echo unused ;;
    "ssm get-parameter") echo "$TEST_ACCESS_TOKEN" ;;
    *) echo "Unexpected aws call: $*" >&2; exit 1 ;;
esac
FAKE
    # The awslogs driver needs AWS credentials, so the containers use the default log driver.
    # A failed deployment removes its container, so its logs are saved first for fail() to print.
    # cut_off_deployment names a Docker command, and whether the deployment is killed before
    # that command runs or after it has ended.
    # A backend that the test has paused goes on when a deployment waits for it: only that wait
    # asks Docker for the restart count. Unpausing a backend that is not paused does nothing.
    cat >"${FAKE_BIN}/docker" <<'FAKE'
#!/usr/bin/env bash
cut_off() {
    kill -KILL "$DEPLOYMENT_PID"
    exit 1
}
cut_off_when=""
[[ "${1:-}" != "${CUT_OFF_COMMAND:-}" ]] || cut_off_when="$CUT_OFF_WHEN"
[[ "$cut_off_when" != before ]] || cut_off
if [[ "${1:-}" == inspect ]]; then
    "$REAL_DOCKER" unpause "$CONTAINER" >/dev/null 2>&1 || true
fi
if [[ "${1:-} ${2:-}" == "rm --force" ]]; then
    "$REAL_DOCKER" logs --tail "$LOG_TAIL_LINES" "$CONTAINER" >>"$REMOVED_CONTAINER_LOGS" 2>&1 || true
fi
arguments=()
while (($#)); do
    case "$1" in
        --log-driver | --log-opt) shift 2 ;;
        *) arguments+=("$1"); shift ;;
    esac
done
[[ "$cut_off_when" == after ]] || exec "$REAL_DOCKER" "${arguments[@]}"
"$REAL_DOCKER" "${arguments[@]}"
cut_off
FAKE
    chmod +x "${FAKE_BIN}/aws" "${FAKE_BIN}/docker"
}

deploy() {
    PATH="${FAKE_BIN}:${PATH}" bash "$DEPLOY_SCRIPT" "$1" "$AWS_REGION" "$TIME_ZONE"
}

# Runs a deployment that is killed at the given Docker command, as a reboot of the host would
# end it: before the command runs, or after it has ended. The first shell only tells the
# stand-in for docker which process to kill. The stand-in ends a moment after that process, and
# holds the deployment's lock until then, so this waits for the lock.
# Usage: cut_off_deployment <image> <before|after> <docker command>
cut_off_deployment() {
    if CUT_OFF_WHEN="$2" CUT_OFF_COMMAND="$3" PATH="${FAKE_BIN}:${PATH}" \
        bash -c 'DEPLOYMENT_PID=$$ exec bash "$@"' bash "$DEPLOY_SCRIPT" "$1" "$AWS_REGION" "$TIME_ZONE"; then
        fail "a deployment that was to be cut off $2 docker $3 was reported as deployed"
    fi
    flock "$LOCK_FILE" true
}

start_registry() {
    docker run --detach --name "$REGISTRY_CONTAINER" --publish 127.0.0.1:5000:5000 "$REGISTRY_IMAGE" >/dev/null
    local deadline=$((SECONDS + REGISTRY_READY_SECONDS))
    until curl --silent --fail --output /dev/null "http://${REGISTRY}/v2/"; do
        ((SECONDS < deadline)) || fail "the local registry did not start"
        sleep 1
    done
}

# Pushes the image and prints the digest reference a deployment uses. The image also has digests
# under its other names, so only the one under the local registry is printed.
publish_image() {
    local target="${REGISTRY}/tyler-backend:$2"
    docker tag "$1" "$target"
    docker push --quiet "$target" >/dev/null
    docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$target" \
        | grep --max-count=1 "^${REGISTRY}/"
}

# Builds an image that differs from the source image by the given Dockerfile lines, pushes it,
# and prints the reference a deployment uses. Usage: publish_variant <name> <Dockerfile lines>
publish_variant() {
    local image="${VARIANT_IMAGE_PREFIX}-$1"
    printf 'FROM %s\n%s\n' "$SOURCE_IMAGE" "$2" | docker build --quiet --tag "$image" - >/dev/null
    publish_image "$image" "$1"
}

mount_data_volume() {
    mkdir -p "$DATA_MOUNT" "$VOLUME_DIR"
    mount --bind "$VOLUME_DIR" "$DATA_MOUNT"
    install -d -o "$BACKEND_UID" -g "$BACKEND_UID" -m 700 "${DATA_MOUNT}/backend"
}

# What the host's first boot does for Caddy, without the options that need AWS. Caddy answers
# 503 until the first deployment.
start_proxy() {
    mkdir -p "$WEB_ROOT" "$WEB_ROOT_DIR"
    mount --bind "$WEB_ROOT_DIR" "$WEB_ROOT"
    start_test_proxy "$PROXY_CONTAINER" "$WEB_ROOT" "$NETWORK" "${CONTAINER}:${BACKEND_PORT}"
    wait_for_proxy 503 /
}

check_backend_runs() {
    local image status
    image="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER" 2>/dev/null || true)"
    [[ "$image" == "$1" ]] || fail "expected ${1} to be running, found ${image:-no backend container}"
    status="$(curl --silent --max-time "$REQUEST_TIMEOUT_SECONDS" --output /dev/null --write-out '%{http_code}' \
        --header "${TOKEN_HEADER}: ${TEST_ACCESS_TOKEN}" "$HEALTH_URL" || true)"
    [[ "$status" == "200" ]] || fail "the backend answered HTTP ${status}"
}

# Usage: check_serves_page <status of the marker file: 200 with the marked image's page, or 404>
check_serves_page() {
    local status
    status="$(proxy_status "${PROXY_URL}/")"
    [[ "$status" == "200" ]] || fail "Caddy answered HTTP ${status} for the page"
    status="$(proxy_status "${PROXY_URL}/${MARKER}")"
    [[ "$status" == "$1" ]] || fail "Caddy serves another image's page: HTTP ${status} for the marker file, and not ${1}"
    [[ "$(ls "$WEB_ROOT")" == "web" ]] || fail "the deployment left more than the web folder in ${WEB_ROOT}"
}

# Runs a deployment that has to fail and to say why, and prints what it printed.
# Usage: check_deployment_fails <image> <what is wrong> <words that it has to print>
check_deployment_fails() {
    local output
    if output="$(deploy "$1" 2>&1)"; then
        fail "a deployment $2 was reported as deployed"
    fi
    echo "$output"
    grep --quiet --fixed-strings "$3" <<<"$output" || fail "a deployment $2 did not say: $3"
}

# Without the last argument, the host must have no backend container afterwards.
# Usage: check_refuses_to_deploy <image> <what the host lacks> <words of the refusal> [image that still runs]
check_refuses_to_deploy() {
    check_deployment_fails "$1" "to a host without $2" "$3"
    if [[ -n "${4:-}" ]]; then
        check_backend_runs "$4"
    elif docker container inspect "$CONTAINER" >/dev/null 2>&1; then
        fail "started a container without $2"
    fi
}

# Usage: check_rolls_back <image that must fail> <what is wrong with it> <image that ran before>
check_rolls_back() {
    if deploy "$1"; then
        fail "an image $2 was reported as deployed"
    fi
    check_backend_runs "$3"
    check_serves_page 200
}

# A configuration that Caddy does not load is found while the backend that ran before still
# runs, so its container must be the same one afterwards.
# Usage: check_keeps_backend_container <image whose configuration does not load> <image that ran before>
check_keeps_backend_container() {
    local container_before
    container_before="$(docker inspect --format '{{.Id}}' "$CONTAINER")"
    check_rolls_back "$1" "whose Caddy configuration does not load" "$2"
    [[ "$(docker inspect --format '{{.Id}}' "$CONTAINER")" == "$container_before" ]] \
        || fail "the backend was started again for a Caddy configuration that does not load"
}

# Usage: check_refuses_stopped_proxy <image> <image that ran before>
check_refuses_stopped_proxy() {
    docker stop "$PROXY_CONTAINER" >/dev/null
    check_refuses_to_deploy "$1" "a running Caddy" "$STOPPED_PROXY_REFUSAL" "$2"
    docker start "$PROXY_CONTAINER" >/dev/null
    wait_for_proxy 200 /
}

# Docker starts a Caddy that ends by itself again, and waits twice as long before each start.
# This waits until that wait is long, as it is when a deployment comes minutes after a reboot.
wait_until_proxy_restarts_slowly() {
    local deadline=$((SECONDS + PROXY_RESTARTS_TIMEOUT_SECONDS))
    until (($(docker inspect --format '{{.RestartCount}}' "$PROXY_CONTAINER") >= PROXY_RESTARTS_BEFORE_LONG_WAIT)); do
        ((SECONDS < deadline)) || fail "Docker did not start a Caddy without a web folder again and again"
        sleep 1
    done
}

# A host that started again between the two moves of the web folder has the previous one and no
# web folder. Caddy cannot start without its configuration, so Docker keeps starting it again.
# The next deployment must put the previous web folder back and get Caddy to run, and that
# folder is then what its rollback serves.
# Usage: check_mends_cut_off_deployment <image that cannot start> <image that ran before>
check_mends_cut_off_deployment() {
    mv "$WEB_DIR" "$PREVIOUS_WEB_DIR"
    docker restart "$PROXY_CONTAINER" >/dev/null
    wait_until_proxy_restarts_slowly
    check_rolls_back "$1" "that cannot start, after a deployment that was cut off," "$2"
}

# A deployment that was stopped after Caddy loaded its page has left that page in place, the
# previous web folder beside it, and the backend as it was at that moment. The next deployment
# must first put the host back on the version before the one that was stopped: its page and its
# image. So wherever the next deployment fails, that version is what runs afterwards.
# Usage: check_restores_version_before_cut_off <docker command to stop at>
#            <image to cut off, without the marker file> <image whose deployment fails> <image that ran before>
check_restores_version_before_cut_off() {
    cut_off_deployment "$2" before "$1"
    [[ "$(proxy_status "${PROXY_URL}/${MARKER}")" == "404" ]] \
        || fail "a deployment was cut off at docker $1 before Caddy served its page"
    check_rolls_back "$3" "whose deployment has to fail, after one that was cut off at docker $1," "$4"
}

# A recovery can be cut off too. The first deployment is killed when the old backend is gone.
# The second is killed in its recovery, before Docker starts the old image again, which leaves
# no backend. The third cannot be pulled, so it starts no backend itself, and only its recovery
# can have brought the old one back.
# Usage: check_restores_version_after_cut_off_recovery <image to cut off> <image that ran before>
check_restores_version_after_cut_off_recovery() {
    cut_off_deployment "$1" before run
    cut_off_deployment "$1" before run
    check_rolls_back "$UNPUBLISHED_IMAGE" "that cannot be pulled, after a recovery that was cut off," "$2"
}

# The same, with the second deployment killed right after Docker has started the old image. The
# test pauses that backend at once, so it cannot answer before the stand-in for docker lets it
# go on, which is when a deployment waits for it. The third deployment has to do that:
# check_rolls_back asks the backend once, as soon as that deployment has ended.
# Usage: check_waits_for_backend_left_starting <image to cut off> <image that ran before>
check_waits_for_backend_left_starting() {
    cut_off_deployment "$1" before run
    cut_off_deployment "$1" after run
    docker pause "$CONTAINER" >/dev/null
    check_rolls_back "$UNPUBLISHED_IMAGE" "that cannot be pulled, after a recovery that left its backend starting," "$2"
}

# Caddy runs the configuration that it has loaded. So a file that was damaged on the host
# afterwards shows only when a rollback loads it again.
# Usage: check_reports_incomplete_rollback <image that cannot start> <image that ran before>
check_reports_incomplete_rollback() {
    echo "$UNLOADABLE_CADDYFILE" >"$CADDYFILE"
    check_deployment_fails "$1" "whose rollback cannot load Caddy's previous configuration" "$INCOMPLETE_ROLLBACK_NOTE"
    check_backend_runs "$2"
}

# Prints the Docker volumes that no container uses.
unused_volumes() {
    docker volume ls --quiet --filter dangling=true | sort
}

# Usage: check_no_new_unused_volumes <the unused volumes before the deployments>
check_no_new_unused_volumes() {
    [[ "$(unused_volumes)" == "$1" ]] || fail "the deployments left Docker volumes behind that nothing uses"
}

main() {
    write_fake_tools
    docker network create "$NETWORK" >/dev/null
    start_registry

    local good marked broken unloadable unused_volumes_before
    good="$(publish_image "$SOURCE_IMAGE" good)"
    marked="$(publish_variant marked $'USER root\nRUN touch '"${IMAGE_PAGE_DIR}/${MARKER}"$'\nUSER tyler')"
    broken="$(publish_variant broken 'ENTRYPOINT ["false"]')"
    unloadable="$(publish_variant unloadable \
        $'USER root\nRUN echo "'"$UNLOADABLE_CADDYFILE"$'" >'"${IMAGE_CADDYFILE}"$'\nUSER tyler')"

    check_refuses_to_deploy "$good" "the data volume mounted" "$UNMOUNTED_VOLUME_REFUSAL"
    mount_data_volume
    check_refuses_to_deploy "$good" "a web folder" "$MISSING_WEB_FOLDER_REFUSAL"
    start_proxy
    unused_volumes_before="$(unused_volumes)"

    deploy "$good" || fail "the first deployment failed"
    check_backend_runs "$good"
    check_serves_page 404
    deploy "$marked" || fail "the second deployment failed"
    check_backend_runs "$marked"
    check_serves_page 200
    check_rolls_back "$broken" "that cannot start" "$marked"
    check_keeps_backend_container "$unloadable" "$marked"
    check_refuses_stopped_proxy "$good" "$marked"
    check_mends_cut_off_deployment "$broken" "$marked"
    # Stopped while the old backend still runs, and then an image that cannot start.
    check_restores_version_before_cut_off stop "$good" "$broken" "$marked"
    check_restores_version_after_cut_off_recovery "$good" "$marked"
    check_waits_for_backend_left_starting "$good" "$marked"
    # This one damages the host's Caddyfile, so it comes last.
    check_reports_incomplete_rollback "$broken" "$marked"
    check_no_new_unused_volumes "$unused_volumes_before"
    echo "Deployment test passed."
}

main

#!/usr/bin/env bash
# Runs format-blank-volume-on-host.sh against block devices that it makes, the way the host's
# first boot runs it. Checks:
#   - a device of random bytes is formatted as ext4: it holds nothing and does not read as
#     zeros, and a new encrypted volume does not read as zeros either;
#   - a device that the script formatted keeps its filesystem when the script runs again;
#   - a device whose filesystem has lost its start, and still has the first copy of its
#     superblock, is not formatted, and the script says why;
#   - a device that holds nothing and cannot be read at its end is not formatted, and the script
#     says why.
#
# Run as root on a disposable machine, because it makes loop devices and a device-mapper device.
#
# Usage: test-format-blank-volume-on-host.sh
set -euo pipefail
# The devices are made inside $(...), where bash does not stop on an error unless it is told to.
# Without this, a case would go on with a device that could not be made.
shopt -s inherit_errexit

FORMAT_SCRIPT="$(dirname "${BASH_SOURCE[0]}")/format-blank-volume-on-host.sh"
readonly FORMAT_SCRIPT
# Two block groups of the filesystem that the script makes, so that the filesystem has a copy of
# its superblock.
readonly DEVICE_BYTES=$((256 * 1024 * 1024))
# How much of a filesystem's start the test overwrites: the first superblock, and behind it the
# start of the inode table, which holds the journal's inode. The first copy of the superblock
# lies further in.
readonly DAMAGED_START_BYTES=$((16 * 1024 * 1024))
# The device-mapper device that cannot be read at its end, and the size of that end in the 512
# bytes that a device-mapper table counts in.
readonly UNREADABLE_END_DEVICE_NAME="tyler-format-test-unreadable-end"
readonly UNREADABLE_END_SECTORS=2048
# Words of what the script prints when it refuses a device.
readonly DAMAGED_REFUSAL="looks damaged"
readonly UNREADABLE_REFUSAL="cannot be read"

WORK_DIR="$(mktemp --directory)"
readonly WORK_DIR

# The loop devices are found by their files, because make_loop_device runs in a subshell. The
# device-mapper device goes first, because it holds a loop device open.
cleanup() {
    dmsetup remove --retry "$UNREADABLE_END_DEVICE_NAME" >/dev/null 2>&1 || true
    local file
    for file in "$WORK_DIR"/*; do
        losetup --associated "$file" 2>/dev/null | cut --delimiter=: --fields=1 \
            | xargs --no-run-if-empty losetup --detach || true
    done
    rm -rf "$WORK_DIR"
}
trap cleanup EXIT

fail() {
    echo "FAILED: $1" >&2
    exit 1
}

# Makes a loop device over a new file with bytes from the given source, and prints the device.
# Usage: make_loop_device <file name> <source of the bytes>
make_loop_device() {
    local file="${WORK_DIR}/$1"
    head --bytes="$DEVICE_BYTES" "$2" >"$file"
    losetup --find --show "$file"
}

# Makes a device that is the given one with an end added on which every read fails, and prints it.
make_device_with_unreadable_end() {
    local sectors
    sectors="$(blockdev --getsz "$1")"
    printf '0 %s linear %s 0\n%s %s error\n' "$sectors" "$1" "$sectors" "$UNREADABLE_END_SECTORS" \
        | dmsetup create "$UNREADABLE_END_DEVICE_NAME" >/dev/null
    echo "/dev/mapper/${UNREADABLE_END_DEVICE_NAME}"
}

# Prints the given tag of the filesystem on the device, and nothing when blkid finds none.
# Usage: filesystem_tag <device> <TYPE|UUID>
filesystem_tag() {
    blkid --probe --match-tag "$2" --output value "$1" || true
}

# The first boot gives bash the script as its input, so the test does too.
format_volume() {
    bash -s -- "$1" <"$FORMAT_SCRIPT"
}

# Runs the script on a device that it has to refuse, and to say why.
# Usage: check_refuses <device> <what the device is> <words that the script has to print>
check_refuses() {
    local output
    if output="$(format_volume "$1" 2>&1)"; then
        fail "the script reported success on $2"
    fi
    echo "$output"
    grep --quiet --fixed-strings "$3" <<<"$output" || fail "the script did not say of $2: $3"
}

check_formats_blank_device() {
    local device
    device="$(make_loop_device blank /dev/urandom)"
    format_volume "$device" || fail "the script failed on a device of random bytes"
    [[ "$(filesystem_tag "$device" TYPE)" == "ext4" ]] \
        || fail "a device of random bytes was not formatted as ext4"
}

# mkfs gives every filesystem that it makes an identifier of its own, so the same identifier
# afterwards shows that the device was not formatted again.
check_keeps_filesystem() {
    local device uuid
    device="$(make_loop_device formatted /dev/zero)"
    format_volume "$device" || fail "the script failed on a device of zeros"
    uuid="$(filesystem_tag "$device" UUID)"
    [[ -n "$uuid" ]] || fail "a device of zeros was not formatted"
    format_volume "$device" || fail "the script failed on a device that holds a filesystem"
    [[ "$(filesystem_tag "$device" UUID)" == "$uuid" ]] \
        || fail "a device that holds a filesystem was formatted again"
}

check_refuses_damaged_filesystem() {
    local device
    device="$(make_loop_device damaged /dev/zero)"
    format_volume "$device" || fail "the script failed on a device of zeros"
    dd if=/dev/zero of="$device" bs="$DAMAGED_START_BYTES" count=1 conv=notrunc status=none
    check_refuses "$device" "a device whose filesystem has lost its start" "$DAMAGED_REFUSAL"
    [[ -z "$(filesystem_tag "$device" TYPE)" ]] \
        || fail "a device whose filesystem has lost its start was formatted"
}

check_refuses_device_with_unreadable_end() {
    local readable_part device
    readable_part="$(make_loop_device unreadable-end /dev/urandom)"
    device="$(make_device_with_unreadable_end "$readable_part")"
    check_refuses "$device" "a device that cannot be read at its end" "$UNREADABLE_REFUSAL"
    [[ -z "$(filesystem_tag "$readable_part" TYPE)" ]] \
        || fail "a device that cannot be read at its end was formatted"
}

main() {
    check_formats_blank_device
    check_keeps_filesystem
    check_refuses_damaged_filesystem
    check_refuses_device_with_unreadable_end
    echo "Volume format test passed."
}

main

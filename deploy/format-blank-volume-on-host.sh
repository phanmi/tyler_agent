#!/usr/bin/env bash
# Formats a volume as ext4 when it holds nothing, and leaves a volume alone that holds anything.
# So a new data volume gets its filesystem, and a replaced host keeps the existing data.
#
# The host runs this once, on its first boot: Terraform puts this file into
# infra/aws/bootstrap.sh.tftpl. test-format-blank-volume-on-host.sh runs it against devices that
# it makes.
#
# Usage: format-blank-volume-on-host.sh <device>
set -euo pipefail

readonly USAGE="Usage: format-blank-volume-on-host.sh <device>"
readonly DEVICE="${1:?$USAGE}"

# How much of the volume is read before it is probed.
readonly READ_CHECK_BYTES=1048576
# What blkid's probe exits with, as blkid(8) says: a signature of a filesystem, of a partition
# table or of the like was found, or none was.
readonly PROBE_FOUND_SIGNATURE=0
readonly PROBE_FOUND_NOTHING=2

fail() {
    echo "FAILED: $1" >&2
    exit 1
}

# The probe finds no signature on a volume that cannot be read, as on a blank one. So the volume
# is read first, and one that cannot be read is never taken for a blank one.
require_readable_volume() {
    head --bytes="$READ_CHECK_BYTES" "$DEVICE" >/dev/null \
        || fail "${DEVICE} cannot be read, so it was not formatted"
}

# A new encrypted volume does not read as zeros, so what tells a blank volume is that the probe
# finds nothing on it. mkfs gets no input, because bash reads this script from its own input on
# the first boot.
format_blank_volume() {
    local status=0
    blkid --probe "$DEVICE" >/dev/null || status=$?
    case "$status" in
        "$PROBE_FOUND_SIGNATURE")
            echo "${DEVICE} holds a filesystem or another signature, so it was not formatted"
            ;;
        "$PROBE_FOUND_NOTHING")
            mkfs.ext4 -q "$DEVICE" </dev/null
            echo "Formatted ${DEVICE} as ext4"
            ;;
        *)
            fail "blkid could not tell what ${DEVICE} holds (exit ${status}), so it was not formatted"
            ;;
    esac
}

require_readable_volume
format_blank_volume

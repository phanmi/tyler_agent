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
readonly BLANK_CHECK_BYTES=1048576

# Formats only a volume that reads as zeros, so a replaced host keeps the existing data.
# cmp fails on a read error, so an unreadable volume is never mistaken for a blank one.
if cmp --silent --bytes="$BLANK_CHECK_BYTES" "$DEVICE" /dev/zero; then
    mkfs.ext4 "$DEVICE"
fi

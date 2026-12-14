#!/usr/bin/env bash
# Formats a volume as ext4 when it holds nothing, and leaves a volume alone that holds anything.
# So a new data volume gets its filesystem, and a replaced host keeps the existing data.
#
# A new encrypted volume does not read as zeros, so what tells a blank volume is that blkid finds
# no signature on it. blkid finds none either on a volume that it cannot read, and on a
# filesystem whose first superblock is damaged. So a volume without a signature is formatted only
# after every byte of it was read, blkid then found no signature again, and no copy of an ext4
# superblock was found on it.
#
# The host runs this once, on its first boot: Terraform puts this file into
# infra/aws/bootstrap.sh.tftpl. test-format-blank-volume-on-host.sh runs it against devices that
# it makes.
#
# Usage: format-blank-volume-on-host.sh <device>
set -euo pipefail

readonly USAGE="Usage: format-blank-volume-on-host.sh <device>"
readonly DEVICE="${1:?$USAGE}"

# What blkid's probe exits with, as blkid(8) says: a signature of a filesystem, of a partition
# table or of the like was found, or none was.
readonly PROBE_FOUND_SIGNATURE=0
readonly PROBE_FOUND_NOTHING=2
# The size of a block of the filesystem that this script makes. ext4 keeps the first copy of its
# superblock at the start of its second block group, and a group has 8 blocks for each byte of
# a block.
readonly BLOCK_BYTES=4096
readonly SUPERBLOCK_COPY_BYTE=$((8 * BLOCK_BYTES * BLOCK_BYTES))
# blkid looks for a superblock this far into what it probes, which is where the first superblock
# of a filesystem lies.
readonly FIRST_SUPERBLOCK_BYTE=1024

fail() {
    echo "FAILED: $1" >&2
    exit 1
}

# Succeeds when blkid finds a signature in the volume from the given byte on, and fails when it
# finds none.
# Usage: holds_signature_from <byte>
holds_signature_from() {
    local status=0
    blkid --probe --offset "$1" "$DEVICE" >/dev/null || status=$?
    case "$status" in
        "$PROBE_FOUND_SIGNATURE") return 0 ;;
        "$PROBE_FOUND_NOTHING") return 1 ;;
        *) fail "blkid could not tell what ${DEVICE} holds from byte $1 on (exit ${status}), so it was not formatted" ;;
    esac
}

# Reading every byte takes as long as reading the volume once.
require_readable_volume() {
    cat "$DEVICE" >/dev/null || fail "${DEVICE} cannot be read in full, so it was not formatted"
}

# Succeeds when the volume holds a signature, and such a volume is not read in full. blkid reads
# the volume in several places, and reports a read that failed as no signature. So finding none
# counts only when every byte of the volume could be read, and blkid then finds none again.
holds_signature() {
    holds_signature_from 0 && return 0
    require_readable_volume
    holds_signature_from 0
}

# e2fsck can still repair a filesystem whose first superblock is damaged, from a copy of the
# superblock. blkid finds the copy as it finds a first superblock, when it probes from the byte
# on that puts the copy in that place. The copy is looked for where a filesystem has it that
# this script made.
require_no_superblock_copy() {
    if holds_signature_from "$((SUPERBLOCK_COPY_BYTE - FIRST_SUPERBLOCK_BYTE))"; then
        fail "${DEVICE} has no signature at its start, and has one where ext4 keeps the first copy of its superblock. So its filesystem looks damaged, and it was not formatted. e2fsck can repair a filesystem from that copy, with its option -b."
    fi
}

# mkfs gets no input, because bash reads this script from its own input on the first boot.
format_volume() {
    mkfs.ext4 -q -b "$BLOCK_BYTES" "$DEVICE" </dev/null
    echo "Formatted ${DEVICE} as ext4"
}

main() {
    if holds_signature; then
        echo "${DEVICE} holds a filesystem or another signature, so it was not formatted"
        return 0
    fi
    require_no_superblock_copy
    format_volume
}

main

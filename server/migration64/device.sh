#!/bin/bash
# Moves a device running balenaOS raspberrypi3 (32-bit, armv7hf) to 64-bit (aarch64) in place: a Raspberry
# Pi 3 B/B+ to raspberrypi3-64, a Zero 2 W (its 32-bit OS is raspberrypi3 too) to raspberrypi0-2w-64,
# without reflashing and without running any aarch64 code on the 32-bit OS (which is why a regular host OS
# update cannot do it: hostapp-update runs the new OS's hooks, aarch64 binaries, on the armv7 kernel).
#
# Runs on the device's host OS, as root. The dashboard's server uploads and starts it (runner.ts), as a systemd unit, so
# that it goes on without the SSH connection:
#   status    read only, one JSON line: what the device is and how far the migration has come
#   prepare   download + verify the image, back up the boot files. The device still boots 32-bit.
#   commit    write the inactive root partition and the boot partition. No reboot. Then the server switches the device
#             in the API (device type, aarch64 Supervisor, host OS release) and reboots it.
#   finish    on the 64-bit OS: write a report to the logs and remove the image (~600 MB)
#   reset     after a rollback to 32-bit: forget the failed attempt, so that it can start again
#
# Every run is logged to /mnt/data/migrate64-logs/<UTC time>-<command>.log, ends with a state snapshot, and refreshes
# /mnt/data/migrate64-logs/bundle.tar.gz (all logs), which the dashboard offers as a download.
#
# commit does what a regular HUP does (hostapp-update + hooks 1-bootfiles, 80-rollback, 99-resin-uboot):
#  - the official image's resin-rootA partition (a complete hostapp sysroot) is written to the inactive root
#  - the image's boot files go to /mnt/boot, except config.json, config.txt, extra_uEnv.txt, splash logo
#  - kernel7.img is removed: while it exists the Pi 3 firmware boots the 32-bit u-boot, else kernel8.img
#  - rollback breadcrumbs + upgrade_available=1 as in a HUP: rollback-health in the new OS can return to
#    32-bit (it re-runs the old OS's hooks, which restore kernel7.img and the 32-bit boot.scr).
#    If the new OS does not boot at all there is NO remote rollback: SD card to a PC, see rollback-32bit/README.txt.
set -euo pipefail

# balena's image download (api.balena-cloud.com/download) always starts at the beginning. The same file can be put
# together from the parts of the image, which are served with ranges: a gzip header, the parts one after the other, and
# the end of the gzip file (last block, checksum, size). So a broken download continues where it is.
FILES=https://files.balena-cloud.com
GZ_START='\037\213\010\000\000\000\000\000\000\377'

os_version() { sed -n 's/^VERSION="\(.*\)"$/\1/p' /etc/os-release; }
version_number() { local a b c; IFS=. read -r a b c <<<"${1%%[+-]*}"; echo $((10#${a:-0} * 1000000 + 10#${b:-0} * 1000 + 10#${c:-0})); }

# the 64-bit image for the hardware (see checks): device type, version, checksums of the download and its root partition,
# sizes of the parts of the download. openBalena refuses a downgrade, so a device with a newer OS gets a newer image.
image_for() { # <raspberrypi3-64|raspberrypi0-2w-64>
  DT64=$1
  local series=6.10.24
  [ "$(version_number "$(os_version)")" -le "$(version_number $series)" ] || series=9.4.3
  case "$DT64 $series" in
    "raspberrypi3-64 6.10.24")
      VERSION="6.10.24+rev2"
      GZ_SHA256="66d9ea7436aed65d3f12ca870647ba8b0c792cd765d8058c65ccc2b51184fbbd"
      PARTS="4242 5272054 154138114 338457 4126 22391 4115 44053505"
      GZ_END='\003\000\263\006\343\344\000\000\300\070'
      ROOT_SHA256="b64bd4fcff6335beb16186fdf717b5afad6813945e39986b3053ddafa1e58395" ;;
    "raspberrypi0-2w-64 6.10.24")
      VERSION="6.10.24+rev1"
      GZ_SHA256="8ebe46adcf43455b1477d540047351d12f189a33ce80404a87df5d83a1db2586"
      PARTS="4241 5252515 148184460 338445 4126 22387 4115 44057326"
      GZ_END='\003\000\110\341\241\257\000\000\300\070'
      ROOT_SHA256="52c9642011f132bc691cd60eeaa864c371ca1bee5f97d82026896c1dfaa2bd99" ;;
    "raspberrypi3-64 9.4.3")
      VERSION="9.4.3+rev1"
      GZ_SHA256="2e224ae2d3b0508c7229b80d58a640dbdeaaeb021201600ddbb42bfd0df808a0"
      PARTS="4242 5126070 139196962 337041 4127 21030 4115 46165039"
      GZ_END='\003\000\110\336\073\052\000\000\300\070'
      ROOT_SHA256="0c859db89fea888de2ef67c2370455eb404a57b027b03f5d9bf1ca96cf75aa41" ;;
    "raspberrypi0-2w-64 9.4.3")
      VERSION="9.4.3"
      GZ_SHA256="304c3891d49b0d074f87575f5d533c265215bc0929c0dc6ea3bd31a3f695e3e1"
      PARTS="4241 5111761 134272241 336995 4127 21033 4115 46164072"
      GZ_END='\003\000\361\115\273\222\000\000\300\070'
      ROOT_SHA256="e78098092fc708723727002bebfbc0bcca0e12ae1bb0e5453418f305da655a18" ;;
  esac
  URL="$FILES/images/$DT64/${VERSION/+/%2B}/compressed"
  GZ_SIZE=$((${PARTS// /+} + 20))
}
# partition layout of the images (sectors of 512 bytes), identical to balenaOS raspberrypi3 devices
P1_START=8192;  P1_SIZE=81920
P2_START=90112; P2_SIZE=655360
# devices flashed with older balenaOS have 312 MiB root partitions: prepare then shrinks a copy of the image's
# root filesystem (resize2fs) to fit. Smaller partitions are refused.
MIN_ROOT_SIZE=638976

WORK=/mnt/data/migrate64
LOGDIR=/mnt/data/migrate64-logs
UNIT=obui-migrate64
RETRY_SECONDS=15
# "<command> <exit code>" of the last run
LAST=$LOGDIR/last-run
# prepare is done (for the image and the 32-bit system in it, see prepared_for) / commit has switched the boot path (it stays after a rollback to 32-bit)
PREPARED=$WORK/prepared
COMMITTED=$WORK/committed
BOOT=/mnt/boot
RB=$BOOT/rollback-32bit
BLACKLIST="config.json config.txt extra_uEnv.txt splash/balena-logo.png"
# written last, in this order, so a power cut leaves either the old or the new boot path (see commit)
CRITICAL="boot.scr"

log() { echo "[migrate64] $*"; }
warn() { echo "[migrate64] WARNING: $*" >&2; }
die() { echo "[migrate64] ERROR: $*" >&2; exit 1; }

# the hardware itself, never what balenaCloud/openBalena or config.json claim
hardware() {
  MODEL=$(tr -d '\0' </proc/device-tree/model)
  REVISION=$(awk '/^Revision/ {print $3}' /proc/cpuinfo)
  case "$MODEL" in
    "Raspberry Pi 3 Model B Plus"*) DTB=bcm2710-rpi-3-b-plus.dtb; image_for raspberrypi3-64 ;;
    "Raspberry Pi 3 Model B Rev"*)  DTB=bcm2710-rpi-3-b.dtb; image_for raspberrypi3-64 ;;
    "Raspberry Pi Zero 2 W Rev"*)   DTB=bcm2710-rpi-zero-2.dtb; image_for raspberrypi0-2w-64 ;;
    *) die "hardware is not a Raspberry Pi 3 Model B/B+ or Zero 2 W ($MODEL): this script only handles those" ;;
  esac
  # new-style revision codes: Pi 3 B (a02082, a22082, a32082, a52082, a22083), 3 B+ (a020d3, a020d4), Zero 2 W (902120)
  case "$DT64/$REVISION" in
    raspberrypi3-64/a02082|raspberrypi3-64/a22082|raspberrypi3-64/a32082|raspberrypi3-64/a52082) ;;
    raspberrypi3-64/a22083|raspberrypi3-64/a020d3|raspberrypi3-64/a020d4) ;;
    raspberrypi0-2w-64/902120) ;;
    *) die "unknown revision code $REVISION for $MODEL" ;;
  esac
}

checks() {
  hardware
  log "hardware: $MODEL (revision $REVISION)"
  log "64-bit image for it: $DT64 $VERSION"
  # --- the running OS ---
  [ "$(uname -m)" = armv7l ] || die "kernel is $(uname -m), expected armv7l (already 64-bit?)"
  grep -q '^SLUG="raspberrypi3"$' /etc/os-release || die "running OS is not balenaOS raspberrypi3: $(grep ^SLUG /etc/os-release)"
  # --- what the device says about itself (only reported: the hardware checks above decide) ---
  local cj dt
  cj=$(jq -r .deviceType $BOOT/config.json); dt=$(jq -r .slug $BOOT/device-type.json)
  [ "$cj" = raspberrypi3 ] || warn "config.json says deviceType=$cj"
  [ "$dt" = raspberrypi3 ] || warn "device-type.json says slug=$dt"
  # --- partitions ---
  ACTIVE_DEV=$(readlink -f "$(findmnt -n -o SOURCE /mnt/sysroot/active)")
  ACTIVE_IDX=$(cat /sys/class/block/$(basename "$ACTIVE_DEV")/partition)
  case "$ACTIVE_IDX" in 2) INACTIVE_IDX=3;; 3) INACTIVE_IDX=2;; *) die "active root is p$ACTIVE_IDX, expected p2 or p3";; esac
  INACTIVE_DEV=${ACTIVE_DEV%"$ACTIVE_IDX"}$INACTIVE_IDX
  [ -b "$INACTIVE_DEV" ] || die "no block device $INACTIVE_DEV"
  TARGET_SIZE=$(cat /sys/class/block/$(basename "$INACTIVE_DEV")/size)
  [ "$TARGET_SIZE" -ge "$MIN_ROOT_SIZE" ] \
    || die "inactive partition has $TARGET_SIZE sectors, the 64-bit root needs at least $MIN_ROOT_SIZE (image: $P2_SIZE)"
  if [ "$TARGET_SIZE" -lt "$P2_SIZE" ]; then
    ROOT_IMG=rootA64-$TARGET_SIZE.img
    command -v resize2fs >/dev/null && command -v e2fsck >/dev/null || die "resize2fs/e2fsck missing on this OS"
    log "inactive partition: $TARGET_SIZE sectors, smaller than the image's $P2_SIZE: root filesystem gets shrunk"
  else
    ROOT_IMG=rootA64.img
  fi
  INACTIVE_LABEL=$(blkid -s LABEL -o value "$INACTIVE_DEV")
  case "$INACTIVE_LABEL" in resin-rootA|resin-rootB) ;; *) die "unexpected label on $INACTIVE_DEV: $INACTIVE_LABEL";; esac
  grep -q "^resin_root_part=$(printf %x "$ACTIVE_IDX")$" $BOOT/resinOS_uEnv.txt \
    || die "resinOS_uEnv.txt does not point at the active partition (update or rollback pending?)"
  log "active p$ACTIVE_IDX ($ACTIVE_DEV), target p$INACTIVE_IDX ($INACTIVE_DEV, $INACTIVE_LABEL, $TARGET_SIZE sectors)"
}

check_image() {
  mkdir -p $WORK/boot64; mountpoint -q $WORK/boot64 || mount -o loop,ro $WORK/boot64.img $WORK/boot64
  jq -e --arg s "$DT64" '.slug==$s' $WORK/boot64/device-type.json >/dev/null || die "image boot files are not $DT64"
  [ -f $WORK/boot64/kernel8.img ] || die "no kernel8.img in the image"
  [ -f "$WORK/boot64/$DTB" ] || die "the 64-bit image has no $DTB for this hardware ($MODEL)"
  log "image: $DT64 $VERSION, has $DTB"
}

size_of() { stat -c %s "$1" 2>/dev/null || echo 0; }

# the 32-bit system that the boot files belong to: a host OS update or a rollback changes it
running_system() { echo "$(os_version) $(grep '^resin_root_part=' $BOOT/resinOS_uEnv.txt)"; }
prepared_for() { (hardware >/dev/null 2>&1; echo "$DT64 $VERSION on $(running_system)"); }
is_prepared() { [ -s $PREPARED ] && [ "$(cat $PREPARED)" = "$(prepared_for)" ]; }

# Downloads what is still missing of the image. Lost connections are normal on slow lines: it only gives up when nothing
# more has arrived in ten attempts.
fetch_image() { # <file>
  local file=$1 have before size start=10 number=0 attempts=0
  have=$(size_of "$file")
  if [ "$have" -lt 10 ] || [ "$have" -gt "$GZ_SIZE" ]; then
    printf "$GZ_START" > "$file"; have=10
  else
    log "continuing at $((have / 1048576)) MB"
  fi
  for size in $PARTS; do
    while [ "$have" -lt $((start + size)) ]; do
      before=$have
      curl -fsS --connect-timeout 30 --speed-limit 500 --speed-time 60 \
        -r $((have - start))-$((size - 1)) "$URL/part-$number.deflate" >> "$file" || true
      have=$(size_of "$file")
      if [ "$have" -ge $((start + size)) ]; then break; fi
      if [ "$have" -gt "$before" ]; then attempts=0; else attempts=$((attempts + 1)); fi
      [ $attempts -lt 10 ] || die "the download does not get any further, $((have / 1048576)) of $((GZ_SIZE / 1048576)) MB are there"
      log "connection lost at $((have / 1048576)) MB, continuing"
      sleep $RETRY_SECONDS
    done
    start=$((start + size)); number=$((number + 1))
  done
  printf "$GZ_END" | tail -c +$((have - start + 1)) >> "$file"
}

# while the image is on its way
download_progress() {
  local have
  [ -f $WORK/image.img.gz.part ] || return 0
  hardware >/dev/null 2>&1
  have=$(size_of $WORK/image.img.gz.part)
  log "downloaded $((have / 1048576)) of $((GZ_SIZE / 1048576)) MB ($((have * 100 / GZ_SIZE)) %)"
}

prepare() {
  checks
  mkdir -p $WORK; cd $WORK
  is_prepared || rm -f $PREPARED
  # files of another image; without the note they are from the time when there was only this one
  if [ "$(cat image-version 2>/dev/null || echo 6.10.24)" != "${VERSION%%+*}" ]; then
    [ ! -e image.img.gz ] || log "removing the files of another image"
    if mountpoint -q boot64; then umount boot64; fi
    rm -f image.img.gz image.img.gz.part boot64.img rootA64*
  fi
  echo "${VERSION%%+*}" > image-version
  if ! echo "$GZ_SHA256  image.img.gz" | sha256sum -c --status 2>/dev/null; then
    log "downloading $DT64 $VERSION"
    fetch_image image.img.gz.part
    if ! echo "$GZ_SHA256  image.img.gz.part" | sha256sum -c; then
      rm -f image.img.gz.part # nothing to continue from
      die "image checksum"
    fi
    mv image.img.gz.part image.img.gz
  fi
  if ! echo "$ROOT_SHA256  rootA64.img" | sha256sum -c --status 2>/dev/null; then
    # One pass, page cache bypassed, lowest IO priority: a burst of dirty pages flushing to the SD card
    # starves disk-watchdogd (WatchdogSec=30s, reboot-force), which rebooted the first test device.
    # p1 and p2 are adjacent in the image: 4 MiB gap, 40 MiB boot, 320 MiB root.
    [ $((P1_START+P1_SIZE)) = $P2_START ] || die "image layout changed"
    log "extracting boot and root partitions (slow on purpose)"
    mountpoint -q boot64 && umount boot64
    rm -f rootA64.img boot64.img
    gunzip -c image.img.gz | {
      dd of=/dev/null bs=1M iflag=fullblock count=$((P1_START*512/1048576)) status=none
      dd of=boot64.img bs=1M iflag=fullblock oflag=direct count=$((P1_SIZE*512/1048576)) status=none
      dd of=rootA64.img bs=1M iflag=fullblock oflag=direct count=$((P2_SIZE*512/1048576)) status=none
      cat >/dev/null
    }
  fi
  echo "$ROOT_SHA256  rootA64.img" | sha256sum -c || die "root partition checksum"
  if [ "$ROOT_IMG" != rootA64.img ] && ! sha256sum -c --status "$ROOT_IMG.sha256" 2>/dev/null; then
    # same files, owners, modes and xattrs as the official image, only a smaller filesystem (tested: resize2fs
    # moves directory blocks, file contents stay identical)
    log "shrinking a copy of the root filesystem to $TARGET_SIZE sectors"
    rm -f "$ROOT_IMG" "$ROOT_IMG.sha256"
    dd if=rootA64.img of="$ROOT_IMG.part" bs=1M oflag=direct status=none
    e2fsck -fy "$ROOT_IMG.part" >/dev/null || [ $? = 1 ] || die "e2fsck before shrink"
    # -f: resize2fs -P estimates the image's own size as minimum, but 22 MB stay free at 312 MiB
    resize2fs -f "$ROOT_IMG.part" "${TARGET_SIZE}s" || die "resize2fs"
    e2fsck -fn "$ROOT_IMG.part" || die "e2fsck after shrink"
    [ "$(stat -c %s "$ROOT_IMG.part")" = $((TARGET_SIZE*512)) ] || die "shrunk image has an unexpected size"
    sync
    mv "$ROOT_IMG.part" "$ROOT_IMG"
    sha256sum "$ROOT_IMG" > "$ROOT_IMG.sha256"
  fi
  [ "$ROOT_IMG" = rootA64.img ] || sha256sum -c "$ROOT_IMG.sha256" || die "shrunk root checksum"
  check_image
  log "backing up the boot partition"
  [ -f $BOOT/kernel7.img ] || die "no kernel7.img on $BOOT: these are not the 32-bit boot files"
  if [ "$(cat $RB/.complete 2>/dev/null)" != "$(running_system)" ]; then rm -rf $RB boot32-backup.tar; fi
  [ -f boot32-backup.tar ] || tar -C $BOOT -cf boot32-backup.tar --exclude ./rollback-32bit .
  # complete copy of the 32-bit boot partition on the boot partition itself, so the way back by SD card works with
  # any PC (FAT); commit also replaces firmware, device trees and overlays
  if [ ! -f $RB/.complete ]; then
    local used free
    used=$(du -sk --exclude=rollback-32bit $BOOT | awk '{print $1}')
    free=$(df -k $BOOT | awk 'NR==2{print $4}')
    [ "$free" -gt $((used * 2 + 4096)) ] || die "boot partition: ${free}K free, need room for a ${used}K copy plus the 64-bit files"
    rm -rf $RB; mkdir -p $RB
    tar -C $BOOT -cf - --exclude ./rollback-32bit . | tar -C $RB -xf -
    sync -f $BOOT
    running_system > $RB/.complete
  fi
  cat > $RB/README.txt <<EOF2
Back to 32-bit by hand (SD card in a PC, FAT partition resin-boot):
  copy everything in rollback-32bit/ to the top level of the partition (overwrite all).
  kernel8.img may stay: the firmware prefers kernel7.img.
  resinOS_uEnv.txt then says resin_root_part=$(printf %x "$ACTIVE_IDX") (the 32-bit root, p$ACTIVE_IDX).
Then switch the device back in the API (raspberrypi3, armv7hf Supervisor, its 32-bit host OS release).
Also on the device: $WORK/boot32-backup.tar
EOF2
  sync -f $BOOT
  prepared_for > $PREPARED
  log "prepare done. Free on boot: $(df -h $BOOT | awk 'NR==2{print $4}')"
}

# Supervisor 20 has more parts than the balena_supervisor service: its container core-next installs host OS releases by
# itself. If it saw the new device type in the API before the reboot, it would write to the inactive root partition, the
# one commit has just written. Paused, not stopped: a stopped container might not come back after the reboot.
PAUSED=""
stop_supervisor() {
  local n
  for n in $(balena-engine ps --format '{{.Names}}' | grep -E '^(core-next|service-relay)_' || true); do
    balena-engine pause "$n" >/dev/null || die "could not pause $n"
    PAUSED="$PAUSED $n"
  done
  [ -z "$PAUSED" ] || log "paused until the reboot:$PAUSED"
  systemctl stop update-balena-supervisor.timer balena-supervisor || true
}
# commit failed before it touched the boot path: the device goes on as before
resume_supervisor() {
  local n
  for n in $PAUSED; do balena-engine unpause "$n" >/dev/null; done
  systemctl start balena-supervisor update-balena-supervisor.timer
  log "nothing switched, Supervisor started again"
}

commit() {
  checks
  is_prepared || die "run prepare first"
  cd $WORK
  echo "$ROOT_SHA256  rootA64.img" | sha256sum -c || die "run prepare first"
  local sha=$ROOT_SHA256
  if [ "$ROOT_IMG" != rootA64.img ]; then
    sha256sum -c "$ROOT_IMG.sha256" || die "run prepare first ($ROOT_IMG)"
    sha=$(cut -d' ' -f1 "$ROOT_IMG.sha256")
  fi
  check_image
  [ -f $RB/.complete ] && [ -f $RB/kernel7.img ] || die "backup $RB incomplete, run prepare"

  log "stopping the Supervisor"
  RESUME=1
  stop_supervisor

  # 1. inactive root partition. A failure here leaves the device booting 32-bit as before.
  log "writing root partition to $INACTIVE_DEV"
  # /mnt/sysroot/inactive is a systemd automount (mounted rw): stop both units, then make sure nothing holds it
  systemctl stop mnt-sysroot-inactive.automount mnt-sysroot-inactive.mount || true
  umount /mnt/sysroot/inactive 2>/dev/null || true
  if grep -q "^$INACTIVE_DEV " /proc/mounts; then die "$INACTIVE_DEV still mounted"; fi
  dd if="$ROOT_IMG" of="$INACTIVE_DEV" bs=1M oflag=direct conv=fsync status=none
  sync
  echo 3 > /proc/sys/vm/drop_caches
  echo "$sha  -" > root.sha256
  dd if="$INACTIVE_DEV" bs=4M iflag=count_bytes count=$(stat -c %s "$ROOT_IMG") status=none | sha256sum -c root.sha256 \
    || die "read-back checksum of $INACTIVE_DEV differs. Boot partition untouched, device still boots 32-bit."
  [ "$INACTIVE_LABEL" = resin-rootA ] || e2label "$INACTIVE_DEV" "$INACTIVE_LABEL"
  systemctl start mnt-sysroot-inactive.automount || true

  # 2. boot files that do not change the boot path while kernel7.img exists (firmware, dtbs, overlays,
  #    kernel8.img, device-type.json, ...). A power cut here still boots 32-bit.
  log "copying 64-bit boot files"
  (cd boot64 && find . -type f | sed 's#^\./##') | while read -r f; do
    case " $BLACKLIST $CRITICAL " in *" $f "*) continue;; esac
    mkdir -p "$BOOT/$(dirname "$f")"
    cp "boot64/$f" "$BOOT/$f.new" && mv "$BOOT/$f.new" "$BOOT/$f"
  done
  for f in $CRITICAL; do cp "boot64/$f" "$BOOT/$f.new"; done
  jq -c --arg s "$DT64" '.deviceType=$s' $BOOT/config.json > $BOOT/config.json.new
  printf 'resin_root_part=%x\nupgrade_available=1\n' "$INACTIVE_IDX" > $BOOT/resinOS_uEnv.txt.new
  sync -f $BOOT

  RESUME=0
  # 3. rollback breadcrumbs, as hook 80-rollback writes them during a HUP
  touch $COMMITTED
  log "rollback breadcrumbs"
  touch /mnt/state/rollback-health-breadcrumb /mnt/state/rollback-altboot-breadcrumb
  rm -f /mnt/state/rollback-health-triggered /mnt/state/rollback-altboot-triggered /mnt/state/rollback-health-failed
  VPN=0; [ -f /run/openvpn/vpn_status/active ] && VPN=1
  echo "BALENAOS_ROLLBACK_VPNONLINE=$VPN" > /mnt/state/rollback-health-variables
  sync -f /mnt/state

  # 4. the switch: a few renames within milliseconds. boot.scr first (unused until kernel7.img is gone), then
  #    kernel7.img away (now the 64-bit u-boot boots), then u-boot's root partition.
  log "switching boot path to 64-bit, root p$INACTIVE_IDX"
  for f in $CRITICAL; do mv "$BOOT/$f.new" "$BOOT/$f"; done
  rm -f $BOOT/kernel7.img
  mv $BOOT/resinOS_uEnv.txt.new $BOOT/resinOS_uEnv.txt
  rm -f $BOOT/*bootcount.env* || true
  mv $BOOT/config.json.new $BOOT/config.json
  sync
  ( . /usr/libexec/os-helpers-fs && generate_bootpart_fingerprint $BOOT ) 2>/dev/null || true
  sync -f $BOOT
  [ ! -e $BOOT/kernel7.img ] && [ -f $BOOT/kernel8.img ] || die "unexpected kernel files on $BOOT"
  log "commit done: $(tr '\n' ' ' < $BOOT/resinOS_uEnv.txt)"
}

# state of the device, at the end of every run (and all of `report`)
snapshot() {
  echo "----- snapshot $(date -u +%FT%TZ)"
  echo "model: $(tr -d '\0' </proc/device-tree/model) ($(awk '/^Revision/ {print $3}' /proc/cpuinfo)), kernel $(uname -m) $(uname -r)"
  grep -E '^(VERSION|SLUG|VARIANT_ID)=' /etc/os-release | tr '\n' ' '; echo
  echo "uptime: $(uptime)"
  echo "active root: $(readlink -f "$(findmnt -n -o SOURCE /mnt/sysroot/active)" 2>/dev/null)"
  echo "resinOS_uEnv.txt: $(tr '\n' ' ' <$BOOT/resinOS_uEnv.txt 2>/dev/null)"
  echo "config.json deviceType: $(jq -r .deviceType $BOOT/config.json 2>/dev/null)"
  echo "kernel files: $(cd $BOOT && ls kernel*.img 2>/dev/null | tr '\n' ' ')"
  echo "rollback state: $(cd /mnt/state && ls -d rollback-* 2>/dev/null | tr '\n' ' ') $(cat /mnt/state/rollback-health-variables 2>/dev/null)"
  echo "rollback-32bit backup: $([ -f $RB/.complete ] && echo complete || echo none)"
  echo "VPN: $([ -f /run/openvpn/vpn_status/active ] && echo online || echo offline)"
  df -h $BOOT /mnt/sysroot/active /mnt/data 2>/dev/null | sed 's/^/  /'
  balena-engine ps -a --format '{{.Names}}\t{{.Status}}\t{{.Image}}' 2>/dev/null | while IFS=$'\t' read -r n st img; do
    echo "  container $n: $st, $(balena-engine image inspect -f '{{.Architecture}}' "$img" 2>/dev/null) $(balena-engine inspect -f '{{.Config.Image}}' "$n" 2>/dev/null | cut -c1-90)"
  done
}

# how far the migration has come, only from what is on the device
phase() {
  if [ "$(uname -m)" = aarch64 ]; then
    # rollback-health of the new OS has not decided yet
    if grep -q '^upgrade_available=1' $BOOT/resinOS_uEnv.txt 2>/dev/null; then echo testing; else echo booted; fi
  elif [ ! -e $BOOT/kernel7.img ] && [ -f $BOOT/kernel8.img ]; then echo committed
  elif [ -f $COMMITTED ]; then echo rolled-back
  elif is_prepared; then echo prepared
  else echo new
  fi
}

# whether the image can be downloaded: ok, certificates (the host's CA bundle is broken) or offline
download() {
  local code=0
  curl -sSI -o /dev/null -m 20 $FILES/ 2>/dev/null || code=$?
  case "$code" in 0) echo ok ;; 35|51|58|60|77) echo certificates ;; *) echo offline ;; esac
}

status() {
  local phase problem="" hw="" arch="" running=false lines="" free
  phase=$(phase)
  if hw=$(hardware >/dev/null 2>&1 && echo "$DT64|$VERSION"); then :; else hw="|"; fi
  # the checks before a migration; every one ends with an ERROR line
  case "$phase" in new|prepared) problem=$( (checks) 2>&1 >/dev/null | sed -n 's/^\[migrate64\] ERROR: //p' | tail -n 1) || true ;; esac
  systemctl is-active -q $UNIT && running=true
  arch=$(balena-engine inspect -f '{{.State.Running}} {{.Image}}' balena_supervisor 2>/dev/null \
    | { read -r up image && [ "$up" = true ] && balena-engine image inspect -f '{{.Architecture}}' "$image"; } 2>/dev/null) || true
  lines=$(tail -n 200 "$(ls -t $LOGDIR/*.log 2>/dev/null | head -n 1)" 2>/dev/null | sed -n '/^----- snapshot/q;p' | tail -n 60) || true
  [ "$running:$phase" != true:new ] || lines="$lines"$'\n'"$(download_progress)"
  free=$(df -Pk /mnt/data | awk 'NR==2{print $4}')
  jq -cn --arg phase "$phase" --arg model "$(tr -d '\0' </proc/device-tree/model)" --arg kernel "$(uname -m)" \
    --arg deviceType "${hw%%|*}" --arg targetVersion "${hw##*|}" --arg problem "$problem" \
    --arg osSlug "$(sed -n 's/^SLUG="\(.*\)"$/\1/p' /etc/os-release)" \
    --arg osVersion "$(os_version)" \
    --arg supervisorArch "$arch" --argjson running $running --argjson leftover "$([ -d $WORK ] && echo true || echo false)" --argjson freeMb $((free / 1024)) \
    --arg download "$(case "$phase" in new) download ;; *) echo ok ;; esac)" \
    --arg last "$(cat $LAST 2>/dev/null)" --arg output "$lines" \
    '{phase: $phase, model: $model, kernel: $kernel, deviceType: $deviceType, targetVersion: $targetVersion,
      problem: $problem, osSlug: $osSlug, osVersion: $osVersion, supervisorArch: $supervisorArch, running: $running, leftover: $leftover,
      freeMb: $freeMb, download: $download, last: $last, output: $output}' | sed 's/^/@@obui /'
}

report() {
  snapshot
  for u in rollback-health rollback-altboot rollback-commit update-balena-supervisor balena-supervisor disk-watchdogd openvpn; do
    echo "----- journal $u (this boot)"
    journalctl -b -u $u --no-pager -o short-iso 2>/dev/null | tail -n 60
  done
  echo "----- boots"; journalctl --list-boots --no-pager 2>/dev/null | tail -n 5
  echo "----- disk-watchdog boot history"; tail -n 5 /mnt/state/disk-watchdog/boot-history 2>/dev/null
}

bundle() {
  local rc=$?
  set +e
  [ "$rc" = 0 ] || [ "${RESUME:-0}" = 0 ] || resume_supervisor
  snapshot
  echo "----- exit code $rc"
  echo "$COMMAND $rc" > $LAST
  sync
  sleep 1 # let tee write the last lines
  tar -C $LOGDIR -czf $LOGDIR/.bundle.tmp --exclude ./bundle.tar.gz --exclude ./.bundle.tmp . && mv $LOGDIR/.bundle.tmp $LOGDIR/bundle.tar.gz
}

finish() {
  [ "$(phase)" = booted ] || die "the 64-bit OS has not passed its self-test"
  report || true # a log that is missing on this OS must not keep the image
  umount $WORK/boot64 2>/dev/null || true
  rm -rf $WORK
  log "image removed"
}

reset() {
  [ "$(phase)" = rolled-back ] || die "there is no failed attempt to reset"
  rm -f $COMMITTED
  log "ready to try again"
}

COMMAND=${1:-}
case "$COMMAND" in
  status) status; exit 0 ;;
  prepare|commit|finish|reset) ;;
  *) echo "usage: $0 status|prepare|commit|finish|reset" >&2; exit 2 ;;
esac

# keep IO at idle priority so disk-watchdogd's reads get through
if [ -z "${MIGRATE64_NICED:-}" ]; then
  export MIGRATE64_NICED=1
  exec ionice -c3 nice -n 19 "$0" "$@"
fi

mkdir -p $LOGDIR
rm -f $LAST
LOG=$LOGDIR/$(date -u +%Y%m%dT%H%M%SZ)-$COMMAND.log
exec > >(tee -a "$LOG") 2>&1
echo "[migrate64] $COMMAND, script $(sha256sum "$0" | cut -c1-12), device $(jq -r .uuid $BOOT/config.json 2>/dev/null), log $LOG"
trap bundle EXIT
"$COMMAND"

#!/usr/bin/env bash
# Provision a 2 GiB swap file on the 1 GB RAM Rocky Linux 9.6 Oracle Cloud VM (idempotent).
# Usage: sudo bash setup-swap-2g.sh
set -euo pipefail

SWAPFILE="/swapfile"
SWAPSIZE_MB=2048

if swapon --show=NAME --noheadings | grep -Fxq "$SWAPFILE"; then
  echo "[swap] ${SWAPFILE} is already active."
  swapon --show
  exit 0
fi

if [[ ! -f "$SWAPFILE" ]]; then
  echo "[swap] Allocating ${SWAPSIZE_MB} MiB at ${SWAPFILE}..."
  if ! fallocate -l "${SWAPSIZE_MB}M" "$SWAPFILE" 2>/dev/null; then
    dd if=/dev/zero of="$SWAPFILE" bs=1M count="$SWAPSIZE_MB" status=progress
  fi
fi

chmod 600 "$SWAPFILE"
mkswap "$SWAPFILE"
swapon "$SWAPFILE"

if ! grep -Eq "^${SWAPFILE}[[:space:]]+" /etc/fstab; then
  echo "${SWAPFILE} none swap sw 0 0" >> /etc/fstab
fi

# Favor RAM while keeping swap available as a safety cushion for bursts.
cat >/etc/sysctl.d/99-qalart-swap.conf <<'EOF'
vm.swappiness=10
vm.vfs_cache_pressure=50
EOF
sysctl --system >/dev/null

echo "[swap] Active swap configuration:"
swapon --show
free -h

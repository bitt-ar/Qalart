#!/usr/bin/env bash
# Refresh firewalld ipsets so TCP/443 only accepts connections from official Cloudflare IP ranges.
# Scheduled daily via qalart-cf-ipset.timer.
set -euo pipefail

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

CF_V4_URL="https://www.cloudflare.com/ips-v4"
CF_V6_URL="https://www.cloudflare.com/ips-v6"
SET_V4="cloudflare_v4"
SET_V6="cloudflare_v6"

curl -fsSL --max-time 20 "$CF_V4_URL" -o "$TMP_DIR/ips-v4.txt"
curl -fsSL --max-time 20 "$CF_V6_URL" -o "$TMP_DIR/ips-v6.txt"

if [[ ! -s "$TMP_DIR/ips-v4.txt" || ! -s "$TMP_DIR/ips-v6.txt" ]]; then
  echo "[cf-ipset] Downloaded Cloudflare IP list is empty; aborting without modifying firewalld." >&2
  exit 1
fi

# Ensure permanent ipsets exist.
firewall-cmd --permanent --get-ipsets | tr ' ' '\n' | grep -qx "$SET_V4" || \
  firewall-cmd --permanent --new-ipset="$SET_V4" --type=hash:net --option=family=inet
firewall-cmd --permanent --get-ipsets | tr ' ' '\n' | grep -qx "$SET_V6" || \
  firewall-cmd --permanent --new-ipset="$SET_V6" --type=hash:net --option=family=inet6

# Replace entries atomically from fetched lists.
firewall-cmd --permanent --ipset="$SET_V4" --add-entries-from-file="$TMP_DIR/ips-v4.txt"
firewall-cmd --permanent --ipset="$SET_V6" --add-entries-from-file="$TMP_DIR/ips-v6.txt"

# Remove stale entries no longer published by Cloudflare.
for existing in $(firewall-cmd --permanent --ipset="$SET_V4" --get-entries); do
  if ! grep -Fxq "$existing" "$TMP_DIR/ips-v4.txt"; then
    firewall-cmd --permanent --ipset="$SET_V4" --remove-entry="$existing"
  fi
done

for existing in $(firewall-cmd --permanent --ipset="$SET_V6" --get-entries); do
  if ! grep -Fxq "$existing" "$TMP_DIR/ips-v6.txt"; then
    firewall-cmd --permanent --ipset="$SET_V6" --remove-entry="$existing"
  fi
done

# Ensure rich rules permit HTTPS strictly from Cloudflare ipsets.
RULE_V4="rule family=\"ipv4\" source ipset=\"${SET_V4}\" port protocol=\"tcp\" port=\"443\" accept"
RULE_V6="rule family=\"ipv6\" source ipset=\"${SET_V6}\" port protocol=\"tcp\" port=\"443\" accept"

firewall-cmd --permanent --query-rich-rule="$RULE_V4" >/dev/null 2>&1 || \
  firewall-cmd --permanent --add-rich-rule="$RULE_V4"
firewall-cmd --permanent --query-rich-rule="$RULE_V6" >/dev/null 2>&1 || \
  firewall-cmd --permanent --add-rich-rule="$RULE_V6"

firewall-cmd --reload
echo "[cf-ipset] Updated firewalld Cloudflare ipsets successfully."

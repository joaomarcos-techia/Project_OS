#!/bin/bash
set -euo pipefail
umask 077
[[ "$EUID" != 0 && "$RUNNER_OS" == Linux && "$QA_HOST" == github-hosted ]]
[[ "$1" == 19 || "$1" == 20 ]]
readonly grupo=61007
if getent group "$grupo" >/dev/null; then exit 11; fi
# A restrição segue os processos da medição. O agente do executor mantém a própria conexão.
regra=(-m owner --gid-owner "$grupo" '!' -o lo -j REJECT)
v4=0
v6=0
fim() {
    local status=$?
    trap - EXIT
    if ((v6)); then sudo -n ip6tables -w -D OUTPUT "${regra[@]}" || status=12; fi
    if ((v4)); then sudo -n iptables -w -D OUTPUT "${regra[@]}" || status=13; fi
    exit "$status"
}
trap fim EXIT
sudo -n iptables -w -I OUTPUT 1 "${regra[@]}"
v4=1
sudo -n ip6tables -w -I OUTPUT 1 "${regra[@]}"
v6=1
sudo -n iptables -w -C OUTPUT "${regra[@]}"
sudo -n ip6tables -w -C OUTPUT "${regra[@]}"
sudo -n setpriv --reuid="$(id -u)" --regid="$grupo" --init-groups --no-new-privs \
    env -i HOME="$HOME" PATH="$PATH" QA_BUILD_ID="$QA_BUILD_ID" GITHUB_SHA="$GITHUB_SHA" \
    PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" GITHUB_RUN_ID="$GITHUB_RUN_ID" \
    GITHUB_RUN_ATTEMPT="$GITHUB_RUN_ATTEMPT" PYTHONUTF8=1 LC_ALL=C.UTF-8 \
    python3 -B -s ./coordenar.py "$1"

#!/bin/bash
set -euo pipefail
umask 077
[[ "$EUID" != 0 && "$RUNNER_OS" == Linux && "$QA_HOST" == github-hosted ]]
[[ "$1" == leituras || "$1" == papeis || "$1" == desempenho || "$1" == r19 ]]
readonly grupo=61007
if getent group "$grupo" >/dev/null; then exit 11; fi
# A restrição segue os processos da medição. O agente do executor mantém a própria conexão.
regra=(-m owner --gid-owner "$grupo" '!' -o lo -j REJECT)
# A ponte publica só em loopback. Permitir comunicação entre serviços e
# respostas ao host, recusando novas conexões para o host e para fora.
ponte=qa-sintetico
[[ ! -e "/sys/class/net/$ponte" ]]
saida=(-i "$ponte" '!' -o "$ponte" -j REJECT)
host=(-i "$ponte" -m conntrack '!' --ctstate ESTABLISHED,RELATED -j REJECT)
externa=0
entrada=0
v4=0
v6=0
fim() {
    local status=$?
    trap - EXIT
    if ((entrada)); then sudo -n iptables -w -D INPUT "${host[@]}" || status=14; fi
    if ((externa)); then sudo -n iptables -w -D DOCKER-USER "${saida[@]}" || status=15; fi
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
sudo -n iptables -w -I DOCKER-USER 1 "${saida[@]}"
externa=1
sudo -n iptables -w -I INPUT 1 "${host[@]}"
entrada=1
sudo -n iptables -w -C DOCKER-USER "${saida[@]}"
sudo -n iptables -w -C INPUT "${host[@]}"
comando=(./coordenar.py "$1")
if [[ "$1" == r19 ]]; then comando=(./coordenar19.py 19); fi
sudo -n setpriv --reuid="$(id -u)" --regid="$grupo" --init-groups --no-new-privs \
    env -i HOME="$HOME" PATH="$PATH" QA_BUILD_ID="$QA_BUILD_ID" GITHUB_SHA="$GITHUB_SHA" \
    PLAYWRIGHT_BROWSERS_PATH="$PLAYWRIGHT_BROWSERS_PATH" GITHUB_RUN_ID="$GITHUB_RUN_ID" \
    GITHUB_RUN_ATTEMPT="$GITHUB_RUN_ATTEMPT" PYTHONUTF8=1 LC_ALL=C.UTF-8 \
    python3 -B -s "${comando[@]}"

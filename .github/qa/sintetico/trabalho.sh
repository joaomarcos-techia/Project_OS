#!/bin/bash
# Todas as saídas das dependências ficam fora do registro do executor.
set -euo pipefail
umask 077
[[ "$1" == leituras || "$1" == papeis || "$1" == desempenho || "$1" == r19 ]]
[[ "$QA_HOST" == github-hosted && "$RUNNER_OS" == Linux ]]
readonly n="$1"
readonly fonte="$GITHUB_WORKSPACE/.github/qa/sintetico"
readonly produto=18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61
inicio=$(date +%s)
raiz=$(mktemp -d "$RUNNER_TEMP/estudo.XXXXXXXXXX")
readonly raiz
etapa=preparo
exec 3>&1 >/dev/null 2>&1
apagar() {
    local rc=$?
    trap - EXIT
    local pool=''
    if [[ -f "$raiz/privado/pool" ]] && read -r estado codigo memoria teto extra <"$raiz/privado/pool"; then
        if [[ "$estado" =~ ^(ausente|created|running|paused|restarting|removing|exited|dead)$ && "$codigo" =~ ^[0-9]{1,3}$ &&
              "$memoria" =~ ^(true|false)$ && "$teto" =~ ^[1-9][0-9]{0,9}$ && -z "$extra" ]]; then
            pool=" pool=$estado codigo=$codigo oom=$memoria teto=$teto"
        fi
    fi
    if [[ "$etapa" = conferencia && -f "$raiz/privado/subida" ]] && read -r passo <"$raiz/privado/subida"; then
        case "$passo" in
            rede|banco|auth|esquema|pooler|isolamento) etapa="subida-$passo" ;;
        esac
    fi
    cd "$GITHUB_WORKSPACE" || exit 21
    if [[ -f "$raiz/produto/.git" ]]; then
        git worktree remove --force -- "$raiz/produto" || rc=22
    fi
    python3 -I -B - "$RUNNER_TEMP" "$raiz" <<'PY' || rc=23
import re,sys,shutil
from pathlib import Path
base,pasta=map(Path,sys.argv[1:])
if pasta.resolve()!=pasta or pasta.parent!=base.resolve() or not re.fullmatch('estudo[.][A-Za-z0-9]{10}',pasta.name):
    sys.exit(1)
shutil.rmtree(pasta)
if pasta.exists():sys.exit(1)
PY
    printf 'etapa=%s saida=%d segundos=%d%s\n' "$etapa" "$rc" "$(( $(date +%s)-inicio ))" "$pool" >&3
    exit "$rc"
}
trap apagar EXIT
python3 -B -s "$fonte/verificar.py" base
git worktree add --detach "$raiz/produto" "$produto"
cp -R -- "$fonte" "$raiz/testes"
cd "$raiz/produto"
export PLAYWRIGHT_BROWSERS_PATH="$raiz/navegador"
[[ "$(pnpm --version)" == 11.17.0 ]]
[[ "$(node --version)" == v22.* ]]
etapa=dependencias
pnpm install --frozen-lockfile --ignore-scripts
if [[ "$n" == desempenho ]]; then
    etapa=postgres
    PG_BIN=/usr/lib/postgresql/17/bin
    if [ ! -x "$PG_BIN/postgres" ]; then
      chave="$RUNNER_TEMP/pgdg.asc"
      curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc -o "$chave"
      fp=$(gpg --batch --show-keys --with-colons "$chave" | awk -F: '$1 == "pub" {p=1} p && $1 == "fpr" {print $10; p=0}')
      [ "$fp" = B97B0AFCAA1A47F044F244A07FCC7D46ACCC4CF8 ] || { echo "Assinante PGDG inesperado"; exit 1; }
      sudo install -m 0644 "$chave" /usr/share/keyrings/qoro-pgdg.asc
      echo 'deb [signed-by=/usr/share/keyrings/qoro-pgdg.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main' \
        | sudo tee /etc/apt/sources.list.d/pgdg.list > /dev/null
      # Apenas binários. Cada prova cria seu próprio banco descartável sem rede.
      echo 'create_main_cluster = false' | sudo tee -a /etc/postgresql-common/createcluster.conf > /dev/null
      sudo apt-get update
      sudo apt-get install -y --no-install-recommends postgresql-17
    fi
    for bin in initdb pg_ctl postgres psql; do
      [[ "$("$PG_BIN/$bin" --version)" == "$bin (PostgreSQL) 17."* ]] || { echo "$bin fora do PostgreSQL 17"; exit 1; }
    done
    mkdir "$raiz/privado"
    cd "$raiz/testes"
    QA_BUILD_ID=desempenho
else
    for tentativa in 1 2 3; do
        if pnpm exec playwright install --with-deps chromium; then break; else falha=$?; fi
        if (( tentativa == 3 )); then exit "$falha"; fi
        sleep 5
    done
    cd "$raiz/testes"
    etapa=build
    python3 -B -s preparar.py
    QA_BUILD_ID=$(cat "$raiz/produto/.next/BUILD_ID")
fi
export QA_BUILD_ID
etapa=medicao
codigo=0
bash rede.sh "$n" || codigo=$?
etapa=conferencia
python3 -B -s "$fonte/verificar.py" recibo "$n" "$raiz/saida.json" || exit 24
[[ "$codigo" -eq 0 ]]
etapa=fecho

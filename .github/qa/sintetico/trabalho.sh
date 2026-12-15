#!/bin/bash
# Todas as saídas das dependências ficam fora do registro do executor.
set -euo pipefail
umask 077
exec 3>&1 >/dev/null 2>&1
# Mesmo antes de criar a pasta, não expor erros de caminho ou de ambiente.
trap 'printf "etapa=preparo saida=%d segundos=%d subpasso=origem classe=indisponivel\n" "$?" "$SECONDS" >&3' EXIT
[[ "$1" == leituras || "$1" == papeis || "$1" == desempenho || "$1" == r19 ]]
[[ "$QA_HOST" == github-hosted && "$RUNNER_OS" == Linux ]]
readonly n="$1"
readonly fonte="$GITHUB_WORKSPACE/.github/qa/sintetico"
readonly produto=18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61
inicio=$(date +%s)
raiz=$(mktemp -d "$RUNNER_TEMP/estudo.XXXXXXXXXX")
readonly raiz
etapa=preparo
subpasso=origem
classe=comando
relatar() {
    local rc=$1 pool=$2
    local detalhe=''
    if (( rc != 0 )); then
        detalhe=" subpasso=$subpasso classe=$classe"
    fi
    printf 'etapa=%s saida=%d segundos=%d%s%s\n' "$etapa" "$rc" "$(( $(date +%s)-inicio ))" "$pool" "$detalhe" >&3
}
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
    if ! cd "$GITHUB_WORKSPACE"; then
        relatar 21 "$pool"
        exit 21
    fi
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
    relatar "$rc" "$pool"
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
subpasso=dependencias
pnpm install --frozen-lockfile --ignore-scripts
if [[ "$n" == desempenho ]]; then
    etapa=postgres
    subpasso=postgres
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
    subpasso=navegador
    for tentativa in 1 2 3; do
        if pnpm exec playwright install --with-deps chromium; then break; else falha=$?; fi
        if (( tentativa == 3 )); then exit "$falha"; fi
        sleep 5
    done
    cd "$raiz/testes"
    etapa=build
    subpasso=preparar
    classe=indisponivel
    # O processo não herda o descritor do registro. Nunca ecoar a resposta.
    if aviso=$(python3 -B -s preparar.py 3>&-); then
        [[ -z "$aviso" ]] || exit 1
    else
        rc=$?
        if [[ "$aviso" =~ ^(base|aquisicao|parametros|pnpm-build|integridade|artefatos|build-id|acoes|recibo):(prazo|comando|ausente|io|validacao|formato|interno)$ ]]; then
            subpasso="${BASH_REMATCH[1]}"
            classe="${BASH_REMATCH[2]}"
        fi
        exit "$rc"
    fi
    subpasso=build-id
    classe=leitura
    QA_BUILD_ID=$(cat "$raiz/produto/.next/BUILD_ID")
    classe=validacao
    [[ "$QA_BUILD_ID" =~ ^[a-zA-Z0-9_-]{1,128}$ ]]
fi
export QA_BUILD_ID
etapa=medicao
subpasso=medicao
classe=comando
codigo=0
bash rede.sh "$n" || codigo=$?
etapa=conferencia
if (( codigo == 0 )); then subpasso=conferencia; classe=recusa; fi
python3 -B -s "$fonte/verificar.py" recibo "$n" "$raiz/saida.json" || exit 24
[[ "$codigo" -eq 0 ]]
etapa=fecho
subpasso=limpeza
classe=comando

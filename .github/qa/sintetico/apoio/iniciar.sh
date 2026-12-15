#!/bin/bash
set -euo pipefail
umask 077
OPS_DIR="${QORO_OPS:?}"
[[ "$QORO_RUN" =~ ^[a-f0-9]{32}$ ]] || exit 31
LABEL="qa.sintetico=$QORO_RUN"
ENV_FILE="$OPS_DIR/runtime.env"
NET=qa-isolado
DB=qoro-c9-db
AUTH=qoro-c9-auth
POOL=qoro-c9-pooler
WT="$2"
[ -f "$WT/drizzle/migrations/0177_partner_links.sql" ] || exit 22
[ "$1" = up ] && [ -s "$ENV_FILE" ] || exit 32
[ -s "$OPS_DIR/tls.crt" ] && [ -s "$OPS_DIR/tls.key" ] || exit 33
while IFS= read -r line || [ -n "$line" ]; do
  line=${line%$'\r'}
  [[ -z "$line" || "$line" == '#'* ]] && continue
  [[ "$line" =~ ^C9_[A-Z_0-9]+=.+$ ]] || exit 34
  export "$line"
done < "$ENV_FILE"
marcar() { printf '%s\n' "$1" >"$OPS_DIR/subida"; }
marcar rede
docker network create --driver bridge --ipv6=false --label "$LABEL" \
  --opt com.docker.network.bridge.name=qa-sintetico \
  --opt com.docker.network.bridge.enable_ip_masquerade=false "$NET" >/dev/null
marcar banco
docker run --pull never --rm --label "$LABEL" -d --name "$DB" --network "$NET" --dns 127.0.0.1 \
  --env-file "$OPS_DIR/banco.env" -p 127.0.0.1:55711:5432 --memory 512m postgres:17.6-bookworm \
  -c max_connections=100 -c shared_buffers=64MB >/dev/null
for _ in $(seq 1 60); do docker exec "$DB" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done

psqlc() { docker exec -i "$DB" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

psqlc -v adminpw="$C9_AUTH_ADMIN_PASSWORD" >/dev/null <<'SQL'
SELECT 'CREATE ROLE supabase_auth_admin LOGIN NOINHERIT CREATEROLE PASSWORD ' || quote_literal(:'adminpw')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') \gexec
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION supabase_auth_admin;
GRANT CREATE ON DATABASE postgres TO supabase_auth_admin;
ALTER ROLE supabase_auth_admin SET search_path = auth, public;
SELECT 'CREATE DATABASE _supavisor' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname='_supavisor') \gexec
SQL
psqlc -d _supavisor -c 'CREATE SCHEMA IF NOT EXISTS _supavisor' >/dev/null

marcar auth
docker run --pull never --rm --label "$LABEL" -d --name "$AUTH" --network "$NET" --dns 127.0.0.1 -p 127.0.0.1:55712:9999 --memory 256m \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 \
  -e API_EXTERNAL_URL=http://127.0.0.1:55713/auth/v1 -e GOTRUE_SITE_URL=http://127.0.0.1:3100 \
  -e GOTRUE_DB_DRIVER=postgres \
  --env-file "$OPS_DIR/auth.env" \
  -e GOTRUE_DB_NAMESPACE=auth \
  -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
  -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
  -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
  -e GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_ENABLED=true \
  -e GOTRUE_HOOK_CUSTOM_ACCESS_TOKEN_URI=pg-functions://postgres/public/custom_access_token_hook \
  -e GOTRUE_LOG_LEVEL=warn supabase/gotrue:v2.199.0 >/dev/null
for _ in $(seq 1 90); do curl -fsS http://127.0.0.1:55712/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:55712/health | python3 -IBS -c 'import sys,json;sys.exit(0 if json.load(sys.stdin).get("version") in ("2.199.0","v2.199.0") else 1)'

marcar esquema
if [ "$(psqlc -Atc "select to_regclass('public._schema_version') is null")" = "t" ]; then
  psqlc >/dev/null <<'SQL'
CREATE ROLE qoro_runtime NOLOGIN NOBYPASSRLS;
GRANT authenticated TO qoro_runtime;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role, qoro_runtime;
CREATE OR REPLACE FUNCTION public.rls_auto_enable() RETURNS event_trigger LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;
SQL
  files=("$WT"/drizzle/migrations/*.sql)
  [ "${#files[@]}" = 181 ] || exit 23
  for f in "${files[@]}"; do
    psqlc < "$f" >/dev/null 2>/dev/null || { echo "migration falhou: $(basename "$f")" >&2; exit 1; }
  done
  psqlc >/dev/null <<'SQL'
GRANT SELECT ON public.clinics, public.profiles TO authenticated;
SQL
fi
psqlc -v pw="$C9_RUNTIME_PASSWORD" >/dev/null <<'SQL'
ALTER ROLE qoro_runtime LOGIN PASSWORD :'pw';
SQL

marcar pooler
imagem=public.ecr.aws/supabase/supavisor:2.7.4
teto=$(docker run --pull never --rm --network none --label "$LABEL" --entrypoint /bin/sh "$imagem" -c 'ulimit -Hn')
[[ "$teto" =~ ^[1-9][0-9]{0,9}$ ]]
registrar_pool() { printf '%s %s\n' "$1" "$teto" >"$OPS_DIR/pool"; }
registrar_pool "ausente 0 false"
if cid=$(docker run --pull never --label "$LABEL" -d --name "$POOL" --network "$NET" --dns 127.0.0.1 -p 127.0.0.1:55714:6543 -p 127.0.0.1:55715:4000 --memory 768m \
  -v "$OPS_DIR/tls.crt:/certs/tls.crt:ro" -v "$OPS_DIR/tls.key:/certs/tls.key:ro" \
  -e PORT=4000 -e PROXY_PORT_TRANSACTION=6543 -e PROXY_PORT_SESSION=5432 \
  --env-file "$OPS_DIR/pool.env" \
  -e REGION=local -e ERL_AFLAGS="-proto_dist inet_tcp" -e RLIMIT_NOFILE= \
  -e GLOBAL_DOWNSTREAM_CERT_PATH=/certs/tls.crt -e GLOBAL_DOWNSTREAM_KEY_PATH=/certs/tls.key \
  "$imagem" /bin/sh -c "/app/bin/migrate && /app/bin/server"); then
  [[ "$cid" =~ ^[0-9a-f]{64}$ ]]
else
  registrar_pool "ausente $? false"
  exit 1
fi
for _ in $(seq 1 90); do
  estado=$(docker inspect -f '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$cid")
  registrar_pool "$estado"
  [[ "$estado" == "running 0 false" ]] || exit 1
  curl -fsS --max-time 2 http://127.0.0.1:55715/api/health >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS --max-time 2 http://127.0.0.1:55715/api/health >/dev/null
marcar isolamento
echo "ambiente-ok: db 55711, auth 55712, pooler transacional 55714"

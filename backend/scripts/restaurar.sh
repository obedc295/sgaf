#!/usr/bin/env bash
# Restauración de un respaldo de SGAF (RNF-06, Fase 13).
#
# Uso:
#   backend/scripts/restaurar.sh <directorio_backup> <base_destino> [--con-archivos]
#
#   <directorio_backup>  carpeta que contiene db.dump (+ archivos.tar.gz)
#   <base_destino>       nombre de la base a restaurar (se crea si no existe)
#   --con-archivos       además extrae archivos.tar.gz sobre ARCHIVOS_DIR
#
# Cifrado: si db.dump.gpg existe, requiere SGAF_BACKUP_GPG_PASSPHRASE
# (descifra con gpg --batch --passphrase-fd). Restaura con --clean
# --if-exists y al final imprime los conteos de las tablas clave.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE="${SGAF_COMPOSE:-docker compose}"

log() { printf '[restaurar] %s\n' "$*"; }
morir() { printf '[restaurar] ERROR: %s\n' "$*" >&2; exit 1; }

ORIGEN="${1:-}"
DB_DESTINO="${2:-}"
CON_ARCHIVOS=false
[ "${3:-}" = "--con-archivos" ] && CON_ARCHIVOS=true
[ -n "$ORIGEN" ] && [ -n "$DB_DESTINO" ] ||
  morir "uso: restaurar.sh <directorio_backup> <base_destino> [--con-archivos]"
[ -d "$ORIGEN" ] || morir "no existe el directorio $ORIGEN"

# --- Configuración desde el entorno o .env de la raíz -----------------------
if [ -z "${DATABASE_URL:-}" ] && [ -f "$RAIZ/.env" ]; then
  while IFS= read -r linea; do
    clave="${linea%%=*}"
    valor="${linea#*=}"
    case "$clave" in
      DATABASE_URL) DATABASE_URL="$valor" ;;
      POSTGRES_DB) POSTGRES_DB="${POSTGRES_DB:-$valor}" ;;
      POSTGRES_USER) POSTGRES_USER="${POSTGRES_USER:-$valor}" ;;
    esac
  done < <(grep -E '^(DATABASE_URL|POSTGRES_DB|POSTGRES_USER)=' "$RAIZ/.env" || true)
fi
export DATABASE_URL="${DATABASE_URL:-}"

# Mismo saneo que backup.sh: `postgresql+psycopg://` → `postgresql://`
# (libpq no acepta el sufijo del driver de SQLAlchemy).
URL_PG="$(printf '%s' "$DATABASE_URL" | sed -E 's/\+[A-Za-z0-9_]+:/:/')"
if [ -n "$URL_PG" ]; then
  DB_USUARIO="$(printf '%s' "$URL_PG" | sed -E 's|^[^/]*//([^:/]*).*|\1|')"
else
  DB_USUARIO="${POSTGRES_USER:-sgaf}"
fi

MODO="local"
if ! command -v pg_restore >/dev/null 2>&1; then
  MODO="docker"
  command -v docker >/dev/null 2>&1 || morir "no hay pg_restore en el sistema ni docker disponible"
fi
if [ "$MODO" = "local" ]; then
  [ -n "$URL_PG" ] || morir "DATABASE_URL no definida (entorno o .env de la raíz)"
fi

# --- El dump puede venir cifrado -------------------------------------------
DUMP="$ORIGEN/db.dump"
if [ -f "$ORIGEN/db.dump.gpg" ]; then
  [ -n "${SGAF_BACKUP_GPG_PASSPHRASE:-}" ] ||
    morir "el respaldo está cifrado: define SGAF_BACKUP_GPG_PASSPHRASE"
  command -v gpg >/dev/null 2>&1 || morir "no hay gpg para descifrar"
  log "descifrando db.dump.gpg"
  DUMP="$(mktemp)"
  trap 'rm -f "$DUMP"' EXIT
  printf '%s' "$SGAF_BACKUP_GPG_PASSPHRASE" |
    gpg --batch --quiet --passphrase-fd 0 --decrypt -o "$DUMP" "$ORIGEN/db.dump.gpg"
fi
[ -f "$DUMP" ] || morir "no se encontró db.dump en $ORIGEN"

# --- Crear la base destino si no existe ------------------------------------
existe_base() {
  if [ "$MODO" = "local" ]; then
    [ "$(psql -tAc "SELECT 1 FROM pg_database WHERE datname='$1'" "$URL_PG")" = "1" ]
  else
    [ "$("$COMPOSE" exec -T postgres psql -U "$DB_USUARIO" -d postgres -tAc \
      "SELECT 1 FROM pg_database WHERE datname='$1'")" = "1" ]
  fi
}

crear_base() {
  log "creando la base $1"
  if [ "$MODO" = "local" ]; then
    psql -tAc "CREATE DATABASE \"$1\"" "$URL_PG"
  else
    $COMPOSE exec -T postgres createdb -U "$DB_USUARIO" -O "$DB_USUARIO" "$1"
  fi
}

existe_base "$DB_DESTINO" || crear_base "$DB_DESTINO"

# --- Restaurar el dump ------------------------------------------------------
log "restaurando $DUMP → $DB_DESTINO ($MODO)"
if [ "$MODO" = "local" ]; then
  pg_restore --clean --if-exists -d "$DB_DESTINO" "$DUMP"
else
  $COMPOSE exec -T postgres pg_restore --clean --if-exists -U "$DB_USUARIO" \
    -d "$DB_DESTINO" <"$DUMP"
fi

# --- Archivos privados (opcional) ------------------------------------------
if $CON_ARCHIVOS; then
  [ -f "$ORIGEN/archivos.tar.gz" ] || morir "--con-archivos pero no hay archivos.tar.gz"
  DIR_ARCHIVOS="${ARCHIVOS_DIR:-$RAIZ/archivos}"
  log "extrayendo archivos → $DIR_ARCHIVOS"
  mkdir -p "$DIR_ARCHIVOS"
  tar -xzf "$ORIGEN/archivos.tar.gz" -C "$(dirname "$DIR_ARCHIVOS")"
fi

# --- Verificación: conteos de las tablas clave ------------------------------
psql_destino() {
  if [ "$MODO" = "local" ]; then
    psql -tAc "$1" "${URL_PG%/*}/$DB_DESTINO"
  else
    $COMPOSE exec -T postgres psql -U "$DB_USUARIO" "$DB_DESTINO" -tAc "$1"
  fi
}
log "conteos en $DB_DESTINO:"
for tabla in juntas personas pegues ingresos recibos egresos auditoria; do
  n="$(psql_destino "SELECT count(*) FROM $tabla" || echo 'n/d')"
  printf '  %s: %s\n' "$tabla" "$n"
done
log "restauración completada"

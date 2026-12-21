#!/usr/bin/env bash
# Respaldo de SGAF (RNF-06, Fase 13): base de datos + archivos privados.
#
# Uso:
#   backend/scripts/backup.sh [directorio_destino]
#
# Salida: <destino>/ con db.dump (pg_dump -Fc), archivos.tar.gz,
# manifiesto.txt (fecha, commit y conteos de tablas clave) y retención.
#
# Variables:
#   SGAF_BACKUP_RETENCION       copias a conservar en <raíz>/backups (defecto 7)
#   SGAF_BACKUP_GPG_RECIPIENT   si existe, cifra con gpg el dump y el tar
#   SGAF_COMPOSE                comando compose para docker (defecto "docker compose")
#
# Conexión: usa pg_dump/psql del sistema con DATABASE_URL (entorno o .env);
# si no están instalados, ejecuta dentro del contenedor postgres vía compose.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUPS="$RAIZ/backups"
RETENCION="${SGAF_BACKUP_RETENCION:-7}"
COMPOSE="${SGAF_COMPOSE:-docker compose}"
DESTINO="${1:-$BACKUPS/sgaf-$(date +%Y%m%d-%H%M%S)}"

log() { printf '[respaldo] %s\n' "$*"; }
morir() { printf '[respaldo] ERROR: %s\n' "$*" >&2; exit 1; }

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

# pg_dump/psql (libpq) no entienden el esquema de SQLAlchemy
# `postgresql+psycopg://…`: hay que dejar `postgresql://…`.
# Ojo: reemplazar `+psycopg:` por `postgresql:` duplicaba el prefijo
# (`postgresqlpostgresql://…`) y pg_dump parseaba mal la BD.
URL_PG="$(printf '%s' "$DATABASE_URL" | sed -E 's/\+[A-Za-z0-9_]+:/:/')"

# Base y usuario: la URL es la fuente de verdad (la que usa la aplicación,
# p. ej. sgaf_pytest durante las pruebas); POSTGRES_* solo sirve como
# defecto cuando no hay URL.
if [ -n "$URL_PG" ]; then
  DB_NOMBRE="${URL_PG##*/}"
  DB_NOMBRE="${DB_NOMBRE%%\?*}"
  DB_USUARIO="$(printf '%s' "$URL_PG" | sed -E 's|^[^/]*//([^:/]*).*|\1|')"
else
  DB_NOMBRE="${POSTGRES_DB:-sgaf}"
  DB_USUARIO="${POSTGRES_USER:-sgaf}"
fi

# --- Motores local (cliente instalado) o docker (contenedor) ----------------
MODO="local"
if ! command -v pg_dump >/dev/null 2>&1; then
  MODO="docker"
  command -v docker >/dev/null 2>&1 || morir "no hay pg_dump en el sistema ni docker disponible"
fi
[ "$MODO" = "local" ] && [ -n "$URL_PG" ] || [ "$MODO" = "docker" ] ||
  morir "DATABASE_URL no definida (entorno o .env de la raíz)"

dump_db() { # destino
  if [ "$MODO" = "local" ]; then
    pg_dump -Fc -f "$1" "$URL_PG"
  else
    $COMPOSE exec -T postgres pg_dump -Fc -U "$DB_USUARIO" "$DB_NOMBRE" >"$1"
  fi
}

psql_toc() { # consulta -> stdout
  if [ "$MODO" = "local" ]; then
    psql -tAc "$1" "$URL_PG"
  else
    $COMPOSE exec -T postgres psql -U "$DB_USUARIO" "$DB_NOMBRE" -tAc "$1"
  fi
}

# --- 1. Dump de la base -----------------------------------------------------
mkdir -p "$DESTINO"
log "base de datos ($MODO) → $DESTINO/db.dump"
dump_db "$DESTINO/db.dump"
[ -s "$DESTINO/db.dump" ] || morir "el dump quedó vacío"

# --- 2. Archivos privados (recibos, documentos, importaciones) --------------
DIR_ARCHIVOS="${ARCHIVOS_DIR:-$RAIZ/archivos}"
if [ -d "$DIR_ARCHIVOS" ]; then
  log "archivos → $DESTINO/archivos.tar.gz"
  tar -czf "$DESTINO/archivos.tar.gz" -C "$(dirname "$DIR_ARCHIVOS")" "$(basename "$DIR_ARCHIVOS")"
else
  log "sin directorio de archivos ($DIR_ARCHIVOS); se omite"
fi

# --- 3. Manifiesto con conteos (sin credenciales) ---------------------------
TABLAS="juntas personas pegues titularidades mensualidades ingresos recibos egresos comprobantes_egreso documentos auditoria"
{
  echo "SGAF respaldo"
  echo "fecha: $(date -Iseconds)"
  echo "commit: $(git -C "$RAIZ" rev-parse --short HEAD 2>/dev/null || echo 'n/d')"
  echo "base: $DB_NOMBRE"
  echo "modo: $MODO"
  echo "conteos:"
  for tabla in $TABLAS; do
    n="$(psql_toc "SELECT count(*) FROM $tabla" 2>/dev/null || echo 'n/d')"
    echo "  $tabla: $n"
  done
} >"$DESTINO/manifiesto.txt"
log "manifiesto escrito"

# --- 4. Cifrado opcional (gpg) ---------------------------------------------
if [ -n "${SGAF_BACKUP_GPG_RECIPIENT:-}" ]; then
  command -v gpg >/dev/null 2>&1 || morir "SGAF_BACKUP_GPG_RECIPIENT definido pero no hay gpg"
  log "cifrando con gpg → $SGAF_BACKUP_GPG_RECIPIENT"
  gpg --batch --yes --trust-model always --encrypt --recipient "$SGAF_BACKUP_GPG_RECIPIENT" \
    "$DESTINO/db.dump"
  rm -f "$DESTINO/db.dump"
  if [ -f "$DESTINO/archivos.tar.gz" ]; then
    gpg --batch --yes --trust-model always --encrypt --recipient "$SGAF_BACKUP_GPG_RECIPIENT" \
      "$DESTINO/archivos.tar.gz"
    rm -f "$DESTINO/archivos.tar.gz"
  fi
fi

# --- 5. Retención: conservar las N copias más recientes ---------------------
mkdir -p "$BACKUPS"
VIEJAS="$(ls -1dt "$BACKUPS"/sgaf-* 2>/dev/null | tail -n +$((RETENCION + 1)) || true)"
if [ -n "$VIEJAS" ]; then
  cuenta="$(printf '%s\n' "$VIEJAS" | grep -c . || true)"
  log "retención: eliminando $cuenta copia(s) antiguas"
  while IFS= read -r vieja; do
    [ -n "$vieja" ] && rm -rf "$vieja"
  done <<<"$VIEJAS"
fi

log "listo: $DESTINO"

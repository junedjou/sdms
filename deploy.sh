#!/bin/bash
# ============================================================
# SDMS Deploy Script — Kirim file langsung ke VPS via rsync
#
# Usage:
#   bash deploy.sh                   # Deploy penuh (sync + build + restart)
#   bash deploy.sh --skip-build      # Tanpa rebuild frontend
#   bash deploy.sh --backend-only    # Hanya sync + restart backend
#   bash deploy.sh --dry-run         # Preview file yang akan dikirim
# ============================================================

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
ok()   { echo -e "${GREEN}✓${NC}  $1"; }
err()  { echo -e "${RED}✗${NC}  $1"; exit 1; }
info() { echo -e "${YELLOW}→${NC}  $1"; }
head() { echo -e "\n${CYAN}${BOLD}══ $1 ══${NC}"; }

# ── Konfigurasi VPS ──────────────────────────────────────────
VPS_USER="root"
VPS_HOST="10.10.102.9"
VPS_DIR="/var/www/sdms"
SSH_OPTS="-o StrictHostKeyChecking=no -o ConnectTimeout=10"

# ── Banner ───────────────────────────────────────────────────
echo -e "${CYAN}${BOLD}"
echo "  ╔══════════════════════════════════════════╗"
echo "  ║   SDMS — Deploy Langsung ke VPS          ║"
echo "  ║   Lokal → rsync → $VPS_HOST        ║"
echo "  ╚══════════════════════════════════════════╝"
echo -e "${NC}"

# ── Parse argumen ────────────────────────────────────────────
SKIP_BUILD=false
BACKEND_ONLY=false
DRY_RUN=false

for arg in "$@"; do
  case $arg in
    --skip-build)   SKIP_BUILD=true ;;
    --backend-only) BACKEND_ONLY=true; SKIP_BUILD=true ;;
    --dry-run)      DRY_RUN=true ;;
    --help|-h)
      echo "  Cara pakai:"
      echo "  bash deploy.sh                  # Deploy penuh"
      echo "  bash deploy.sh --skip-build     # Tanpa rebuild frontend"
      echo "  bash deploy.sh --backend-only   # Hanya backend"
      echo "  bash deploy.sh --dry-run        # Preview saja"
      exit 0 ;;
    *) echo -e "${YELLOW}⚠${NC}  Argumen tidak dikenal: $arg" ;;
  esac
done

# ── Pindah ke root project ───────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# ── Cek prasyarat ────────────────────────────────────────────
head "Cek Koneksi VPS"
command -v rsync &>/dev/null || err "rsync tidak terinstall! Install dulu: pacman -S rsync (atau apt/brew)"
command -v ssh   &>/dev/null || err "ssh tidak terinstall!"

info "Test koneksi ke $VPS_USER@$VPS_HOST..."
if ! ssh $SSH_OPTS "$VPS_USER@$VPS_HOST" "echo OK" &>/dev/null; then
  err "Tidak bisa SSH ke $VPS_HOST\nPastikan VPS nyala dan SSH bisa dijangkau dari jaringan ini"
fi
ok "Koneksi VPS OK"

# ── Dry run mode ─────────────────────────────────────────────
if [ "$DRY_RUN" = true ]; then
  head "Dry Run — Preview File yang Akan Dikirim"
  rsync -avz --dry-run \
    --exclude='.git/' \
    --exclude='node_modules/' \
    --exclude='frontend/dist/' \
    --exclude='backend/logs/' \
    --exclude='.env' \
    --exclude='backend/.env' \
    --exclude='*.log' \
    --exclude='.agents/' \
    --exclude='db-backup/' \
    "$SCRIPT_DIR/" "$VPS_USER@$VPS_HOST:$VPS_DIR/"
  echo ""
  echo -e "${GREEN}${BOLD}  Dry run selesai — tidak ada file yang dikirim.${NC}"
  exit 0
fi

# ── STEP 1: Rsync file ke VPS ────────────────────────────────
head "Sync File ke VPS"
info "Mengirim file ke $VPS_HOST:$VPS_DIR ..."

rsync -az --progress \
  --exclude='.git/' \
  --exclude='node_modules/' \
  --exclude='frontend/dist/' \
  --exclude='backend/logs/' \
  --exclude='.env' \
  --exclude='backend/.env' \
  --exclude='*.log' \
  --exclude='.agents/' \
  --exclude='db-backup/' \
  "$SCRIPT_DIR/" "$VPS_USER@$VPS_HOST:$VPS_DIR/"

ok "File berhasil dikirim ke VPS"

# ── STEP 2: Remote — install deps + build + restart ──────────
head "Remote: Install & Restart"
info "Menjalankan perintah di VPS..."

ssh $SSH_OPTS "$VPS_USER@$VPS_HOST" bash << REMOTE_SCRIPT
set -e
cd $VPS_DIR

# Warna
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'
ok()   { echo -e "\${GREEN}✓\${NC}  \$1"; }
info() { echo -e "\${YELLOW}→\${NC}  \$1"; }
head() { echo -e "\n\${CYAN}\${BOLD}══ \$1 ══\${NC}"; }

# ── Install backend deps ──────────────────────────────────────
head "Install Backend Dependencies"
cd $VPS_DIR/backend
npm install --omit=dev --silent 2>&1 | tail -3
ok "Backend dependencies OK"

$(if [ "$SKIP_BUILD" = false ]; then
echo "
# ── Build frontend ───────────────────────────────────────────
head 'Build Frontend'
cd $VPS_DIR/frontend
npm install --silent 2>&1 | tail -3
npm run build 2>&1 | tail -5
ok 'Frontend berhasil di-build'
"
fi)

# ── Jalankan pending migrations ──────────────────────────────
head "Cek Migrations"
MIGRATION_DIR="$VPS_DIR/backend/migrations"
MIGRATION_DONE_FILE="$VPS_DIR/.migrations_done"
touch "\$MIGRATION_DONE_FILE"
RAN_MIGRATIONS=\$(cat "\$MIGRATION_DONE_FILE")

for migration_file in "\$MIGRATION_DIR"/*.js; do
  [ -f "\$migration_file" ] || continue
  migration_name=\$(basename "\$migration_file")
  if echo "\$RAN_MIGRATIONS" | grep -qF "\$migration_name"; then
    info "Skip: \$migration_name"
  else
    info "Jalankan: \$migration_name"
    cd $VPS_DIR/backend
    if node "\$migration_file" 2>&1; then
      echo "\$migration_name" >> "\$MIGRATION_DONE_FILE"
      ok "Migration OK: \$migration_name"
    else
      echo "⚠  Migration gagal: \$migration_name"
    fi
  fi
done

# ── Restart backend ───────────────────────────────────────────
head "Restart Backend"
cd $VPS_DIR
if pm2 list | grep -q "sdms-backend"; then
  pm2 reload sdms-backend --update-env 2>&1 | tail -3
  ok "Backend di-reload (zero-downtime)"
else
  pm2 start $VPS_DIR/ecosystem.config.js
  ok "Backend dimulai"
fi
pm2 save --force > /dev/null 2>&1

# ── Verifikasi ────────────────────────────────────────────────
head "Verifikasi"
MAX_RETRY=6; RETRY=0; READY=false
while [ \$RETRY -lt \$MAX_RETRY ]; do
  HTTP=\$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST http://localhost:3000/api/v1/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"__hc__","password":"__hc__"}' \
    --max-time 3 2>/dev/null || echo "000")
  if [ "\$HTTP" = "401" ] || [ "\$HTTP" = "200" ]; then
    READY=true
    ok "Backend siap (HTTP \$HTTP)"
    break
  fi
  RETRY=\$((RETRY + 1))
  info "Menunggu... (\$RETRY/\$MAX_RETRY)"
  sleep 5
done
[ "\$READY" = false ] && echo "⚠  Backend belum merespons, cek: pm2 logs sdms-backend --err"

echo ""
echo -e "\${GREEN}\${BOLD}══════════════════════════════════════════\${NC}"
echo -e "\${GREEN}\${BOLD}  ✓  DEPLOY SELESAI!\${NC}"
echo -e "\${GREEN}\${BOLD}══════════════════════════════════════════\${NC}"
REMOTE_SCRIPT

echo ""
ok "Deploy selesai!"
echo ""
echo -e "  ${YELLOW}Perintah berguna di VPS:${NC}"
echo -e "  ssh $VPS_USER@$VPS_HOST"
echo -e "  pm2 logs sdms-backend        # Lihat log"
echo -e "  pm2 logs sdms-backend --err  # Lihat error"
echo ""

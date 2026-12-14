#!/bin/bash
# ============================================================
# SDMS Update Script — Jalankan di VPS setiap ada update kode
#
# Usage:
#   bash /var/www/sdms/deploy/update.sh
#   bash /var/www/sdms/deploy/update.sh --skip-build
#   bash /var/www/sdms/deploy/update.sh --seed
# ============================================================

set -e

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; RED='\033[0;31m'; NC='\033[0m'
ok()   { echo -e "${GREEN}✓${NC}  $1"; }
info() { echo -e "${YELLOW}→${NC}  $1"; }
err()  { echo -e "${RED}✗${NC}  $1"; exit 1; }
head() { echo -e "\n${CYAN}${BOLD}══ $1 ══${NC}"; }

APP_DIR="/var/www/sdms"
PM2_APP="sdms-backend"

SKIP_BUILD=false; RUN_SEED=false
for arg in "$@"; do
  case $arg in --skip-build) SKIP_BUILD=true ;; --seed) RUN_SEED=true ;; esac
done

echo -e "${CYAN}${BOLD}\n  ╔══════════════════════════════════╗"
echo "  ║   SDMS — VPS Update Script       ║"
echo -e "  ╚══════════════════════════════════╝${NC}"

[ -d "$APP_DIR/.git" ] || err "$APP_DIR bukan git repository"
cd "$APP_DIR"

# ── 1. Git pull ───────────────────────────────────────────────
head "Git Pull"
BEFORE=$(git rev-parse --short HEAD)
git fetch origin main
git reset --hard origin/main
AFTER=$(git rev-parse --short HEAD)
[ "$BEFORE" = "$AFTER" ] && ok "Sudah up-to-date ($AFTER)" || ok "Update: $BEFORE → $AFTER"
[ "$BEFORE" != "$AFTER" ] && git log --oneline "${BEFORE}..${AFTER}" | sed 's/^/     /'

# Deteksi area yang berubah
CHANGED=$(git diff --name-only "$BEFORE" "$AFTER" 2>/dev/null || echo "all")
BE_CHANGED=false; FE_CHANGED=false
echo "$CHANGED" | grep -q "^backend/"  && BE_CHANGED=true
echo "$CHANGED" | grep -q "^frontend/" && FE_CHANGED=true
[ "$BEFORE" = "$AFTER" ] && { BE_CHANGED=true; FE_CHANGED=true; }
[ "$SKIP_BUILD" = true ] && FE_CHANGED=false

# ── 2. Backend deps ───────────────────────────────────────────
if [ "$BE_CHANGED" = true ] || [ ! -d "$APP_DIR/backend/node_modules" ]; then
  head "Backend Dependencies"
  cd "$APP_DIR/backend"
  npm install --omit=dev --silent
  ok "Dependencies terinstall"
fi

# ── 3. Migrations ─────────────────────────────────────────────
head "Migrations"
DONE_FILE="$APP_DIR/.migrations_done"
touch "$DONE_FILE"
for f in "$APP_DIR/backend/migrations/"*.js; do
  name=$(basename "$f")
  if grep -qF "$name" "$DONE_FILE"; then
    info "Skip: $name"
  else
    info "Jalankan: $name"
    cd "$APP_DIR/backend"
    node "$f" && echo "$name" >> "$DONE_FILE" && ok "Selesai: $name" || info "Gagal (lanjut): $name"
  fi
done

# ── 4. Seed (opsional) ────────────────────────────────────────
if [ "$RUN_SEED" = true ]; then
  head "Seed Data"
  cd "$APP_DIR/backend" && node seeds/run.js && ok "Seed selesai"
fi

# ── 5. Frontend build ─────────────────────────────────────────
if [ "$FE_CHANGED" = true ]; then
  head "Build Frontend"
  cd "$APP_DIR/frontend"
  [ ! -d "node_modules" ] && npm install --silent && ok "FE deps terinstall"
  npm run build && ok "Frontend di-build"
fi

# ── 6. Restart backend ────────────────────────────────────────
head "Restart Backend"
cd "$APP_DIR"
[ -f "$APP_DIR/backend/.env" ] || err ".env tidak ditemukan di backend/"
if pm2 list 2>/dev/null | grep -q "$PM2_APP"; then
  pm2 reload "$PM2_APP" --update-env && ok "Backend di-reload (zero-downtime)"
else
  pm2 start "$APP_DIR/ecosystem.config.js" && ok "Backend dimulai"
fi
pm2 save --force > /dev/null

# ── 7. Reload reverse proxy ───────────────────────────────────
head "Reverse Proxy"
if systemctl is-active --quiet caddy 2>/dev/null; then
  systemctl reload caddy && ok "Caddy di-reload"
elif systemctl is-active --quiet nginx 2>/dev/null; then
  nginx -t && systemctl reload nginx && ok "Nginx di-reload"
else
  info "Reverse proxy tidak ditemukan / tidak berjalan — skip"
fi

# ── 8. Verifikasi ─────────────────────────────────────────────
head "Verifikasi"
info "Menunggu backend siap..."
for i in 1 2 3 4 5 6; do
  HTTP=$(curl -s -o /dev/null -w "%{http_code}" \
    -X POST http://localhost:3000/api/v1/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"__hc__","password":"__hc__"}' --max-time 3 2>/dev/null || echo "000")
  if [ "$HTTP" = "401" ] || [ "$HTTP" = "200" ]; then
    ok "Backend siap (HTTP $HTTP)"; break
  fi
  [ $i -lt 6 ] && info "Tunggu... ($i/6, HTTP $HTTP)" && sleep 5 || info "Belum merespons — cek: pm2 logs $PM2_APP --err"
done

# ── Ringkasan ─────────────────────────────────────────────────
echo -e "\n${GREEN}${BOLD}══════════════════════════════════════${NC}"
echo -e "${GREEN}${BOLD}  UPDATE SELESAI! — $(git rev-parse --short HEAD)${NC}"
echo -e "${GREEN}${BOLD}══════════════════════════════════════${NC}\n"
pm2 list 2>/dev/null | grep "$PM2_APP" | sed 's/^/  /' || true
echo ""

#!/usr/bin/env bash
# Деплой nd-ai-proxy.service (Королевство 3.14). Запуск: sudo bash service/nd-ai-proxy/deploy.sh [install|rollback]
# Изоляция (правило 17): neurodeck-bot.service и nd-config.service НЕ модифицируются и НЕ перезапускаются.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SRC_DIR="$REPO_ROOT/service/nd-ai-proxy"
UNIT_NAME="nd-ai-proxy.service"
OPT_DIR="/opt/neurodeck-ai"
ENV_DIR="/etc/neurodeck-ai"
ENV_FILE="$ENV_DIR/env"
UNIT_DST="/etc/systemd/system/$UNIT_NAME"
PORT="${ND_AI_PORT:-8096}"

log() { echo "[nd-ai-deploy] $*"; }
require_root() { [[ "$(id -u)" -eq 0 ]] || { log "нужен root (sudo)"; exit 1; }; }

cmd_install() {
    require_root
    [[ -f "$SRC_DIR/server.cjs" ]] || { log "нет $SRC_DIR/server.cjs"; exit 1; }
    node --check "$SRC_DIR/server.cjs"

    install -d -m 0755 "$OPT_DIR"
    install -m 0644 "$SRC_DIR/server.cjs" "$OPT_DIR/server.cjs"

    if [[ ! -f "$ENV_FILE" ]]; then
        local pin nv1="" nv2="" tgtok="" bsec="" extra_host=""
        pin="$(node -e 'process.stdout.write(require("crypto").randomBytes(12).toString("hex"))')"
        if [[ -f /root/.secrets/m3proxy.env ]]; then
            nv1="$(grep -E '^NVIDIA_API_KEY=' /root/.secrets/m3proxy.env | head -1 | cut -d= -f2- | tr -d "\"'\r")" || true
            nv2="$(grep -E '^NVIDIA2_API_KEY=' /root/.secrets/m3proxy.env | head -1 | cut -d= -f2- | tr -d "\"'\r")" || true
        fi
        if [[ -f /etc/neurodeck-bot/token.conf ]]; then
            tgtok="$(grep -E '^TELEGRAM_BOT_TOKEN=' /etc/neurodeck-bot/token.conf | head -1 | cut -d= -f2- | tr -d "\"'\r")" || true
            bsec="$(grep -E '^ND_AI_BEACON_SECRET=' /etc/neurodeck-bot/token.conf | head -1 | cut -d= -f2- | tr -d "\"'\r")" || true
        fi
        if ip -4 addr show 2>/dev/null | grep -q '172\.18\.0\.1/'; then
            extra_host="172.18.0.1"
        fi
        install -d -m 0700 "$ENV_DIR"
        (
            umask 077
            {
                echo "# создано deploy.sh $(date -u +%FT%TZ)"
                echo "ND_AI_HOST=127.0.0.1"
                echo "ND_AI_EXTRA_HOST=${extra_host}"
                echo "ND_AI_PORT=${PORT}"
                echo "ND_AI_SOCKS_PROXY=socks5h://127.0.0.1:1080"
                echo "NVIDIA_API_KEY=${nv1}"
                echo "NVIDIA2_API_KEY=${nv2}"
                echo "ND_AI_SMART_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b"
                echo "ND_AI_FAST_MODEL=nvidia/nemotron-3.5-bolt-e4b"
                echo "ND_AI_PIN=${pin}"
                echo "TELEGRAM_BOT_TOKEN=${tgtok}"
                echo "ND_AI_ALLOWED_TG_IDS="
                echo "ND_AI_NATIVE_OPEN=1"
                echo "ND_AI_RATE_PER_MIN=15"
                echo "ND_AI_RATE_PER_DAY=150"
                echo "ND_AI_RATE_IP_MIN=10"
                echo "ND_AI_RATE_IP_DAY=60"
                echo "ND_AI_TIMEOUT_MS=16000"
                echo "ND_AI_BEACON_SECRET=${bsec}"
                echo "ND_AI_BEACON_FILE=/var/lib/neurodeck-ai/beacons.json"
                echo "ND_SYNC_MAX_BYTES=557056"
                echo "ND_SYNC_MAX_PAYLOAD_BYTES=524288"
            } > "$ENV_FILE"
        )
        chmod 0600 "$ENV_FILE"
        log "создан $ENV_FILE (права 0600; ключи скопированы без вывода в stdout)"
    else
        log "сохранён существующий $ENV_FILE"
    fi

    if [[ -f "$ENV_FILE" ]]; then
        local env_port=""
        env_port="$(grep -E '^ND_AI_PORT=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d "\"'\r[:space:]")" || true
        if [[ "$env_port" =~ ^[0-9]+$ ]] && (( env_port > 0 && env_port < 65536 )); then
            PORT="$env_port"
        fi
    fi

    install -m 0644 "$SRC_DIR/$UNIT_NAME" "$UNIT_DST"
    systemctl daemon-reload
    systemctl enable --now "$UNIT_NAME"
    systemctl restart "$UNIT_NAME"

    for _ in 1 2 3 4 5 6 7 8 9 10; do
        if curl -fsS --max-time 2 "http://127.0.0.1:${PORT}/healthz" >/dev/null 2>&1; then
            log "OK: http://127.0.0.1:${PORT}/healthz отвечает"
            return 0
        fi
        sleep 0.4
    done
    log "ОШИБКА: healthz не ответил"; journalctl -u "$UNIT_NAME" -n 20 --no-pager; exit 1
}

cmd_rollback() {
    require_root
    systemctl disable --now "$UNIT_NAME" 2>/dev/null || true
    rm -f "$UNIT_DST"
    systemctl daemon-reload
    rm -rf "$OPT_DIR" "$ENV_DIR"
    log "rollback завершён"
}

case "${1:-install}" in
    install) cmd_install ;;
    rollback) cmd_rollback ;;
    *) log "использование: $0 [install|rollback]"; exit 1 ;;
esac

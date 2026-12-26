#!/usr/bin/env bash
# 公网可用性监控（每 5 分钟 cron）：首页 /ai-agent /api/v1/pp-docs/health
# 连续 2 次失败触发告警，恢复时发送恢复通知；支持 Telegram 或通用 Webhook
set -uo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:${PATH:-}"

DEPLOY_DIR="${DEPLOY_DIR:-/opt/pp26}"
MONITOR_DIR="$DEPLOY_DIR/monitor"
BASE_URL="${MONITOR_BASE_URL:-https://www.yiyicat-ai.online}"

mkdir -p "$MONITOR_DIR/state"
if [ -f "$MONITOR_DIR/monitor.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$MONITOR_DIR/monitor.env"
  set +a
fi
BASE_URL="${MONITOR_BASE_URL:-$BASE_URL}"

STATE_FILE="$MONITOR_DIR/state/fail_count"
ALERTED_FILE="$MONITOR_DIR/state/alerted"
LOG_FILE="$MONITOR_DIR/monitor.log"

send_msg() {
  local msg="$1"
  echo "[$(date -Iseconds)] $msg" >> "$LOG_FILE"
  if [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ]; then
    curl -fsS -m 15 -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
      --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
      --data-urlencode "text=${msg}" >/dev/null 2>&1 || true
  fi
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    python3 -c 'import json,sys,urllib.request; req=urllib.request.Request(sys.argv[1], data=json.dumps({"text": sys.argv[2]}).encode(), headers={"Content-Type": "application/json"}, method="POST"); urllib.request.urlopen(req, timeout=15).read()' "$ALERT_WEBHOOK_URL" "$msg" >/dev/null 2>&1 || true
  fi
}

home_code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$BASE_URL/" || echo 000)"
landing_code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "$BASE_URL/ai-agent" || echo 000)"
health_body="$(curl -fsS -m 15 "$BASE_URL/api/v1/pp-docs/health" 2>/dev/null || true)"

ok=1
if [ "$home_code" != "200" ] || [ "$landing_code" != "200" ]; then ok=0; fi
if ! printf '%s' "$health_body" | grep -q '"healthy"'; then ok=0; fi

fails="$(cat "$STATE_FILE" 2>/dev/null || echo 0)"
if [ "$ok" = "1" ]; then
  echo 0 > "$STATE_FILE"
  if [ -f "$ALERTED_FILE" ]; then
    rm -f "$ALERTED_FILE"
    send_msg "[RECOVERED] YiYiCat AI 公网监控已恢复（$BASE_URL /、/ai-agent、health 全部正常）"
  else
    echo "[$(date -Iseconds)] OK home=$home_code landing=$landing_code health=healthy" >> "$LOG_FILE"
  fi
else
  fails=$((fails + 1))
  echo "$fails" > "$STATE_FILE"
  echo "[$(date -Iseconds)] FAIL (${fails} 次) home=$home_code landing=$landing_code health_ok=$(printf '%s' "$health_body" | grep -c healthy || true)" >> "$LOG_FILE"
  if [ "$fails" -ge 2 ] && [ ! -f "$ALERTED_FILE" ]; then
    touch "$ALERTED_FILE"
    send_msg "[ALERT] YiYiCat AI 公网服务异常：连续 ${fails} 次探测失败（home=$home_code landing=$landing_code health=$(printf '%s' "$health_body" | head -c 120)），请检查 VPS 与容器状态"
  fi
fi

# 日志体积保护（>2MB 时仅保留最近 5000 行）
if [ -f "$LOG_FILE" ] && [ "$(wc -c < "$LOG_FILE")" -gt 2097152 ]; then
  tail -n 5000 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
fi

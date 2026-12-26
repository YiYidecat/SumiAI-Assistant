#!/usr/bin/env bash
# 一键在 UptimeRobot 创建首页与 /health 监控（5 分钟间隔）
# 用法：UPTIMEROBOT_API_KEY=u123456-xxx bash scripts/setup-uptimerobot.sh
set -euo pipefail

: "${UPTIMEROBOT_API_KEY:?请先 export UPTIMEROBOT_API_KEY=<你的 UptimeRobot Main API Key>}"

DOMAIN="${MONITOR_DOMAIN:-https://www.yiyicat-ai.online}"

api_post() {
  local endpoint="$1"
  shift
  curl -fsS -m 30 -X POST "https://api.uptimerobot.com/v2/${endpoint}" \
    --data-urlencode "api_key=${UPTIMEROBOT_API_KEY}" \
    --data-urlencode "format=json" "$@"
}

EXISTING="$(api_post getMonitors)"

monitor_exists() {
  python3 -c '
import json, sys
data = json.loads(sys.argv[1])
url = sys.argv[2]
for m in data.get("monitors", []):
    if m.get("url", "").rstrip("/") == url.rstrip("/"):
        print("yes")
        break
' "$EXISTING" "$1"
}

ALERT_PARAMS=()
ALERT_CONTACTS="$(api_post getAlertContacts)"
DEFAULT_CONTACT="$(python3 -c '
import json, sys
data = json.loads(sys.argv[1])
for c in data.get("alert_contacts", []):
    if int(c.get("status", 0)) == 2:
        print(c["id"] + "_1_0")
        break
' "$ALERT_CONTACTS" 2>/dev/null || true)"
if [ -n "$DEFAULT_CONTACT" ]; then
  ALERT_PARAMS=(--data-urlencode "alert_contacts=${DEFAULT_CONTACT}")
fi

if [ "$(monitor_exists "$DOMAIN/")" = "yes" ]; then
  echo "首页监控已存在，跳过：$DOMAIN/"
else
  api_post newMonitor \
    --data-urlencode "friendly_name=YiYiCat AI Homepage" \
    --data-urlencode "url=$DOMAIN/" \
    --data-urlencode "type=1" \
    --data-urlencode "interval=300" \
    --data-urlencode "http_method=0" \
    "${ALERT_PARAMS[@]}" | python3 -m json.tool
fi

HEALTH_URL="$DOMAIN/api/v1/pp-docs/health"
if [ "$(monitor_exists "$HEALTH_URL")" = "yes" ]; then
  echo "Health 监控已存在，跳过：$HEALTH_URL"
else
  # type=2 keyword 监控；keyword_type=2 表示关键词 "healthy" 不存在时告警；interval=300s
  api_post newMonitor \
    --data-urlencode "friendly_name=YiYiCat AI API Health" \
    --data-urlencode "url=$HEALTH_URL" \
    --data-urlencode "type=2" \
    --data-urlencode "keyword_type=2" \
    --data-urlencode "keyword_value=healthy" \
    --data-urlencode "interval=300" \
    "${ALERT_PARAMS[@]}" | python3 -m json.tool
fi

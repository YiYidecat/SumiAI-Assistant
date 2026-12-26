#!/usr/bin/env bash
# 生产发布与自动回滚脚本（由 GitHub Actions 通过 SSH stdin 执行，也可在服务器手动执行）
# 必填环境变量：GHCR_OWNER, DEPLOY_TAG
# 可选环境变量：GHCR_TOKEN（默认留空走公开包匿名拉取）、GHCR_USER、DOMAIN_URL、DEPLOY_DIR
set -euo pipefail

: "${GHCR_OWNER:?需要设置 GHCR_OWNER}"
: "${DEPLOY_TAG:?需要设置 DEPLOY_TAG}"

DEPLOY_DIR="${DEPLOY_DIR:-/opt/pp26}"
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env)

cd "$DEPLOY_DIR"
test -f .env || { echo "缺少 $DEPLOY_DIR/.env" >&2; exit 1; }
test -f docker-compose.prod.yml || { echo "缺少 $DEPLOY_DIR/docker-compose.prod.yml" >&2; exit 1; }

persist_tag() {
  local tag="$1"
  if grep -q '^IMAGE_TAG=' .env; then
    sed -i "s|^IMAGE_TAG=.*|IMAGE_TAG=${tag}|" .env
  else
    printf '\nIMAGE_TAG=%s\n' "$tag" >> .env
  fi
  printf '%s\n' "$tag" > .deployed_tag
}

if [ -n "${GHCR_TOKEN:-}" ]; then
  echo "使用提供的 Token 登录 ghcr.io ..."
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "${GHCR_USER:-$GHCR_OWNER}" --password-stdin
else
  # 镜像包为 Public：清除服务器本地缓存的过期 PAT，避免匿名拉取被旧凭证干扰
  docker logout ghcr.io >/dev/null 2>&1 || true
fi

PREV_TAG="$(cat .deployed_tag 2>/dev/null || true)"
if [ -z "$PREV_TAG" ]; then
  PREV_TAG="$(grep -E '^IMAGE_TAG=' .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d ' "\r' || true)"
fi

check_release() {
  local i
  for i in $(seq 1 30); do
    if "${COMPOSE[@]}" exec -T web wget -qO- http://pp-docs-agent:8001/api/v1/pp-docs/health 2>/dev/null | grep -q '"healthy"' \
      && curl -fsS -m 15 http://127.0.0.1:8080/ >/dev/null 2>&1; then
      if [ -z "${DOMAIN_URL:-}" ] || {
        curl -fsS -m 20 "$DOMAIN_URL/" >/dev/null 2>&1 \
          && curl -fsS -m 20 "$DOMAIN_URL/ai-agent" >/dev/null 2>&1 \
          && curl -fsS -m 20 "$DOMAIN_URL/api/v1/pp-docs/health" 2>/dev/null | grep -q '"healthy"'
      }; then
        return 0
      fi
    fi
    echo "健康/冒烟检查尚未通过（第 ${i}/30 次），10 秒后重试..."
    sleep 10
  done
  return 1
}

install_backup_and_monitor_cron() {
  for s in backup-prod.sh monitor-prod.sh verify-backup-restore.sh; do
    if [ -f "$DEPLOY_DIR/$s" ]; then
      chmod 755 "$DEPLOY_DIR/$s"
      sed -i 's/\r$//' "$DEPLOY_DIR/$s"
    fi
  done
  if [ -f "$DEPLOY_DIR/backup-prod.sh" ] && [ -f "$DEPLOY_DIR/monitor-prod.sh" ] && command -v crontab >/dev/null 2>&1; then
    mkdir -p "$DEPLOY_DIR/backups"
    chmod 700 "$DEPLOY_DIR/backups" 2>/dev/null || true
    local existing
    existing="$(crontab -l 2>/dev/null | grep -v -E 'backup-prod\.sh|monitor-prod\.sh' | sed '/^[[:space:]]*$/d' || true)"
    {
      [ -n "$existing" ] && printf '%s\n' "$existing"
      printf '17 3 * * * /usr/bin/env bash %s/backup-prod.sh >> %s/backups/backup.log 2>&1\n' "$DEPLOY_DIR" "$DEPLOY_DIR"
      printf '*/5 * * * * /usr/bin/env bash %s/monitor-prod.sh\n' "$DEPLOY_DIR"
    } | crontab -
    echo "已安装每日备份与每 5 分钟公网监控 cron（crontab -l 可查看）"
  else
    echo "提示：未找到完整备份/监控脚本，跳过 crontab 自动安装（手动回滚旧分支属预期情况）"
  fi
}

echo "准备部署镜像标签: $DEPLOY_TAG（当前回滚基线: ${PREV_TAG:-none}）"
export GHCR_OWNER IMAGE_TAG="$DEPLOY_TAG"
"${COMPOSE[@]}" pull web pp-docs-agent
"${COMPOSE[@]}" up -d --remove-orphans

echo "等待新版本健康检查与冒烟测试（最长 5 分钟）..."
if check_release; then
  persist_tag "$DEPLOY_TAG"
  install_backup_and_monitor_cron
  docker image prune -f >/dev/null 2>&1 || true
  echo "部署成功，线上版本: $DEPLOY_TAG"
  exit 0
fi

echo "!!! 新版本健康检查或冒烟测试失败，打印最近日志并自动回滚 !!!"
"${COMPOSE[@]}" logs --tail 80 pp-docs-agent || true
if [ -n "$PREV_TAG" ] && [ "$PREV_TAG" != "$DEPLOY_TAG" ]; then
  export IMAGE_TAG="$PREV_TAG"
  "${COMPOSE[@]}" up -d --remove-orphans
  echo "已回滚到上一个版本镜像: $PREV_TAG（等待回滚版本恢复运行...）"
  sleep 15
  persist_tag "$PREV_TAG"
  echo "回滚操作完成，版本已恢复记录为: $PREV_TAG"
else
  echo "无可用历史版本标签可回滚，请立即人工排查"
fi
exit 1

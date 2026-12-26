#!/usr/bin/env bash
# 生产每日备份：PostgreSQL pg_dump + Qdrant 官方快照，本地保留 7 天，支持 rclone 异地同步
# 由 deploy 用户 crontab 定时执行，也可手动运行：bash /opt/pp26/backup-prod.sh
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:${PATH:-}"

DEPLOY_DIR="${DEPLOY_DIR:-/opt/pp26}"
BACKUP_ROOT="${BACKUP_ROOT:-$DEPLOY_DIR/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
PG_CONTAINER="${PG_CONTAINER:-pp26-postgres}"
API_CONTAINER="${API_CONTAINER:-pp26-api}"

cd "$DEPLOY_DIR"
test -f .env || { echo "缺少 $DEPLOY_DIR/.env" >&2; exit 1; }

get_env_val() {
  grep -E "^${1}=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '\r' || true
}

POSTGRES_USER="${POSTGRES_USER:-$(get_env_val POSTGRES_USER)}"
POSTGRES_DB="${POSTGRES_DB:-$(get_env_val POSTGRES_DB)}"
QDRANT_COLLECTION="${QDRANT_COLLECTION:-$(get_env_val QDRANT_COLLECTION)}"
QDRANT_COLLECTION="${QDRANT_COLLECTION:-pp_documents}"

STAMP="$(date +%Y%m%d_%H%M%S)"
DEST="$BACKUP_ROOT/$STAMP"
mkdir -p "$DEST"
chmod 700 "$BACKUP_ROOT" "$DEST"

echo "[backup] 开始备份 -> $DEST"

# 1) PostgreSQL 自定义格式逻辑备份
docker exec "$PG_CONTAINER" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges > "$DEST/pg.dump.tmp"
mv "$DEST/pg.dump.tmp" "$DEST/pg.dump"

# 记录备份时刻的表行数基线（供恢复演练精确比对）
{
  for tbl in users chat_sessions messages; do
    cnt="$(docker exec "$PG_CONTAINER" psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -t -A -c "SELECT count(*) FROM ${tbl};" | tr -d ' \r\n')"
    printf '%s=%s\n' "$tbl" "$cnt"
  done
} > "$DEST/pg_counts.txt"

# 2) Qdrant 快照（经 data-net 内 pp26-api 容器调 Qdrant API，无需宿主机端口映射）
SNAP_NAME="$(docker exec "$API_CONTAINER" python -c '
import json, sys, urllib.request
col = sys.argv[1]
req = urllib.request.Request(f"http://qdrant:6333/collections/{col}/snapshots", data=b"", method="POST")
with urllib.request.urlopen(req, timeout=180) as r:
    d = json.load(r)
print(d["result"]["name"])
' "$QDRANT_COLLECTION" | tr -d '\r\n')"

docker exec "$API_CONTAINER" python -c '
import sys, urllib.request
col, name = sys.argv[1], sys.argv[2]
with urllib.request.urlopen(f"http://qdrant:6333/collections/{col}/snapshots/{name}", timeout=300) as r:
    while True:
        chunk = r.read(262144)
        if not chunk:
            break
        sys.stdout.buffer.write(chunk)
    sys.stdout.buffer.flush()
' "$QDRANT_COLLECTION" "$SNAP_NAME" > "$DEST/qdrant.snapshot.tmp"
mv "$DEST/qdrant.snapshot.tmp" "$DEST/qdrant.snapshot"

# 服务端临时快照清理，防止 Qdrant 卷内快照堆积
docker exec "$API_CONTAINER" python -c '
import sys, urllib.request
col, name = sys.argv[1], sys.argv[2]
req = urllib.request.Request(f"http://qdrant:6333/collections/{col}/snapshots/{name}", method="DELETE")
try:
    urllib.request.urlopen(req, timeout=30).read()
except Exception:
    pass
' "$QDRANT_COLLECTION" "$SNAP_NAME" >/dev/null 2>&1 || true

# 备份时刻 Qdrant points_count 基线
docker exec "$API_CONTAINER" python -c '
import json, sys, urllib.request
col = sys.argv[1]
with urllib.request.urlopen(f"http://qdrant:6333/collections/{col}", timeout=30) as r:
    d = json.load(r)
print(d["result"]["points_count"])
' "$QDRANT_COLLECTION" | tr -d ' \r\n' > "$DEST/qdrant_points.txt"

chmod 600 "$DEST"/*
PG_BYTES="$(wc -c < "$DEST/pg.dump")"
QS_BYTES="$(wc -c < "$DEST/qdrant.snapshot")"
if [ "$PG_BYTES" -lt 1024 ] || [ "$QS_BYTES" -lt 1024 ]; then
  echo "备份文件体积异常（pg=$PG_BYTES, qdrant=$QS_BYTES）" >&2
  exit 1
fi

{
  echo "created_at=$(date -Iseconds)"
  echo "deployed_tag=$(cat .deployed_tag 2>/dev/null || true)"
  echo "postgres_dump_bytes=$PG_BYTES"
  echo "qdrant_snapshot_bytes=$QS_BYTES"
  sha256sum "$DEST/pg.dump" "$DEST/qdrant.snapshot" | awk -v d="$DEST" '{sub(d "/", "", $2); print "sha256_" $2 "=" $1}'
} > "$DEST/manifest.txt"
chmod 600 "$DEST/manifest.txt"

# 3) 本地 7 天滚动保留
find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +
echo "[backup] 本地备份完成（pg ${PG_BYTES} B, qdrant ${QS_BYTES} B），已清理 ${RETENTION_DAYS} 天前备份"

# 4) 可选 rclone 异地对象存储同步（在 /opt/pp26/backup.env 配置 RCLONE_REMOTE）
if [ -f "$DEPLOY_DIR/backup.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$DEPLOY_DIR/backup.env"
  set +a
fi
RCLONE_BIN="${RCLONE_BIN:-}"
if [ -z "$RCLONE_BIN" ]; then
  if command -v rclone >/dev/null 2>&1; then
    RCLONE_BIN="$(command -v rclone)"
  elif [ -x "$DEPLOY_DIR/bin/rclone" ]; then
    RCLONE_BIN="$DEPLOY_DIR/bin/rclone"
  fi
fi
if [ -n "${RCLONE_REMOTE:-}" ] && [ -n "$RCLONE_BIN" ]; then
  REMOTE_BASE="${RCLONE_REMOTE%/}"
  "$RCLONE_BIN" copy "$DEST" "$REMOTE_BASE/$STAMP"
  "$RCLONE_BIN" delete "$REMOTE_BASE" --min-age "${RETENTION_DAYS}d" --rmdirs --leave-root || true
  echo "[backup] 已同步到异地存储 $REMOTE_BASE/$STAMP 并完成远端 ${RETENTION_DAYS} 天清理"
else
  echo "[backup] 未配置 RCLONE_REMOTE，跳过异地同步（配置 /opt/pp26/backup.env 后自动开启）"
fi

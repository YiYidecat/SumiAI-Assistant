#!/usr/bin/env bash
# 备份恢复演练：把最近一次（或指定 BACKUP_DIR）备份恢复到一次性临时容器中校验，绝不动生产容器
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/pp26}"
BACKUP_ROOT="${BACKUP_ROOT:-$DEPLOY_DIR/backups}"
SRC_DIR="${BACKUP_DIR:-}"
if [ -z "$SRC_DIR" ]; then
  SRC_DIR="$(ls -1d "$BACKUP_ROOT"/2* 2>/dev/null | sort | tail -n 1 || true)"
fi
[ -n "$SRC_DIR" ] && [ -f "$SRC_DIR/pg.dump" ] && [ -f "$SRC_DIR/qdrant.snapshot" ] || {
  echo "找不到可用备份目录" >&2
  exit 1
}

PG_NAME="pp26-restore-pg-check"
QD_NAME="pp26-restore-qdrant-check"
COLLECTION="$(grep -E '^QDRANT_COLLECTION=' "$DEPLOY_DIR/.env" | tail -n 1 | cut -d= -f2- || true)"
COLLECTION="${COLLECTION:-pp_documents}"

cleanup() {
  docker rm -f "$PG_NAME" "$QD_NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup

echo "[drill] 使用备份目录: $SRC_DIR"
for tbl in users chat_sessions messages; do
  exp="$(grep "^${tbl}=" "$SRC_DIR/pg_counts.txt" | cut -d= -f2)"
  echo "  备份基线 $tbl=$exp"
done
echo "  备份基线 qdrant_points=$(cat "$SRC_DIR/qdrant_points.txt")"

# ── 1) PostgreSQL 恢复到临时容器 ──
docker run -d --name "$PG_NAME" --memory 160m \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=drill_pw -e POSTGRES_DB=restore_check \
  postgres:16-alpine >/dev/null

ready=0
for _ in $(seq 1 40); do
  if docker exec "$PG_NAME" pg_isready -U postgres -d restore_check >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 2
done
[ "$ready" = "1" ] || { echo "临时 Postgres 未就绪" >&2; exit 1; }

docker cp "$SRC_DIR/pg.dump" "$PG_NAME:/tmp/pg.dump"
docker exec "$PG_NAME" pg_restore -U postgres -d restore_check --no-owner --no-privileges --exit-on-error /tmp/pg.dump

for tbl in users chat_sessions messages; do
  exp="$(grep "^${tbl}=" "$SRC_DIR/pg_counts.txt" | cut -d= -f2)"
  got="$(docker exec "$PG_NAME" psql -U postgres -d restore_check -t -A -c "SELECT count(*) FROM ${tbl};" | tr -d ' \r\n')"
  echo "[drill] Postgres 恢复校验 ${tbl}: 备份=${exp} 恢复=${got}"
  [ "$got" = "$exp" ] || { echo "表 $tbl 行数不一致" >&2; exit 1; }
done
echo "[drill] Postgres 恢复演练通过"
docker rm -f "$PG_NAME" >/dev/null 2>&1

# ── 2) Qdrant 快照恢复到临时容器 ──
docker run -d --name "$QD_NAME" --memory 192m \
  -p 127.0.0.1:16333:6333 \
  qdrant/qdrant:v1.18.3 >/dev/null

qd_ready=0
for _ in $(seq 1 45); do
  if python3 -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:16333/readyz", timeout=2)' 2>/dev/null; then
    qd_ready=1
    break
  fi
  sleep 2
done
[ "$qd_ready" = "1" ] || { echo "临时 Qdrant 未就绪" >&2; exit 1; }

python3 - "$SRC_DIR/qdrant.snapshot" "$COLLECTION" <<'PY'
import sys, urllib.request, uuid

path, col = sys.argv[1], sys.argv[2]
boundary = "----yiyicatdrill" + uuid.uuid4().hex
filename = "backup.snapshot"
data = open(path, "rb").read()
body = (
    f"--{boundary}\r\n"
    f'Content-Disposition: form-data; name="snapshot"; filename="{filename}"\r\n'
    "Content-Type: application/octet-stream\r\n\r\n"
).encode("utf-8") + data + f"\r\n--{boundary}--\r\n".encode("utf-8")

url = f"http://127.0.0.1:16333/collections/{col}/snapshots/upload?priority=snapshot&wait=true"
req = urllib.request.Request(url, data=body, method="POST", headers={
    "Content-Type": f"multipart/form-data; boundary={boundary}",
})
with urllib.request.urlopen(req, timeout=300) as r:
    print("[drill] Qdrant snapshot upload status:", r.status, r.read().decode()[:200])
PY

python3 - "$COLLECTION" "$(cat "$SRC_DIR/qdrant_points.txt")" <<'PY'
import json, sys, time, urllib.request

col, expected = sys.argv[1], int(sys.argv[2])
url = f"http://127.0.0.1:16333/collections/{col}"
for attempt in range(60):
    with urllib.request.urlopen(url, timeout=10) as r:
        info = json.load(r)["result"]
    status = info.get("status")
    pts = info.get("points_count")
    if status == "green" and pts == expected:
        print(f"[drill] Qdrant 恢复校验通过: status={status} points_count={pts}（与备份基线一致）")
        sys.exit(0)
    time.sleep(2)
raise SystemExit(f"Qdrant 恢复状态异常: status={status} points_count={pts} expected={expected}")
PY

echo "[drill] 全部恢复演练通过（临时容器将在退出时自动销毁）"

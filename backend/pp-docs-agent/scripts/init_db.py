"""数据库初始化脚本 — 创建所有表结构

用法:
    cd backend/pp-docs-agent
    python -m scripts.init_db
"""

import asyncio
import sys
from pathlib import Path

# 将项目根目录添加到 Python 路径
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent
sys.path.insert(0, str(project_root))

from app.db.database import init_db, close_db


async def main():
    """初始化数据库表结构"""
    print("[START] Initializing database...")
    try:
        await init_db()
        print("[OK] Database tables created successfully!")
        print("   Tables created:")
        print("   - users")
        print("   - chat_sessions")
        print("   - messages")
        print("   - feedback")
    except Exception as e:
        print(f"[ERROR] Database init failed: {e}")
        raise
    finally:
        await close_db()
        print("[DONE] Database connection closed")


if __name__ == "__main__":
    asyncio.run(main())

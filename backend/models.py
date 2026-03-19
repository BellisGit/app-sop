#!/usr/bin/env python3
"""
SOP 系统数据模型
- SQLite 数据库（位于 exe 旁边）
- 用户表：管理员登录
- 设备表：展示端注册
- 命令表：离线命令持久化
"""
import sqlite3
import os
import sys
import json
import uuid
import hashlib
from datetime import datetime
from contextlib import contextmanager

# ============== 路径处理 ==============
def get_data_dir():
    """获取用户可写的数据目录"""
    if getattr(sys, 'frozen', False):
        base = os.path.dirname(sys.executable)
    else:
        base = os.path.dirname(os.path.abspath(__file__))

    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        user_dir = os.path.join(local_app_data, "SOP Server")
        try:
            os.makedirs(user_dir, exist_ok=True)
            test_file = os.path.join(user_dir, ".write_test")
            with open(test_file, "w") as f:
                f.write("ok")
            os.remove(test_file)
            return user_dir
        except Exception:
            pass
    return base

DATA_DIR = get_data_dir()
DB_PATH = os.path.join(DATA_DIR, "sop.db")


# ============== 数据库连接 ==============
@contextmanager
def get_db():
    """数据库连接上下文管理器"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ============== 数据库初始化 ==============
def init_db():
    """初始化数据库表"""
    os.makedirs(DATA_DIR, exist_ok=True)

    with get_db() as conn:
        cursor = conn.cursor()

        # 用户表
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT DEFAULT 'admin',
                must_change_password INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        # 设备表
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS devices (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                uuid TEXT UNIQUE NOT NULL,
                display_name TEXT,
                sequence_num TEXT,
                status TEXT DEFAULT 'offline',
                last_seen TIMESTAMP,
                assigned_job TEXT DEFAULT '',
                device_info TEXT DEFAULT '{}',
                current_job TEXT DEFAULT '',
                current_image TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')

        # 命令表
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS commands (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id INTEGER NOT NULL,
                command_type TEXT NOT NULL,
                payload TEXT NOT NULL,
                status TEXT DEFAULT 'pending',
                sent_at TIMESTAMP,
                acknowledged_at TIMESTAMP,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
            )
        ''')

        # 创建索引
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_devices_uuid ON devices(uuid)')
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_devices_status ON devices(status)')
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_commands_device_id ON commands(device_id)')
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_commands_status ON commands(status)')

        # 创建默认管理员账号
        cursor.execute('SELECT COUNT(*) FROM users WHERE username = ?', ('admin',))
        if cursor.fetchone()[0] == 0:
            password_hash = hash_password('admin123')
            cursor.execute('''
                INSERT INTO users (username, password_hash, role, must_change_password)
                VALUES (?, ?, 'admin', 1)
            ''', ('admin', password_hash))
            print("[DB] 默认管理员账号已创建: admin / admin123（请首次登录后修改密码）")


# ============== 密码处理 ==============
def hash_password(password: str) -> str:
    """密码哈希"""
    return hashlib.sha256(password.encode()).hexdigest()


def verify_password(password: str, password_hash: str) -> bool:
    """验证密码"""
    return hash_password(password) == password_hash


# ============== 用户操作 ==============
def create_user(username: str, password: str, role: str = 'admin') -> int:
    """创建用户"""
    with get_db() as conn:
        cursor = conn.cursor()
        password_hash = hash_password(password)
        cursor.execute('''
            INSERT INTO users (username, password_hash, role)
            VALUES (?, ?, ?)
        ''', (username, password_hash, role))
        return cursor.lastrowid


def get_user_by_username(username: str) -> dict:
    """根据用户名获取用户"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM users WHERE username = ?', (username,))
        row = cursor.fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: int) -> dict:
    """根据ID获取用户"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM users WHERE id = ?', (user_id,))
        row = cursor.fetchone()
        return dict(row) if row else None


def update_user_password(user_id: int, new_password: str):
    """更新用户密码"""
    with get_db() as conn:
        cursor = conn.cursor()
        password_hash = hash_password(new_password)
        cursor.execute('''
            UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?
        ''', (password_hash, user_id))


def list_users() -> list:
    """列出所有用户"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT id, username, role, must_change_password, created_at FROM users ORDER BY id')
        return [dict(row) for row in cursor.fetchall()]


def delete_user(user_id: int):
    """删除用户（不能删除自己）"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('DELETE FROM users WHERE id = ? AND role != ?', (user_id, 'admin'))
        return cursor.rowcount > 0


# ============== 设备操作 ==============
def register_device(uuid: str, display_name: str = '', device_info: dict = None) -> dict:
    """注册设备（首次启动时调用）"""
    with get_db() as conn:
        cursor = conn.cursor()

        # 检查是否已存在
        cursor.execute('SELECT * FROM devices WHERE uuid = ?', (uuid,))
        existing = cursor.fetchone()

        if existing:
            # 已存在，更新最后在线时间
            cursor.execute('''
                UPDATE devices SET status = 'online', last_seen = CURRENT_TIMESTAMP,
                device_info = ?, updated_at = CURRENT_TIMESTAMP
                WHERE uuid = ?
            ''', (json.dumps(device_info or {}), uuid))
            return dict(existing)

        # 新设备
        cursor.execute('''
            INSERT INTO devices (uuid, display_name, status, last_seen, device_info)
            VALUES (?, ?, 'online', CURRENT_TIMESTAMP, ?)
        ''', (uuid, display_name or f'设备_{uuid[:8]}', json.dumps(device_info or {})))
        device_id = cursor.lastrowid

        cursor.execute('SELECT * FROM devices WHERE id = ?', (device_id,))
        return dict(cursor.fetchone())


def update_device_heartbeat(uuid: str):
    """更新设备心跳"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE devices SET status = 'online', last_seen = CURRENT_TIMESTAMP WHERE uuid = ?
        ''', (uuid,))


def list_devices() -> list:
    """列出所有设备"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            SELECT id, uuid, display_name, sequence_num, status, last_seen,
                   assigned_job, device_info, current_job, current_image, created_at, updated_at
            FROM devices ORDER BY id DESC
        ''')
        rows = cursor.fetchall()
        result = []
        for row in rows:
            d = dict(row)
            d['assigned_jobs'] = d.get('assigned_job', '')
            d['device_info'] = json.loads(d['device_info'] or '{}')
            result.append(d)
        return result


def get_device_by_uuid(uuid: str) -> dict:
    """根据UUID获取设备"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT * FROM devices WHERE uuid = ?', (uuid,))
        row = cursor.fetchone()
        if not row:
            return None
        d = dict(row)
        d['assigned_jobs'] = d.get('assigned_job', '')
        d['device_info'] = json.loads(d['device_info'] or '{}')
        return d


def update_device(device_id: int, display_name: str = None, sequence_num: str = None,
                  assigned_job: str = None) -> bool:
    """更新设备信息"""
    with get_db() as conn:
        cursor = conn.cursor()
        updates = []
        params = []

        if display_name is not None:
            updates.append('display_name = ?')
            params.append(display_name)
        if sequence_num is not None:
            updates.append('sequence_num = ?')
            params.append(sequence_num)
        if assigned_job is not None:
            updates.append('assigned_job = ?')
            params.append(assigned_job)

        if not updates:
            return False

        updates.append('updated_at = CURRENT_TIMESTAMP')
        params.append(device_id)

        cursor.execute(f'''
            UPDATE devices SET {", ".join(updates)} WHERE id = ?
        ''', params)
        return cursor.rowcount > 0


def update_device_display(uuid: str, current_job: str = '', current_image: str = '') -> bool:
    """更新设备当前显示的作业/图片"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE devices SET current_job = ?, current_image = ?, updated_at = CURRENT_TIMESTAMP WHERE uuid = ?
        ''', (current_job, current_image, uuid))
        return cursor.rowcount > 0


def delete_device(device_id: int) -> bool:
    """删除设备"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('DELETE FROM devices WHERE id = ?', (device_id,))
        return cursor.rowcount > 0


def mark_device_offline(uuid: str):
    """标记设备离线（服务器检测超时设备）"""
    with get_db() as conn:
        cursor = conn.cursor()
        # 超过5分钟没心跳视为离线
        cursor.execute('''
            UPDATE devices SET status = 'offline'
            WHERE uuid = ? AND last_seen < datetime('now', '-5 minutes')
        ''', (uuid,))


# ============== 命令操作 ==============
def create_command(device_id: int, command_type: str, payload: dict) -> int:
    """创建命令（存入数据库，支持离线持久化）"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO commands (device_id, command_type, payload, status)
            VALUES (?, ?, ?, 'pending')
        ''', (device_id, command_type, json.dumps(payload, ensure_ascii=False)))
        return cursor.lastrowid


def get_pending_commands(device_id: int) -> list:
    """获取待发送的命令（设备重连时调用）"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            SELECT * FROM commands
            WHERE device_id = ? AND status = 'pending'
            ORDER BY created_at ASC
        ''', (device_id,))
        return [dict(row) for row in cursor.fetchall()]


def mark_command_sent(command_id: int):
    """标记命令已发送"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE commands SET status = 'sent', sent_at = CURRENT_TIMESTAMP WHERE id = ?
        ''', (command_id,))


def mark_command_acknowledged(command_id: int):
    """标记命令已确认"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE commands SET status = 'acknowledged', acknowledged_at = CURRENT_TIMESTAMP WHERE id = ?
        ''', (command_id,))


def acknowledge_all_pending(device_id: int):
    """设备重连时确认所有 pending 命令"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('''
            UPDATE commands
            SET status = 'acknowledged', acknowledged_at = CURRENT_TIMESTAMP
            WHERE device_id = ? AND status IN ('pending', 'sent')
        ''', (device_id,))


def list_commands(device_id: int = None, limit: int = 100) -> list:
    """列出命令历史"""
    with get_db() as conn:
        cursor = conn.cursor()
        if device_id:
            cursor.execute('''
                SELECT c.*, d.uuid, d.display_name
                FROM commands c
                JOIN devices d ON c.device_id = d.id
                WHERE c.device_id = ?
                ORDER BY c.created_at DESC LIMIT ?
            ''', (device_id, limit))
        else:
            cursor.execute('''
                SELECT c.*, d.uuid, d.display_name
                FROM commands c
                JOIN devices d ON c.device_id = d.id
                ORDER BY c.created_at DESC LIMIT ?
            ''', (limit,))
        return [dict(row) for row in cursor.fetchall()]


def get_command_stats() -> dict:
    """获取命令统计"""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute('SELECT COUNT(*) FROM commands WHERE status = "pending"')
        pending = cursor.fetchone()[0]
        cursor.execute('SELECT COUNT(*) FROM commands WHERE status = "sent"')
        sent = cursor.fetchone()[0]
        cursor.execute('SELECT COUNT(*) FROM commands WHERE status = "acknowledged"')
        acknowledged = cursor.fetchone()[0]
        return {
            'pending': pending,
            'sent': sent,
            'acknowledged': acknowledged,
            'total': pending + sent + acknowledged
        }


if __name__ == '__main__':
    init_db()
    print(f"数据库已初始化: {DB_PATH}")
    users = list_users()
    print(f"用户数: {len(users)}")

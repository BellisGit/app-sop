import sys
import os
import json
import threading
import time
import bcrypt
import jwt
import time as _time

# 获取当前脚本所在目录（兼容PyInstaller打包）
def get_base_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))

BASE_DIR = get_base_dir()
sys.path.insert(0, BASE_DIR)

# 禁用 chromadb 的遥测，避免打包后缺少 posthog 模块
import os
os.environ['CHROMADB_TELEMETRY_DISABLED'] = 'true'

from build_embedding import *
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# 运行时数据目录
def get_data_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return BASE_DIR

DATA_DIR = get_data_dir()

# JWT 配置
JWT_SECRET = 'sop-system-secret-key-2024'
JWT_ALGORITHM = 'HS256'
JWT_EXPIRE_HOURS = 24 * 7

# 密码哈希
def hash_password(password):
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password, hashed):
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def generate_token(user_id, username, role='admin'):
    payload = {
        'user_id': user_id,
        'username': username,
        'role': role,
        'exp': int(_time.time()) + JWT_EXPIRE_HOURS * 3600,
        'iat': int(_time.time()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

# 轻量数据库（SQLite，无 Flask 依赖）
import sqlite3

def get_db():
    db_path = os.path.join(DATA_DIR, 'sop.db')
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    cur = conn.cursor()
    # 用户表
    cur.execute('''CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        must_change_password INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )''')
    # 设备表
    cur.execute('''CREATE TABLE IF NOT EXISTS devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uuid TEXT UNIQUE NOT NULL,
        display_name TEXT,
        last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )''')
    # 命令队列表
    cur.execute('''CREATE TABLE IF NOT EXISTS command_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        device_uuid TEXT NOT NULL,
        command_type TEXT NOT NULL,
        payload TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        delivered INTEGER DEFAULT 0
    )''')
    # 创建默认管理员
    cur.execute("SELECT id FROM users WHERE username='admin'")
    if not cur.fetchone():
        cur.execute("INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
                    ('admin', hash_password('admin123'), 'admin'))
        print('[AUTH] 默认管理员账号已创建: admin / admin123')
    conn.commit()
    conn.close()

# 启动时初始化数据库
init_db()

# PDF同步守护线程
def start_sync_daemon():
    try:
        from pdf_sync_monitor import SOPPDFSync
        from datetime import datetime, time as dt_time

        sync = SOPPDFSync()

        def get_seconds_until_2am():
            now = datetime.now()
            target = datetime.combine(now.date(), dt_time(2, 0))
            if now.hour >= 2:
                from datetime import timedelta
                target = datetime.combine(now.date() + timedelta(days=1), dt_time(2, 0))
            return (target - now).total_seconds()

        print('[SyncDaemon] PDF同步守护线程已启动，将在每天凌晨2点执行')

        while True:
            wait_seconds = get_seconds_until_2am()
            print(f'[SyncDaemon] 下次同步: 凌晨2点（{int(wait_seconds/3600)}小时后）')
            time.sleep(wait_seconds)
            print('[SyncDaemon] 开始执行PDF同步...')
            try:
                sync.run(dry_run=False)
                print('[SyncDaemon] 同步完成')
            except Exception as e:
                print(f'[SyncDaemon] 同步出错: {e}')
    except Exception as e:
        print(f'[SyncDaemon] 守护线程启动失败: {e}')

# 加载配置
def load_config():
    runtime_config = os.path.join(DATA_DIR, 'config.json')
    if os.path.exists(runtime_config):
        try:
            with open(runtime_config, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {'server': {'host': '0.0.0.0', 'port': 8765}}

config = load_config()
SERVER_HOST = config.get('server', {}).get('host', '0.0.0.0')
SERVER_PORT = config.get('server', {}).get('port', 8765)


class APIHandler(BaseHTTPRequestHandler):

    def _send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def _read_body(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length).decode('utf-8') if content_length > 0 else ''
        return json.loads(body) if body else {}

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)

        try:
            if path == '/api/suggest':
                query = params.get('q', [''])[0]
                limit = int(params.get('limit', [10])[0])
                result = suggest_job_names(query, limit)
                self._send_json(result)

            elif path == '/api/search':
                job_name = params.get('job', [''])[0]
                result = search_by_job_name(job_name)
                self._send_json(result)

            elif path == '/api/search-text':
                text = params.get('q', [''])[0]
                result = search_by_text_description(text)
                self._send_json(result)

            elif path == '/api/search-hybrid':
                query = params.get('q', [''])[0]
                result = search_hybrid(query)
                self._send_json(result)

            elif path == '/api/search/full':
                query = params.get('q', [''])[0]
                top_k = int(params.get('top_k', [10])[0])
                results = search_hybrid(query, top_k)
                for r in results:
                    img_path = r.get('image_path', '')
                    if img_path:
                        basename = os.path.basename(img_path)
                        img_dir = os.path.join(DATA_DIR, 'pdf_images')
                        if os.path.isabs(img_path) and os.path.exists(img_path):
                            r['image_url'] = f'/api/image/{basename}'
                        elif os.path.exists(os.path.join(img_dir, basename)):
                            r['image_url'] = f'/api/image/{basename}'
                self._send_json(results)

            elif path == '/api/stats':
                self._send_json(get_stats())

            elif path == '/api/images':
                img_dir = os.path.join(DATA_DIR, 'pdf_images')
                if os.path.exists(img_dir):
                    files = [f for f in os.listdir(img_dir) if f.endswith(('.jpg', '.jpeg', '.png'))]
                else:
                    files = []
                self._send_json(files)

            elif path.startswith('/api/image/'):
                filename = path.split('/api/image/')[-1]
                safe = os.path.basename(filename)
                img_dir = os.path.join(DATA_DIR, 'pdf_images')
                file_path = os.path.join(img_dir, safe)
                if os.path.exists(file_path):
                    ext = os.path.splitext(safe)[1].lower()
                    ctype = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png'}.get(ext.lstrip('.'), 'application/octet-stream')
                    self.send_response(200)
                    self.send_header('Content-Type', ctype)
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    with open(file_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self._send_json({'error': 'not found'}, 404)

            elif path == '/api/devices':
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT id, uuid, display_name, last_seen FROM devices")
                rows = [dict(r) for r in cur.fetchall()]
                conn.close()
                self._send_json(rows)

            elif path == '/api/devices/online':
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT uuid FROM devices WHERE last_seen > datetime('now', '-1 minute')")
                uuids = [r['uuid'] for r in cur.fetchall()]
                conn.close()
                self._send_json({'online_uuids': uuids})

            elif path.startswith('/api/devices/') and '/pending-commands' in path:
                uuid = path.split('/api/devices/')[1].split('/pending-commands')[0]
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT id, command_type, payload, created_at FROM command_queue WHERE device_uuid=? AND delivered=0 ORDER BY created_at ASC", (uuid,))
                rows = [{'id': r['id'], 'type': r['command_type'], 'payload': json.loads(r['payload'] or '{}'), 'created_at': r['created_at']} for r in cur.fetchall()]
                # 标记已送达
                if rows:
                    ids = ','.join(str(r['id']) for r in rows)
                    cur.execute(f"UPDATE command_queue SET delivered=1 WHERE id IN ({ids})")
                    conn.commit()
                conn.close()
                self._send_json(rows)

            elif path == '/api/command/history':
                limit = int(params.get('limit', [100])[0])
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT * FROM command_queue ORDER BY created_at DESC LIMIT ?", (limit,))
                rows = [dict(r) for r in cur.fetchall()]
                conn.close()
                self._send_json(rows)

            elif path == '/api/command/stats':
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT COUNT(*) as total FROM command_queue")
                total = cur.fetchone()['total']
                cur.execute("SELECT COUNT(*) as pending FROM command_queue WHERE delivered=0")
                pending = cur.fetchone()['pending']
                conn.close()
                self._send_json({'total': total, 'pending': pending})

            elif path == '/api/auth/me':
                auth_header = self.headers.get('Authorization', '')
                if not auth_header.startswith('Bearer '):
                    self._send_json({'error': 'no token'}, 401)
                    return
                token = auth_header[7:]
                try:
                    payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
                    self._send_json({'id': payload['user_id'], 'username': payload['username'], 'role': payload['role']})
                except jwt.ExpiredSignatureError:
                    self._send_json({'error': 'token expired'}, 401)
                except jwt.InvalidTokenError:
                    self._send_json({'error': 'invalid token'}, 401)

            elif path == '/':
                self._send_json({'status': 'ok', 'service': 'SOP API Server'})

            else:
                self._send_json({'error': 'not found'}, 404)

        except Exception as e:
            import traceback
            traceback.print_exc()
            self._send_json({'error': str(e)}, 500)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            data = self._read_body()

            if path == '/api/auth/login':
                username = data.get('username', '').strip()
                password = data.get('password', '')
                if not username or not password:
                    self._send_json({'error': '用户名和密码不能为空'}, 400)
                    return
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT * FROM users WHERE username=?", (username,))
                user = cur.fetchone()
                conn.close()
                if not user or not verify_password(password, user['password_hash']):
                    self._send_json({'error': '用户名或密码错误'}, 401)
                    return
                token = generate_token(user['id'], user['username'], user['role'])
                self._send_json({
                    'token': token,
                    'user': {
                        'id': user['id'],
                        'username': user['username'],
                        'role': user['role'],
                        'must_change_password': bool(user['must_change_password']),
                    }
                })

            elif path == '/api/auth/change-password':
                auth_header = self.headers.get('Authorization', '')
                if not auth_header.startswith('Bearer '):
                    self._send_json({'error': 'unauthorized'}, 401)
                    return
                try:
                    payload = jwt.decode(auth_header[7:], JWT_SECRET, algorithms=[JWT_ALGORITHM])
                except:
                    self._send_json({'error': 'invalid token'}, 401)
                    return
                old_pw = data.get('old_password', '')
                new_pw = data.get('new_password', '')
                if not new_pw or len(new_pw) < 6:
                    self._send_json({'error': '新密码长度不能少于6位'}, 400)
                    return
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT password_hash FROM users WHERE id=?", (payload['user_id'],))
                user = cur.fetchone()
                if not user or not verify_password(old_pw, user['password_hash']):
                    conn.close()
                    self._send_json({'error': '原密码错误'}, 400)
                    return
                cur.execute("UPDATE users SET password_hash=?, must_change_password=0 WHERE id=?",
                            (hash_password(new_pw), payload['user_id']))
                conn.commit()
                conn.close()
                self._send_json({'message': '密码修改成功'})

            elif path == '/api/devices/register':
                uuid = data.get('uuid', '')
                display_name = data.get('display_name', '')
                conn = get_db()
                cur = conn.cursor()
                cur.execute("INSERT OR REPLACE INTO devices (uuid, display_name, last_seen) VALUES (?, ?, datetime('now'))",
                            (uuid, display_name))
                conn.commit()
                conn.close()
                self._send_json({'success': True})

            elif path == '/api/devices/heartbeat':
                uuid = data.get('uuid', '')
                conn = get_db()
                cur = conn.cursor()
                cur.execute("UPDATE devices SET last_seen=datetime('now') WHERE uuid=?", (uuid,))
                conn.commit()
                conn.close()
                self._send_json({'success': True})

            elif path == '/api/command/send':
                device_uuid = data.get('device_uuid', '')
                command_type = data.get('type', '')
                payload = json.dumps(data.get('payload', {}))
                conn = get_db()
                cur = conn.cursor()
                cur.execute("INSERT INTO command_queue (device_uuid, command_type, payload) VALUES (?, ?, ?)",
                            (device_uuid, command_type, payload))
                conn.commit()
                conn.close()
                self._send_json({'success': True})

            elif path == '/api/command/send-all':
                command_type = data.get('type', '')
                payload = json.dumps(data.get('payload', {}))
                conn = get_db()
                cur = conn.cursor()
                cur.execute("SELECT uuid FROM devices")
                rows = cur.fetchall()
                for row in rows:
                    cur.execute("INSERT INTO command_queue (device_uuid, command_type, payload) VALUES (?, ?, ?)",
                                (row['uuid'], command_type, payload))
                conn.commit()
                conn.close()
                self._send_json({'success': True, 'sent': len(rows)})

            else:
                self._send_json({'error': 'not found'}, 404)

        except json.JSONDecodeError:
            self._send_json({'error': 'invalid JSON'}, 400)
        except Exception as e:
            import traceback
            traceback.print_exc()
            self._send_json({'error': str(e)}, 500)

    def log_message(self, format, *args):
        pass


if __name__ == '__main__':
    sync_thread = threading.Thread(target=start_sync_daemon, daemon=True)
    sync_thread.start()
    print('[SyncDaemon] PDF同步守护线程已启动')

    print(f'API Server running on http://{SERVER_HOST}:{SERVER_PORT}')
    server = HTTPServer((SERVER_HOST, SERVER_PORT), APIHandler)
    server.serve_forever()

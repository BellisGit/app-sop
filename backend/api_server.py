import sys
import os
import json
import threading
import time

# 获取当前脚本所在目录（兼容PyInstaller打包）
def get_base_dir():
    """获取基础目录，兼容开发环境和打包环境

    - 打包后：exe 所在目录（所有路径统一，避免 _MEIPASS 混乱）
    - 开发环境：脚本所在目录
    """
    if getattr(sys, 'frozen', False):
        # PyInstaller 打包后：exe 所在目录
        return os.path.dirname(sys.executable)
    else:
        # 开发环境
        return os.path.dirname(os.path.abspath(__file__))

BASE_DIR = get_base_dir()
sys.path.insert(0, BASE_DIR)

from build_embedding import *
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# 运行时数据目录（用于存储用户数据）
def get_data_dir():
    """获取用户数据目录"""
    if getattr(sys, 'frozen', False):
        # 打包后使用 exe 所在目录
        return os.path.dirname(sys.executable)
    return BASE_DIR

DATA_DIR = get_data_dir()

# 加载配置 - 优先运行时目录
def load_config():
    # 运行时配置文件（exe所在目录）
    runtime_config = os.path.join(DATA_DIR, "config.json")
    if os.path.exists(runtime_config):
        with open(runtime_config, 'r', encoding='utf-8') as f:
            return json.load(f)

    # 打包内置配置
    packed_config = os.path.join(BASE_DIR, "config.json")
    if os.path.exists(packed_config):
        with open(packed_config, 'r', encoding='utf-8') as f:
            return json.load(f)

    return {"server": {"host": "localhost", "port": 8765}}

config = load_config()
SERVER_HOST = config.get("server", {}).get("host", "localhost")
SERVER_PORT = config.get("server", {}).get("port", 8765)

# PDF同步守护线程
def start_sync_daemon():
    """启动PDF同步守护线程 - 每天凌晨2点执行"""
    try:
        from pdf_sync_monitor import SOPPDFSync
        from datetime import datetime, time as dt_time

        sync = SOPPDFSync()

        def get_seconds_until_2am():
            """计算到凌晨2点的秒数"""
            now = datetime.now()
            target = datetime.combine(now.date(), dt_time(2, 0))
            if now.hour >= 2:
                # 已过2点，等到明天
                from datetime import timedelta
                target = datetime.combine(now.date() + timedelta(days=1), dt_time(2, 0))
            return (target - now).total_seconds()

        print("[SyncDaemon] PDF同步守护线程已启动，将在每天凌晨2点执行")

        while True:
            # 等到凌晨2点
            wait_seconds = get_seconds_until_2am()
            print(f"[SyncDaemon] 下次同步: 凌晨2点（{int(wait_seconds/3600)}小时后）")
            time.sleep(wait_seconds)

            # 执行同步
            print("[SyncDaemon] 开始执行PDF同步...")
            try:
                sync.run(dry_run=False)
                print("[SyncDaemon] 同步完成")
            except Exception as e:
                print(f"[SyncDaemon] 同步出错: {e}")

    except Exception as e:
        print(f"[SyncDaemon] 守护线程启动失败: {e}")

class APIHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)

        try:
            if path == '/api/suggest':
                query = params.get('q', [''])[0]
                limit = int(params.get('limit', [10])[0])
                result = suggest_job_names(query, limit)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())

            elif path == '/api/search':
                job_name = params.get('job', [''])[0]
                result = search_by_job_name(job_name)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())

            elif path == '/api/search-text':
                text = params.get('q', [''])[0]
                result = search_by_text_description(text)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())

            elif path == '/api/search-hybrid':
                query = params.get('q', [''])[0]
                result = search_hybrid(query)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())

            elif path == '/api/stats':
                result = get_stats()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(result).encode())

            else:
                self.send_response(404)
                self.end_headers()
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode())

    def log_message(self, format, *args):
        pass

if __name__ == '__main__':
    # 启动PDF同步守护线程
    sync_thread = threading.Thread(target=start_sync_daemon, daemon=True)
    sync_thread.start()
    print('[SyncDaemon] PDF同步守护线程已启动')

    # 启动HTTP服务
    server = HTTPServer((SERVER_HOST, SERVER_PORT), APIHandler)
    print(f'API Server running on http://{SERVER_HOST}:{SERVER_PORT}')
    server.serve_forever()

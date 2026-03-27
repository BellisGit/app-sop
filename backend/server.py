#!/usr/bin/env python3
"""
SOP 系统主服务器
- Flask HTTP API（端口 8765）
- 包含：认证、设备管理、命令推送、检索 API
- PDF 同步守护线程（凌晨2点）
"""
import sys
import os

# ============== 路径处理 ==============
def get_data_dir():
    """获取用户可写的数据目录"""
    if getattr(sys, 'frozen', False):
        base = os.path.dirname(sys.executable)
    else:
        base = os.path.dirname(os.path.abspath(__file__))

    # 优先用 %LOCALAPPDATA%（用户可写），其次用 exe 同目录
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        user_dir = os.path.join(local_app_data, "SOP Server")
        try:
            os.makedirs(user_dir, exist_ok=True)
            # 创建运行时子目录（pdf_images 和 chroma_db 不打包，随安装后首次运行自动创建）
            for sub in ("pdf_images", "chroma_db"):
                os.makedirs(os.path.join(user_dir, sub), exist_ok=True)
            # 验证可写
            test_file = os.path.join(user_dir, ".write_test")
            with open(test_file, "w") as f:
                f.write("ok")
            os.remove(test_file)
            return user_dir
        except Exception:
            pass
    return base

DATA_DIR = get_data_dir()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# ============== Flask 应用 ==============
from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import threading
import time
import json

app = Flask(__name__, static_folder=None)  # 禁用内置静态服务，我们自定义 /static 路由
try:
    from flask_cors import CORS
    CORS(app)
except ImportError:
    print('[WARN] flask-cors not installed, using manual CORS headers')

@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    return response

# ============== 初始化数据 ==============
# 初始化数据库（创建表和默认账号）
from models import init_db
init_db()

# ============== 加载配置（支持两种路径：exe同目录 或 _internal）==============
def find_config():
    """查找配置文件，优先从 exe 同目录，其次 _internal"""
    exe_dir = DATA_DIR
    internal_dir = os.path.join(exe_dir, "_internal") if getattr(sys, 'frozen', False) else exe_dir

    for d in [exe_dir, internal_dir]:
        config_path = os.path.join(d, "config.json")
        if os.path.exists(config_path):
            return config_path
    return os.path.join(exe_dir, "config.json")

CONFIG_FILE = find_config()
CHROMA_PERSIST_DIR = os.path.join(DATA_DIR, "chroma_db")
IMAGES_DIR = os.path.join(DATA_DIR, "pdf_images")
LOGS_DIR = os.path.join(DATA_DIR, "logs")

# 图片列表缓存（TTL = 30s，避免频繁 os.listdir 扫描）
_images_cache: dict = {'files': [], 'ts': 0.0}
_IMAGES_CACHE_TTL = 30  # 秒

def load_config():
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {}

config = load_config()

# 设置 API Key（优先级：config > 环境变量）
import dashscope
dashscope.api_key = (
    config.get("dashscope_api_key")
    or config.get("dashscope", {}).get("api_key")
    or os.environ.get("DASHSCOPE_API_KEY", "")
)

# ============== 注册路由模块 ==============
# 认证路由
from auth import init_auth_routes, jwt_required
init_auth_routes(app)

# 设备管理路由
from device_manager import init_device_routes
init_device_routes(app)

# 命令推送路由
from command_pusher import init_command_routes
init_command_routes(app)

# OTA 更新路由
from ota_update import init_ota_routes
init_ota_routes(app, lambda: DATA_DIR)

# ============== 现有检索 API（保持兼容） ==============
from build_embedding import (
    suggest_job_names, search_by_job_name, search_by_text_description,
    search_hybrid, get_stats, get_all_job_names, get_image_path,
    get_filter_options
)

@app.route('/api/suggest', methods=['GET'])
def api_suggest():
    keyword = request.args.get('q', request.args.get('keyword', ''))
    top_k = int(request.args.get('top_k', request.args.get('limit', 10)))
    return jsonify(suggest_job_names(keyword, top_k))

@app.route('/api/search', methods=['GET'])
def api_search():
    keyword = request.args.get('job', request.args.get('keyword', ''))
    top_k = int(request.args.get('top_k', 10))
    category = request.args.get('category', '').strip()
    process = request.args.get('process', '').strip()
    return jsonify(search_by_job_name(keyword, top_k,
                                      category=category, process=process))

@app.route('/api/search-text', methods=['GET'])
@app.route('/api/semantic', methods=['GET'])
def api_semantic():
    q = request.args.get('q', request.args.get('keyword', ''))
    top_k = int(request.args.get('top_k', 10))
    category = request.args.get('category', '').strip()
    process = request.args.get('process', '').strip()
    return jsonify(search_by_text_description(q, top_k,
                                              category=category, process=process))

@app.route('/api/search-hybrid', methods=['GET'])
def api_hybrid():
    q = request.args.get('q', '')
    top_k = int(request.args.get('top_k', 10))
    category = request.args.get('category', '').strip()
    process = request.args.get('process', '').strip()
    machine = request.args.get('machine', '').strip()
    return jsonify(search_hybrid(q, top_k,
                                category=category, process=process, machine=machine))

@app.route('/api/search/filter-options', methods=['GET'])
def api_filter_options():
    """返回筛选项（支持三级级联）

    Query params:
        category: 分类（触发机型级联）
        machine:  机型（触发工序级联）
    """
    category = request.args.get('category', '').strip()
    machine  = request.args.get('machine', '').strip()
    return jsonify(get_filter_options(category=category, machine=machine))

@app.route('/api/search/filter', methods=['GET'])
def api_search_filter():
    """带机型+工序筛选的混合搜索

    Query params:
        q: 搜索关键词
        machine: 机型（如 "BNF", "Cashbox", "NV200S"）
        process: 工序（如 "包装", "装配"）
        category: 大类（如 "装配", "成品包装", "PA组件包装"）
        top_k: 返回数量
    """
    q = request.args.get('q', '')
    top_k = int(request.args.get('top_k', 20))
    machine = request.args.get('machine', '').strip()
    process = request.args.get('process', '').strip()
    category = request.args.get('category', '').strip()
    results = search_hybrid(q, top_k, category, process, machine)
    for r in results:
        img_path = r.get('image_path', '')
        if img_path:
            if os.path.isabs(img_path) and os.path.exists(img_path):
                r['image_url'] = f'/api/image/{os.path.basename(img_path)}'
            elif os.path.exists(os.path.join(IMAGES_DIR, os.path.basename(img_path))):
                r['image_url'] = f'/api/image/{os.path.basename(img_path)}'
        # 添加 PDF 下载 URL（设备推送用）
        pdf_path = r.get('pdf_path', '')
        if pdf_path:
            pdf_basename = os.path.basename(pdf_path)
            r['pdf_url'] = f'/api/pdf/{pdf_basename}'
    return jsonify(results)

@app.route('/api/stats', methods=['GET'])
def api_stats():
    return jsonify(get_stats())

# ============== 图片服务 ==============
@app.route('/api/images', methods=['GET'])
def api_images():
    """列出所有图片（30s TTL 缓存，减少频繁目录扫描开销）"""
    now = time.time()
    if now - _images_cache['ts'] > _IMAGES_CACHE_TTL:
        if not os.path.exists(IMAGES_DIR):
            return jsonify([])
        _images_cache['files'] = [
            f for f in os.listdir(IMAGES_DIR)
            if f.endswith(('.jpg', '.jpeg', '.png'))
        ]
        _images_cache['ts'] = now
    return jsonify(_images_cache['files'])

@app.route('/api/image/<path:filename>', methods=['GET'])
def api_image(filename):
    """获取图片"""
    safe_filename = os.path.basename(filename)
    return send_from_directory(IMAGES_DIR, safe_filename)

# ============== PDF 下载服务（供设备推送使用）==============
@app.route('/api/pdf/<path:filename>', methods=['GET'])
def api_pdf(filename):
    """下载 PDF 文件（供设备推送整个 SOP 文件）"""
    safe_filename = os.path.basename(filename)
    # 优先从 IMAGES_DIR 查找（PDF 会被复制到此处）
    if os.path.exists(os.path.join(IMAGES_DIR, safe_filename)):
        return send_from_directory(IMAGES_DIR, safe_filename, as_attachment=True)
    # 其次从 asserts 目录查找
    asserts_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "asserts")
    if os.path.exists(os.path.join(asserts_dir, safe_filename)):
        return send_from_directory(asserts_dir, safe_filename, as_attachment=True)
    return jsonify({'error': 'PDF not found'}), 404

@app.route('/api/images/by-job', methods=['GET'])
def api_images_by_job():
    """根据作业名称获取所有相关图片"""
    job_name = request.args.get('job', '').strip()
    if not job_name:
        return jsonify([])

    results = search_by_job_name(job_name, top_k=50)
    images = []
    for r in results:
        img_path = r.get('image_path', '')
        if img_path and os.path.exists(img_path):
            images.append({
                'image_path': f'/api/image/{os.path.basename(img_path)}',
                'job_name': r.get('job_name', ''),
                'page_num': r.get('page_num', 0),
                'pdf_path': r.get('pdf_path', ''),
                'pdf_url': f'/api/pdf/{os.path.basename(r.get("pdf_path", ""))}' if r.get('pdf_path') else '',
            })
    return jsonify(images)

# ============== 搜索结果完整信息 ==============
@app.route('/api/search/full', methods=['GET'])
def api_search_full():
    """完整搜索结果（含相似度）"""
    q = request.args.get('q', '')
    top_k = int(request.args.get('top_k', 10))

    # 混合搜索
    results = search_hybrid(q, top_k)

    # 补充图片 URL 和 PDF 下载 URL
    for r in results:
        img_path = r.get('image_path', '')
        if img_path:
            if os.path.isabs(img_path) and os.path.exists(img_path):
                r['image_url'] = f'/api/image/{os.path.basename(img_path)}'
            elif os.path.exists(os.path.join(IMAGES_DIR, os.path.basename(img_path))):
                r['image_url'] = f'/api/image/{os.path.basename(img_path)}'
        pdf_path = r.get('pdf_path', '')
        if pdf_path:
            r['pdf_url'] = f'/api/pdf/{os.path.basename(pdf_path)}'

    return jsonify(results)

# ============== 静态资源 ==============
# 确定 React build 目录（开发模式和 PyInstaller 模式通用）
if getattr(sys, 'frozen', False):
    _build_dir = os.path.join(os.path.dirname(sys.executable), "frontend", "build")
else:
    _build_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "build")
_BUILD_DIR = os.path.normpath(_build_dir)

@app.route('/favicon.ico', methods=['GET'])
@app.route('/favicon.png', methods=['GET'])
@app.route('/robots.txt', methods=['GET'])
@app.route('/sitemap.xml', methods=['GET'])
def static_assets():
    """静态资源 - 返回空响应避免 405"""
    return '', 204

@app.route('/static/<path:filename>', methods=['GET'])
def serve_static(filename):
    """Serve React 静态文件（JS/CSS）"""
    from flask import send_file
    file_path = os.path.join(_BUILD_DIR, "static", filename)
    return send_file(file_path)

# ============== 根路径 ==============
@app.route('/', methods=['GET'])
def root():
    """根路径 - 返回 React index.html（支持 SPA）"""
    from flask import send_file
    return send_file(os.path.join(_BUILD_DIR, "index.html"))

# ============== CORS 预检（werkzeug 默认返回 501）==============
@app.route('/<path:path>', methods=['OPTIONS'])
@app.route('/', methods=['OPTIONS'])
def options_handler(path=None):
    return '', 204

# ============== 健康检查端点 ==============
@app.route('/health', methods=['GET'])
@app.route('/api/health', methods=['GET'])
def health_check():
    """健康检查端点 - 用于检测服务是否运行"""
    return jsonify({
        'status': 'ok',
        'service': 'sop-server',
        'port': port,
        'timestamp': time.time()
    })

# ============== PDF 同步守护线程 ==============
def start_pdf_sync_daemon():
    """PDF 同步守护线程 - 每天凌晨2点执行"""
    try:
        from pdf_sync_monitor import SOPPDFSync
        from datetime import datetime, time as dt_time, timedelta

        sync = SOPPDFSync()

        def get_seconds_until_2am():
            now = datetime.now()
            target = datetime.combine(now.date(), dt_time(2, 0))
            if now.hour >= 2:
                target = datetime.combine(now.date() + timedelta(days=1), dt_time(2, 0))
            return (target - now).total_seconds()

        print("[SyncDaemon] PDF同步守护线程已启动，将在每天凌晨2点执行")

        while True:
            wait_seconds = get_seconds_until_2am()
            hours = int(wait_seconds // 3600)
            print(f"[SyncDaemon] 下次同步: 凌晨2点（{hours}小时后）")
            time.sleep(wait_seconds)

            print("[SyncDaemon] 开始执行PDF同步...")
            try:
                sync.run(dry_run=False)
                print("[SyncDaemon] 同步完成")
            except Exception as e:
                print(f"[SyncDaemon] 同步出错: {e}")

    except Exception as e:
        print(f"[SyncDaemon] 守护线程启动失败: {e}")


# ============== 设备状态清理守护线程 ==============
def start_device_cleanup_daemon():
    """定期清理超时离线的设备（每60秒检查一次），每10分钟额外清理历史命令"""
    from models import cleanup_stale_devices, cleanup_old_commands

    print("[DeviceCleanup] 设备状态清理线程已启动（每60秒检查一次）")
    cycle = 0
    while True:
        time.sleep(60)
        cycle += 1
        try:
            cleanup_stale_devices(timeout_minutes=2)
        except Exception as e:
            print(f"[DeviceCleanup] 清理出错: {e}")
        if cycle % 10 == 0:   # 每 10 分钟清理一次 7 天前的历史命令
            try:
                cleanup_old_commands(days=7)
            except Exception as e:
                print(f"[DeviceCleanup] 命令清理出错: {e}")


# ============== 启动 ==============
if __name__ == '__main__':
    # 禁用 Werkzeug 的彩色日志输出（避免 Windows 终端显示乱码）
    import logging
    from werkzeug.serving import WSGIRequestHandler

    # 设置无颜色的日志格式
    WSGIRequestHandler._log = lambda self, type, message, *args: \
        logging.info(f"{self.address_string()} - - [{self.log_date_time_string()}] {message % args}")

    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765

    # 启动 PDF 同步守护线程
    sync_thread = threading.Thread(target=start_pdf_sync_daemon, daemon=True)
    sync_thread.start()
    print('[SyncDaemon] PDF同步守护线程已启动')

    # 启动设备状态清理线程
    cleanup_thread = threading.Thread(target=start_device_cleanup_daemon, daemon=True)
    cleanup_thread.start()
    print('[DeviceCleanup] 设备状态清理线程已启动')

    # 启动 ASR WebSocket 服务（语音识别）
    try:
        from voice_asr import start_asr_server
        asr_port = port + 1  # ASR WebSocket 使用 HTTP 端口 + 1
        start_asr_server(dashscope.api_key, port=asr_port)
        print(f'[ASR] 语音识别 WebSocket 服务已启动: ws://localhost:{asr_port}')
    except Exception as e:
        print(f'[ASR] 语音识别服务启动失败: {e}')

    # 启动 HTTP 服务
    print(f"SOP Server 启动: http://localhost:{port}")
    print(f"图片目录: {IMAGES_DIR}")
    print(f"数据库: {os.path.join(DATA_DIR, 'sop.db')}")
    print(f"向量库: {CHROMA_PERSIST_DIR}")
    print()
    print("默认管理员账号: admin / admin123（首次登录后请修改密码）")
    print()

    app.run(host='0.0.0.0', port=port, debug=False, threaded=True)

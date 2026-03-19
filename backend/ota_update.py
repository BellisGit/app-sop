#!/usr/bin/env python3
"""
OTA 远程更新模块
- 提供版本检查接口 /api/update/check
- 提供 APK 下载接口 /api/update/download/<filename>
- 版本信息存储在 apk_updates/version.json
"""
import os
import json
from flask import Blueprint, jsonify, send_from_directory, abort

def get_apk_updates_dir(data_dir):
    """获取 APK 更新目录"""
    d = os.path.join(data_dir, "apk_updates")
    os.makedirs(d, exist_ok=True)
    return d

def get_version_file(data_dir):
    """获取版本信息文件路径"""
    return os.path.join(get_apk_updates_dir(data_dir), "version.json")

def load_version_info(data_dir):
    """加载版本信息"""
    vf = get_version_file(data_dir)
    if os.path.exists(vf):
        try:
            with open(vf, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception:
            pass
    return {}

def save_version_info(data_dir, info):
    """保存版本信息"""
    vf = get_version_file(data_dir)
    with open(vf, 'w', encoding='utf-8') as f:
        json.dump(info, f, ensure_ascii=False, indent=2)

def get_current_apk_info(data_dir):
    """获取当前已存储的最新 APK 信息"""
    version_info = load_version_info(data_dir)
    latest = version_info.get("latest", {})
    if latest.get("filename") and latest.get("version"):
        apk_dir = get_apk_updates_dir(data_dir)
        apk_path = os.path.join(apk_dir, latest["filename"])
        if os.path.exists(apk_path):
            return latest
    return None

def init_ota_routes(app, data_dir_func):
    """
    注册 OTA 路由
    data_dir_func: 返回 DATA_DIR 的函数（兼容 PyInstaller frozen 模式）
    """
    ota_bp = Blueprint('ota', __name__)

    @ota_bp.route('/api/update/check', methods=['GET'])
    def check_update():
        """
        版本检查接口
        参数: app (默认 display)
        返回: { hasUpdate, latest: { version, filename, size, note } }
        """
        app_name = "display"
        data_dir = data_dir_func()
        apk_updates_dir = get_apk_updates_dir(data_dir)

        # 获取版本信息
        version_info = load_version_info(data_dir)
        latest = version_info.get("latest", {})

        if not latest.get("filename"):
            return jsonify({
                "hasUpdate": False,
                "message": "暂无更新",
                "latest": None
            })

        # 检查 APK 文件是否存在
        apk_path = os.path.join(apk_updates_dir, latest["filename"])
        if not os.path.exists(apk_path):
            return jsonify({
                "hasUpdate": False,
                "message": "APK 文件不存在",
                "latest": None
            })

        apk_size = os.path.getsize(apk_path)

        return jsonify({
            "hasUpdate": True,
            "version": latest.get("version", ""),
            "filename": latest["filename"],
            "size": apk_size,
            "note": latest.get("note", ""),
            "downloadUrl": f"/api/update/download/{latest['filename']}"
        })

    @ota_bp.route('/api/update/download/<filename>', methods=['GET'])
    def download_apk(filename):
        """
        APK 下载接口
        仅允许下载 apk_updates 目录下的 .apk 文件
        """
        data_dir = data_dir_func()
        apk_updates_dir = get_apk_updates_dir(data_dir)

        # 安全检查：只允许 .apk 文件
        safe_name = os.path.basename(filename)
        if not safe_name.endswith('.apk'):
            abort(403)

        apk_path = os.path.join(apk_updates_dir, safe_name)
        if not os.path.exists(apk_path):
            abort(404)

        return send_from_directory(
            apk_updates_dir,
            safe_name,
            as_attachment=True,
            download_name=safe_name
        )

    @ota_bp.route('/api/update/publish', methods=['POST'])
    def publish_update():
        """
        发布新版本（管理员接口）
        请求体: { version, filename, note }
        将指定文件标记为最新版本
        """
        from flask import request

        data_dir = data_dir_func()
        apk_updates_dir = get_apk_updates_dir(data_dir)

        body = request.get_json() or {}
        version = body.get("version", "").strip()
        filename = body.get("filename", "").strip()
        note = body.get("note", "")

        if not version or not filename:
            return jsonify({"error": "version 和 filename 不能为空"}), 400

        if not filename.endswith('.apk'):
            return jsonify({"error": "只支持 .apk 文件"}), 400

        apk_path = os.path.join(apk_updates_dir, filename)
        if not os.path.exists(apk_path):
            return jsonify({"error": f"文件不存在: {filename}"}), 404

        version_info = {
            "latest": {
                "version": version,
                "filename": filename,
                "size": os.path.getsize(apk_path),
                "note": note,
                "published_at": __import__('datetime').datetime.now().isoformat()
            }
        }
        save_version_info(data_dir, version_info)

        print(f"[OTA] 发布新版本: {version} ({filename})")
        return jsonify({"success": True, "version": version, "filename": filename})

    @ota_bp.route('/api/update/current', methods=['GET'])
    def current_version():
        """获取当前已发布的版本信息"""
        data_dir = data_dir_func()
        info = get_current_apk_info(data_dir)
        if info:
            return jsonify({"latest": info})
        return jsonify({"latest": None})

    app.register_blueprint(ota_bp)
    print(f"[OTA] 路由已注册，APK 目录: {get_apk_updates_dir(data_dir_func())}")

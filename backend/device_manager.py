#!/usr/bin/env python3
"""
SOP 系统设备管理模块
"""
import sys
import os
import json
from flask import request, jsonify

# ============== 路径处理 ==============
def get_data_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


# ============== 设备管理 API ==============
def init_device_routes(app):
    """注册设备管理路由"""
    from models import (
        register_device, list_devices, get_device_by_uuid,
        update_device, delete_device, update_device_heartbeat,
        get_pending_commands, acknowledge_all_pending, migrate_device_uuid,
        list_device_groups, delete_test_devices, cleanup_old_devices,
        update_device_location
    )

    def require_auth():
        """检查 JWT 认证"""
        from auth import decode_token, get_token_from_header
        token = get_token_from_header()
        if not token or not decode_token(token):
            return False
        return True

    @app.route('/api/devices/register', methods=['POST'])
    def device_register():
        """展示端注册（用 UUID，无需认证）

        支持 APK 升级场景：传入 old_uuid 会在注册时自动合并旧设备记录。
        """
        data = request.get_json() or {}
        device_uuid = data.get('uuid', '').strip()
        display_name = data.get('display_name', '')
        device_info = data.get('device_info', {})
        old_uuid = data.get('old_uuid', '').strip() or None

        if not device_uuid:
            return jsonify({'error': 'UUID 不能为空'}), 400

        device = register_device(device_uuid, display_name, device_info, old_uuid=old_uuid, ip_address=request.remote_addr)
        return jsonify({
            'id': device['id'],
            'uuid': device['uuid'],
            'display_name': device['display_name'],
            'sequence_num': device.get('sequence_num'),
            'assigned_jobs': device.get('assigned_job', ''),
            'status': device['status'],
        })

    @app.route('/api/devices/heartbeat', methods=['POST'])
    def device_heartbeat():
        """设备心跳（定时发送，维持在线状态）"""
        data = request.get_json() or {}
        device_uuid = data.get('uuid', '').strip()

        if not device_uuid:
            return jsonify({'error': 'UUID 不能为空'}), 400

        device = get_device_by_uuid(device_uuid)
        if not device:
            return jsonify({'error': '设备未注册'}), 404

        print(f"[DEBUG] heartbeat: uuid={device_uuid}, remote_addr={request.remote_addr}")
        update_device_heartbeat(device_uuid, ip_address=request.remote_addr)

        return jsonify({'status': 'ok'})

    @app.route('/api/devices', methods=['GET'])
    def device_list():
        """列出设备，默认只返回当前在线的（不含超时残留）

        Query 参数：
        - include_offline=1: 返回所有设备（含 offline）
        - group=二楼: 只返回指定分组的设备
        """
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        include_offline = request.args.get('include_offline', '').strip() in ('1', 'true', 'yes')
        group = request.args.get('group', '').strip() or None
        return jsonify(list_devices(include_offline=include_offline, group=group))

    @app.route('/api/devices/groups', methods=['GET'])
    def device_groups():
        """返回所有已配置的分组名称"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        return jsonify(list_device_groups())

    @app.route('/api/devices/<int:device_id>', methods=['GET'])
    def device_get(device_id):
        """获取单个设备"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        devices = list_devices()
        for d in devices:
            if d['id'] == device_id:
                return jsonify(d)
        return jsonify({'error': '设备不存在'}), 404

    @app.route('/api/devices/<int:device_id>', methods=['PUT'])
    def device_update(device_id):
        """更新设备信息（支持分组）"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        data = request.get_json() or {}
        display_name = data.get('display_name')
        sequence_num = data.get('sequence_num')
        assigned_job = data.get('assigned_job')
        device_group = data.get('device_group', '')
        latitude = data.get('latitude')
        longitude = data.get('longitude')
        ip_address = data.get('ip_address')

        if update_device(device_id, display_name, sequence_num, assigned_job, device_group,
                         latitude=latitude, longitude=longitude, ip_address=ip_address):
            devices = list_devices()
            for d in devices:
                if d['id'] == device_id:
                    return jsonify(d)
        return jsonify({'error': '设备不存在'}), 404

    @app.route('/api/devices/<int:device_id>', methods=['DELETE'])
    def device_delete(device_id):
        """删除设备"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        if delete_device(device_id):
            return jsonify({'message': '删除成功'})
        return jsonify({'error': '设备不存在'}), 404

    @app.route('/api/devices/<device_uuid>/pending-commands', methods=['GET'])
    def device_get_pending_commands(device_uuid):
        """获取待执行的命令（设备连接时调用）"""
        device = get_device_by_uuid(device_uuid)
        if not device:
            return jsonify({'error': '设备未注册'}), 404

        pending = get_pending_commands(device['id'])
        acknowledge_all_pending(device['id'])

        # 解析 JSON payload
        for cmd in pending:
            try:
                cmd['payload'] = json.loads(cmd['payload'])
            except Exception:
                pass
            # 标记为已发送
            from models import mark_command_sent
            mark_command_sent(cmd['id'])

        return jsonify(pending)

    @app.route('/api/devices/migrate-uuid', methods=['POST'])
    def device_migrate_uuid():
        """迁移设备UUID（旧随机UUID → 新原生ANDROID_ID），无需认证"""
        data = request.get_json() or {}
        old_uuid = data.get('old_uuid', '').strip()
        new_uuid = data.get('new_uuid', '').strip()

        if not old_uuid or not new_uuid:
            return jsonify({'error': 'old_uuid 和 new_uuid 不能为空'}), 400

        if old_uuid == new_uuid:
            return jsonify({'error': '两个UUID相同，无需迁移'}), 400

        result = migrate_device_uuid(old_uuid, new_uuid)
        return jsonify(result)

    @app.route('/api/devices/merge', methods=['POST'])
    def device_merge():
        """管理员手动合并两个设备（无需认证，直接操作数据库）"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        data = request.get_json() or {}
        source_uuid = data.get('source_uuid', '').strip()   # 被合并（废弃）的 UUID
        target_uuid = data.get('target_uuid', '').strip()   # 保留的 UUID

        if not source_uuid or not target_uuid:
            return jsonify({'error': 'source_uuid 和 target_uuid 不能为空'}), 400

        if source_uuid == target_uuid:
            return jsonify({'error': '两个UUID相同，无需合并'}), 400

        result = migrate_device_uuid(source_uuid, target_uuid)
        return jsonify(result)

    @app.route('/api/devices/cleanup-test', methods=['POST'])
    def device_cleanup_test():
        """清理测试UUID格式的设备（随机UUID，非原生设备ID），需要认证"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        deleted = delete_test_devices()
        return jsonify({'deleted': deleted, 'message': f'已删除 {deleted} 个测试设备'})

    @app.route('/api/devices/cleanup-old', methods=['POST'])
    def device_cleanup_old():
        """清理超过指定天数未上线的设备，需要认证"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        data = request.get_json() or {}
        days = data.get('days', 30)
        deleted = cleanup_old_devices(days)
        return jsonify({'deleted': deleted, 'message': f'已删除 {deleted} 个超过 {days} 天未上线的设备'})

    @app.route('/api/devices/location', methods=['POST'])
    def device_update_location():
        """设备上报 GPS 坐标（无需认证），触发自动归组"""
        data = request.get_json() or {}
        device_uuid = data.get('uuid', '').strip()
        latitude = data.get('latitude')
        longitude = data.get('longitude')

        if not device_uuid:
            return jsonify({'error': 'UUID 不能为空'}), 400
        if latitude is None or longitude is None:
            return jsonify({'error': 'latitude 和 longitude 不能为空'}), 400

        try:
            lat = float(latitude)
            lon = float(longitude)
            if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
                return jsonify({'error': '坐标值超出范围'}), 400
        except (TypeError, ValueError):
            return jsonify({'error': 'latitude 和 longitude 必须为数字'}), 400

        ok = update_device_location(device_uuid, lat, lon)
        if not ok:
            return jsonify({'error': '设备未注册'}), 404

        return jsonify({'status': 'ok'})

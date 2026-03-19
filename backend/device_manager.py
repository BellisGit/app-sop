#!/usr/bin/env python3
"""
SOP 系统设备管理模块
"""
import sys
import os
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
        get_pending_commands, acknowledge_all_pending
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
        """展示端注册（用 UUID，无需认证）"""
        data = request.get_json() or {}
        device_uuid = data.get('uuid', '').strip()
        display_name = data.get('display_name', '')
        device_info = data.get('device_info', {})

        if not device_uuid:
            return jsonify({'error': 'UUID 不能为空'}), 400

        device = register_device(device_uuid, display_name, device_info)
        return jsonify({
            'id': device['id'],
            'uuid': device['uuid'],
            'display_name': device['display_name'],
            'sequence_num': device.get('sequence_num'),
            'assigned_jobs': device.get('assigned_jobs', []),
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

        update_device_heartbeat(device_uuid)

        # 确认所有旧的 pending 命令
        acknowledge_all_pending(device['id'])

        return jsonify({'status': 'ok'})

    @app.route('/api/devices', methods=['GET'])
    def device_list():
        """列出所有设备"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        return jsonify(list_devices())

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
        """更新设备信息"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        data = request.get_json() or {}
        display_name = data.get('display_name')
        sequence_num = data.get('sequence_num')
        assigned_jobs = data.get('assigned_jobs')

        if update_device(device_id, display_name, sequence_num, assigned_jobs):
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

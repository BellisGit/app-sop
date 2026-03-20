#!/usr/bin/env python3
"""
SOP 系统命令推送模块（Server-Sent Events）
"""
import sys
import os
import json
import time
import queue
import threading
from collections import defaultdict
from flask import Response, request, jsonify

# ============== 路径处理 ==============
def get_data_dir():
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


# ============== SSE 连接管理器 ==============
class SSEConnectionManager:
    """SSE 连接管理器"""
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._initialized = False
        return cls._instance

    def __init__(self):
        if self._initialized:
            return
        self._initialized = True
        self._connections = {}      # uuid -> queue.Queue
        self._device_ids = {}       # uuid -> device_id
        self._lock = threading.Lock()
        self._pending_heartbeats = set()   # 待批量刷新的心跳 uuid 集合
        self._hb_lock = threading.Lock()   # 保护 _pending_heartbeats
        self._start_heartbeat_flusher()    # 启动心跳批量刷新守护线程
        print("[SSE] 连接管理器已初始化")

    def queue_heartbeat(self, device_uuid: str):
        """将心跳加入批量队列（非立即写库，由后台线程每 10s 批量刷新）"""
        with self._hb_lock:
            self._pending_heartbeats.add(device_uuid)

    def _start_heartbeat_flusher(self):
        """启动心跳批量刷新守护线程（每 10 秒批量写一次 DB，替代每台设备独立写入）"""
        def _flush():
            from models import batch_update_heartbeat
            while True:
                time.sleep(10)
                with self._hb_lock:
                    if not self._pending_heartbeats:
                        continue
                    uuids = list(self._pending_heartbeats)
                    self._pending_heartbeats.clear()
                try:
                    batch_update_heartbeat(uuids)
                except Exception as e:
                    print(f"[SSE] 心跳批量刷新失败: {e}")
        threading.Thread(target=_flush, daemon=True).start()

    def add_connection(self, device_uuid: str, device_id: int):
        """添加 SSE 连接"""
        with self._lock:
            q = queue.Queue()
            self._connections[device_uuid] = q
            self._device_ids[device_uuid] = device_id
            print(f"[SSE] 设备连接: {device_uuid} (在线: {len(self._connections)})")

    def remove_connection(self, device_uuid: str):
        """移除 SSE 连接"""
        with self._lock:
            if device_uuid in self._connections:
                del self._connections[device_uuid]
                del self._device_ids[device_uuid]
                print(f"[SSE] 设备断开: {device_uuid} (在线: {len(self._connections)})")

    def get_queue(self, device_uuid: str):
        """获取设备的命令队列"""
        with self._lock:
            return self._connections.get(device_uuid)

    def is_online(self, device_uuid: str) -> bool:
        with self._lock:
            return device_uuid in self._connections

    def get_online_uuids(self) -> list:
        with self._lock:
            return list(self._connections.keys())

    def send_command(self, device_uuid: str, command_type: str, payload: dict) -> bool:
        """向指定设备发送命令（放入队列）"""
        with self._lock:
            if device_uuid not in self._connections:
                return False
            q = self._connections[device_uuid]
        try:
            data = {
                'type': command_type,
                'payload': payload,
                'timestamp': int(time.time())
            }
            q.put_nowait(('command', data))
            return True
        except queue.Full:
            return False

    def send_heartbeat(self, device_uuid: str):
        """发送心跳"""
        with self._lock:
            if device_uuid not in self._connections:
                return
            q = self._connections[device_uuid]
        try:
            q.put_nowait(('heartbeat', {'ts': int(time.time())}))
        except queue.Full:
            pass

    def broadcast(self, command_type: str, payload: dict):
        """广播命令到所有在线设备"""
        with self._lock:
            uuids = list(self._connections.keys())
        for uuid in uuids:
            self.send_command(uuid, command_type, payload)


# 全局连接管理器
sse_manager = SSEConnectionManager()


def init_command_routes(app):
    """注册命令推送路由"""
    from models import (
        create_command, get_device_by_uuid, get_pending_commands,
        mark_command_sent, mark_command_acknowledged,
        acknowledge_all_pending, list_commands, get_command_stats, update_device_heartbeat,
        update_device_display, batch_update_device_display
    )
    import models

    def require_auth():
        """检查 JWT 认证"""
        from auth import decode_token, get_token_from_header
        token = get_token_from_header()
        if not token or not decode_token(token):
            return False
        return True

    def command_subscribe():
        """设备 SSE 订阅命令流"""
        device_uuid = request.args.get('uuid', '').strip()
        if not device_uuid:
            return Response("data: {\"error\":\"uuid required\"}\n\n", status=400)

        device = get_device_by_uuid(device_uuid)
        if not device:
            return Response("data: {\"error\":\"device not registered\"}\n\n", status=404)

        device_id = device['id']
        update_device_heartbeat(device_uuid)

        # 注册连接
        sse_manager.add_connection(device_uuid, device_id)

        def generate():
            # 发送连接成功消息
            yield f"event: connected\ndata: {json.dumps({'uuid': device_uuid})}\n\n"

            # 发送 pending 命令（先发送，发送后再标记）
            pending = get_pending_commands(device_id)
            for cmd in pending:
                try:
                    payload = json.loads(cmd['payload']) if isinstance(cmd['payload'], str) else cmd['payload']
                    data = {
                        'id': cmd['id'],
                        'type': cmd['command_type'],
                        'payload': payload,
                        'timestamp': int(time.time())
                    }
                    mark_command_sent(cmd['id'])
                    yield f"event: command\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"
                except Exception as e:
                    print(f"[SSE] 发送 pending 命令失败: {e}")

            # 保持连接，定期发送心跳
            heartbeat_interval = 25  # 秒
            last_heartbeat = time.time()

            while True:
                try:
                    q = sse_manager.get_queue(device_uuid)
                    if q is None:
                        break

                    now = time.time()

                    # 每 25 秒发送心跳
                    if now - last_heartbeat >= heartbeat_interval:
                        yield f"event: heartbeat\ndata: {json.dumps({'ts': int(now)})}\n\n"
                        last_heartbeat = now
                        sse_manager.queue_heartbeat(device_uuid)  # 批量队列，由后台线程每 10s 刷新

                    # 非阻塞检查队列（最多等1秒）
                    try:
                        msg_type, msg_data = q.get(timeout=1)
                        if msg_type == 'command':
                            yield f"event: command\ndata: {json.dumps(msg_data, ensure_ascii=False)}\n\n"
                        elif msg_type == 'heartbeat':
                            yield f"event: heartbeat\ndata: {json.dumps(msg_data)}\n\n"
                    except queue.Empty:
                        pass

                except GeneratorExit:
                    break

            # 连接关闭
            sse_manager.remove_connection(device_uuid)

        response = Response(
            generate(),
            mimetype='text/event-stream',
            headers={
                'Cache-Control': 'no-cache',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no',
            }
        )
        return response

    # 显式注册路由（避免装饰器在闭包中可能失效的问题）
    app.add_url_rule('/api/command/subscribe', 'command_subscribe', command_subscribe, methods=['GET'])

    def command_send():
        """发送命令到指定设备"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        data = request.get_json() or {}
        device_uuid = data.get('device_uuid', '').strip()
        device_id = data.get('device_id')
        command_type = data.get('type', 'show_image')
        payload = data.get('payload', {})

        if device_uuid:
            device = get_device_by_uuid(device_uuid)
        elif device_id:
            from models import list_devices
            devices = list_devices()
            device = next((d for d in devices if d['id'] == device_id), None)
        else:
            return jsonify({'error': '必须提供 device_uuid 或 device_id'}), 400

        if not device:
            return jsonify({'error': '设备不存在'}), 404

        cmd_id = create_command(device['id'], command_type, payload)

        # 更新设备当前显示状态
        if command_type == 'show_image':
            update_device_display(device['uuid'],
                current_job=payload.get('job_name', ''),
                current_image=payload.get('image_path', ''))
        elif command_type == 'show_job':
            update_device_display(device['uuid'],
                current_job=payload.get('job_name', ''),
                current_image='')
        elif command_type == 'clear':
            update_device_display(device['uuid'], current_job='', current_image='')

        if sse_manager.is_online(device['uuid']):
            sent = sse_manager.send_command(device['uuid'], command_type, payload)
            if sent:
                mark_command_sent(cmd_id)
                return jsonify({'status': 'sent', 'command_id': cmd_id})
            return jsonify({'status': 'queued', 'command_id': cmd_id, 'note': '在线但队列满'})
        else:
            return jsonify({'status': 'queued', 'command_id': cmd_id, 'note': '设备离线，命令已存入队列'})

    def command_send_all():
        """广播命令到所有在线设备"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        data = request.get_json() or {}
        command_type = data.get('type', 'show_image')
        payload = data.get('payload', {})

        online = sse_manager.get_online_uuids()
        sent_count = sum(
            1 for uuid in online
            if sse_manager.send_command(uuid, command_type, payload)
        )

        # 批量更新设备显示状态（单次事务替代 N 次独立事务）
        if online:
            if command_type == 'show_image':
                batch_update_device_display(online,
                    current_job=payload.get('job_name', ''),
                    current_image=payload.get('image_path', ''))
            elif command_type == 'show_job':
                batch_update_device_display(online,
                    current_job=payload.get('job_name', ''), current_image='')
            elif command_type == 'clear':
                batch_update_device_display(online, current_job='', current_image='')

        return jsonify({
            'status': 'broadcast',
            'online_count': len(online),
            'sent_count': sent_count,
        })

    def command_history():
        """命令历史"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401

        device_id = request.args.get('device_id', type=int)
        limit = request.args.get('limit', 100, type=int)
        history = list_commands(device_id, limit)

        for cmd in history:
            try:
                cmd['payload'] = json.loads(cmd['payload'])
            except Exception:
                pass

        return jsonify(history)

    def command_stats():
        """命令统计"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        return jsonify(get_command_stats())

    def device_report_status():
        """设备主动上报状态（无需认证，设备通过 SSE 心跳保持连接）"""
        data = request.get_json() or {}
        device_uuid = data.get('uuid', '').strip()
        is_fullscreen = data.get('is_fullscreen', True)  # 默认 True 保持兼容性
        current_image = data.get('current_image', '')
        current_job = data.get('current_job', '')

        if not device_uuid:
            return jsonify({'error': '必须提供 uuid'}), 400

        # 如果设备退出全屏，清除显示状态
        if not is_fullscreen:
            update_device_display(device_uuid, current_job='', current_image='')
            # 同时发送 exit_fullscreen 命令给设备（通知设备执行）
            if sse_manager.is_online(device_uuid):
                sse_manager.send_command(device_uuid, 'exit_fullscreen', {})
        else:
            # 设备在全屏，更新当前显示状态
            update_device_display(device_uuid, current_job=current_job, current_image=current_image)

        return jsonify({'status': 'ok'})

    def devices_online():
        """获取在线设备列表"""
        if not require_auth():
            return jsonify({'error': '需要登录'}), 401
        online = sse_manager.get_online_uuids()
        return jsonify({'online_uuids': online, 'count': len(online)})

    # 显式注册所有路由
    app.add_url_rule('/api/command/send', 'command_send', command_send, methods=['POST'])
    app.add_url_rule('/api/command/send-all', 'command_send_all', command_send_all, methods=['POST'])
    app.add_url_rule('/api/command/history', 'command_history', command_history, methods=['GET'])
    app.add_url_rule('/api/command/stats', 'command_stats', command_stats, methods=['GET'])
    app.add_url_rule('/api/devices/report', 'device_report_status', device_report_status, methods=['POST'])
    app.add_url_rule('/api/devices/online', 'devices_online', devices_online, methods=['GET'])

#!/usr/bin/env python3
"""
config.py - SOP处理流水线统一配置

所有路径、配置常量集中管理，消除散落在各脚本中的重复配置。
"""

import os
import sys
import json
import logging
from pathlib import Path
from datetime import datetime


def get_base_dir():
    """获取基础目录（兼容开发环境和打包环境）"""
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.abspath(__file__))


def get_data_dir():
    """获取用户可写的数据目录"""
    if getattr(sys, 'frozen', False):
        base = os.path.dirname(sys.executable)
    else:
        base = get_base_dir()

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


BASE_DIR = Path(get_base_dir())
DATA_DIR = Path(get_data_dir())


def load_config():
    """加载配置文件（config.json）"""
    config_paths = [
        DATA_DIR / "config.json",
        BASE_DIR / "config.json",
    ]

    for path in config_paths:
        if path.exists():
            try:
                with open(path, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception:
                pass
    return {}


_config = load_config()


# ============== 目录路径 ==============

class DirConfig:
    """目录路径配置"""

    # 公盘PDF源目录（只读取，不修改）
    SOURCE_DIR = Path(_config.get("pdf_sync", {}).get(
        "source_dir",
        r"\\cnszxapp01\Quality ISO\01-ProcedureSOPcontrolplan\02-SOP\04-SOP(PDF)"
    ))

    # 图片输出目录：优先网络共享，访问失败时 fallback 到本地 pdf_images
    _image_dir = _config.get("pdf_sync", {}).get("image_dir", "")
    if _image_dir:
        try:
            IMAGE_DIR = Path(_image_dir)
            # 验证可写：尝试列出父目录
            list(IMAGE_DIR.parent.iterdir())
        except Exception:
            # 网络路径不可访问，fallback 到本地目录
            _local_images = DATA_DIR / "pdf_images"
            _local_images.mkdir(parents=True, exist_ok=True)
            IMAGE_DIR = _local_images
    else:
        _local_images = DATA_DIR / "pdf_images"
        _local_images.mkdir(parents=True, exist_ok=True)
        IMAGE_DIR = _local_images

    # 本地数据目录
    LOCAL_DATA_DIR = DATA_DIR / "data"
    LOCAL_DATA_DIR.mkdir(parents=True, exist_ok=True)

    # 本地暂存PDF目录（处理前先从公盘复制到本地，避免边写边读）
    STAGING_DIR = LOCAL_DATA_DIR / "pdf_staging"
    STAGING_DIR.mkdir(parents=True, exist_ok=True)

    # 日志目录
    LOG_DIR = DATA_DIR / "logs"
    LOG_DIR.mkdir(parents=True, exist_ok=True)

    # ChromaDB目录
    CHROMA_DIR = LOCAL_DATA_DIR / "chroma_db"
    CHROMA_DIR.mkdir(parents=True, exist_ok=True)


# ============== 数据库路径 ==============

class DBConfig:
    """数据库文件路径配置"""

    # PDF扫描状态数据库
    SCAN_DB = DATA_DIR / "pdf_scan_state.db"

    # OCR结果缓存数据库
    OCR_DB = DATA_DIR / "ocr_cache.db"

    # 同步状态数据库（由monitor使用）
    SYNC_DB = DATA_DIR / "pdf_sync_state.db"

    # 流水线执行记录数据库
    PIPELINE_DB = DATA_DIR / "pipeline_state.db"


# ============== ChromaDB配置 ==============

class ChromaConfig:
    """ChromaDB配置"""

    COLLECTION_NAME = _config.get("pdf_sync", {}).get("collection_name", "sop_pages")


# ============== API配置 ==============

class APIConfig:
    """API配置"""

    # DashScope API Key
    DASHSCOPE_API_KEY = (
        _config.get("dashscope_api_key")
        or _config.get("dashscope", {}).get("api_key", "")
        or os.environ.get("DASHSCOPE_API_KEY", "")
    )

    # 图片URL基础路径
    IMAGE_BASE_URL = "/api/images"


# ============== 处理参数 ==============

class ProcessConfig:
    """处理参数配置"""

    # 图片转换参数
    MAX_IMAGE_SIZE_KB = 3000      # 最大图片大小KB
    DPI_START = 120              # 初始DPI
    DPI_MIN = 60                # 最小DPI
    JPG_QUALITY = 85            # JPEG质量

    # 并发配置
    DEFAULT_WORKERS = 4          # 默认并发数
    MAX_WORKERS = 8             # 最大并发数

    # OCR重试配置
    OCR_MAX_RETRIES = 3         # 最大重试次数
    OCR_RETRY_DELAY = 2          # 重试延迟秒数（指数退避）

    # 向量索引参数
    EMBEDDING_BATCH_SIZE = 20    # 批量写入大小
    EMBEDDING_MODEL = "text-embedding-v3"


# ============== 调度配置 ==============

class ScheduleConfig:
    """调度配置"""

    # 监控间隔（分钟）
    WATCH_INTERVAL_MINUTES = int(_config.get("pdf_sync", {}).get("watch_interval_minutes", 10))

    # 文件稳定性检查等待秒数
    FILE_STABLE_SECONDS = int(_config.get("pdf_sync", {}).get("file_stable_seconds", 2))

    # 心跳超时（分钟）
    HEARTBEAT_TIMEOUT_MINUTES = 5


# ============== 快捷访问 ==============

DIR = DirConfig()
DB = DBConfig()
CHROMA = ChromaConfig()
API = APIConfig()
PROCESS = ProcessConfig()
SCHEDULE = ScheduleConfig()


def get_log_file(prefix: str) -> Path:
    """获取日志文件路径"""
    filename = f"{prefix}_{datetime.now().strftime('%Y%m%d')}.log"
    return DIR.LOG_DIR / filename


def setup_logging(name: str, prefix: str = None) -> logging:
    """配置日志"""
    import logging as _logging

    if prefix is None:
        prefix = name

    _logging.basicConfig(
        level=_logging.INFO,
        format='%(asctime)s - %(levelname)s - [%(threadName)s] %(message)s',
        handlers=[
            _logging.FileHandler(get_log_file(prefix), encoding='utf-8'),
            _logging.StreamHandler(sys.stdout)
        ]
    )
    return _logging.getLogger(name)


# ============== 兼容性 ==============

# 为了兼容旧代码，提供全局常量
SOURCE_DIR = DIR.SOURCE_DIR
IMAGE_DIR = DIR.IMAGE_DIR
CHROMA_DIR = DIR.CHROMA_DIR
SCAN_STATE_DB = DB.SCAN_DB
OCR_CACHE_DB = DB.OCR_DB
COLLECTION_NAME = CHROMA.COLLECTION_NAME

# 导入typing（供其他模块使用）
from typing import *

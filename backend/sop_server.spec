# -*- mode: python ; coding: utf-8 -*-
"""
SOP Server - PyInstaller 打包配置
使用: pyinstaller sop_server.spec
"""

import sys
import os

block_cipher = None

SPEC_DIR = os.path.dirname(os.path.abspath(SPEC))

a = Analysis(
    ['server.py'],
    pathex=[SPEC_DIR],
    binaries=[],
    datas=[
        # 配置文件示例
        ('config.example.json', '.'),
        # PDF同步监控脚本
        ('pdf_sync_monitor.py', '.'),
    ],
    hiddenimports=[
        'chromadb',
        'dashscope',
        'fitz',
        'pypinyin',
        'rapidfuzz',
        'PIL',
        'numpy',
        'httpx',
        'httpcore',
        'anyio',
        'sniffio',
        'h11',
        'certifi',
        'idna',
        'charset_normalizer',
        'urllib3',
        'requests',
        'tenacity',
        'pydantic',
        'tqdm',
        'overrides',
        'posthog',
        'pyparsing',
        'mmh3',
        'opentelemetry',
        'opentelemetry.sdk',
        'opentelemetry.sdk.trace',
        'opentelemetry.sdk.trace.export',
        'opentelemetry.trace',
        'onnxruntime',
        'tokenizers',
        'sentence_transformers',
        'huggingface_hub',
        'safetensors',
        'regex',
        'sympy',
        'mpmath',
        'jwt',
        'bcrypt',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'tkinter',
        'matplotlib',
        'scipy',
        'pandas',
        'jupyter',
        'IPython',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='sop_server',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon='sop.ico',
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='sop_server',
)

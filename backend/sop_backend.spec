# -*- mode: python ; coding: utf-8 -*-
"""
SOP Backend (server.py) - PyInstaller 打包配置
"""

import sys
import os
from PyInstaller.utils.hooks import collect_all

block_cipher = None

SPEC_DIR = os.path.dirname(os.path.abspath(SPEC))

_chromadb_datas, chromadb_binaries, chromadb_hiddenimports = collect_all('chromadb')

a = Analysis(
    ['server.py'],
    pathex=[SPEC_DIR],
    binaries=chromadb_binaries,
    datas=[
        ('config.json', '.'),
        ('pdf_sync_monitor.py', '.'),
        ('auth.py', '.'),
        ('device_manager.py', '.'),
        ('command_pusher.py', '.'),
        ('ota_update.py', '.'),
        ('models.py', '.'),
    ] + _chromadb_datas,
    hiddenimports=chromadb_hiddenimports + [
        'scripts',
        'scripts.config',
        'scripts.state_manager',
        'scripts.pdf_processor',
        'scripts.run_pipeline',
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
        'sympy',
        'mpmath',
        'jwt',
        'bcrypt',
        'flask',
        'flask_cors',
        'werkzeug',
        'build_embedding',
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
    name='sop_server_v2',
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
    upx=False,
    upx_exclude=[],
    name='sop_server_v2',
)


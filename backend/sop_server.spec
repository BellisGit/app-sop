# -*- mode: python ; coding: utf-8 -*-
"""
SOP Server - PyInstaller 打包配置
使用: pyinstaller sop_server.spec
"""

import sys
import os
from PyInstaller.utils.hooks import collect_all, collect_data_files

block_cipher = None

SPEC_DIR = os.path.dirname(os.path.abspath(SPEC))

# 收集 chromadb 所有数据文件（包含 telemetry 等子包）
_chromadb_datas, chromadb_binaries, chromadb_hiddenimports = collect_all('chromadb')

# 收集 cryptography 的 Rust 绑定（.pyd 文件）
_crypto_datas, crypto_binaries, _ = collect_data_files('cryptography', include_py_files=False)
# 从 site-packages 收集 cryptography hazmat bindings 目录下的所有 .pyd 文件
import site, glob
_crypto_hazmat_bindings = []
_sp = site.getsitepackages()[0]
_rust_src = os.path.join(_sp, 'cryptography', 'hazmat', 'bindings')
for root, dirs, files in os.walk(_rust_src):
    for f in files:
        if f.endswith('.pyd'):
            _crypto_hazmat_bindings.append((os.path.join(root, f), 'cryptography\\hazmat\\bindings'))
_crypto_all_binaries = list(crypto_binaries) + _crypto_hazmat_bindings

a = Analysis(
    ['server.py'],
    pathex=[SPEC_DIR],
    binaries=chromadb_binaries + _crypto_all_binaries,
    datas=[
        # 配置文件
        ('config.example.json', '.'),
        ('config.json', '.'),
        # PDF同步监控脚本
        ('pdf_sync_monitor.py', '.'),
    ] + _chromadb_datas,
    hiddenimports=chromadb_hiddenimports + [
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

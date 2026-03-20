#!/usr/bin/env python3
"""
PDF SOP 检索系统 - ChromaDB + 双向向量检索
- 关键词搜索: 输入作业名称 → 返回匹配页面
- 向量搜索: 输入文本描述 → 返回语义相关页面
- 联想搜索: 支持拼音、纠错
"""

import os
import sys
import glob
import fitz
import base64
import json
import chromadb
from dashscope import MultiModalEmbedding, MultiModalConversation, TextEmbedding
import dashscope
from pypinyin import lazy_pinyin
import rapidfuzz
from concurrent.futures import ThreadPoolExecutor, as_completed
import threading

# 检测是否在 PyInstaller 打包环境中
def get_base_dir():
    """获取只读基础目录（exe 或脚本所在目录）"""
    if getattr(sys, 'frozen', False):
        return os.path.dirname(sys.executable)
    else:
        return os.path.dirname(os.path.abspath(__file__))

def get_data_dir():
    """获取用户可写的数据目录"""
    if getattr(sys, 'frozen', False):
        base = os.path.dirname(sys.executable)
    else:
        base = os.path.dirname(os.path.abspath(__file__))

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

BASE_DIR = get_base_dir()
DATA_DIR = get_data_dir()

# 配置路径（只读资源，放在 BASE_DIR）
COLLECTION_NAME = "sop_pages"
CONFIG_FILE = os.path.join(BASE_DIR, "config.json")

# 运行时数据目录（用户可写）
RUNTIME_CHROMA_DIR = os.path.join(DATA_DIR, "chroma_db")
RUNTIME_IMAGES_DIR = os.path.join(DATA_DIR, "pdf_images")
RUNTIME_CONFIG_FILE = os.path.join(DATA_DIR, "config.json")


def load_config():
    """加载配置文件"""
    config_paths = [RUNTIME_CONFIG_FILE, CONFIG_FILE]
    for path in config_paths:
        if os.path.exists(path):
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
    return {}


def ensure_runtime_dirs():
    """确保运行时目录存在"""
    os.makedirs(RUNTIME_CHROMA_DIR, exist_ok=True)
    os.makedirs(RUNTIME_IMAGES_DIR, exist_ok=True)


# 加载配置并设置API Key
config = load_config()
dashscope.api_key = config.get("dashscope_api_key", os.environ.get("DASHSCOPE_API_KEY", ""))


def init_chroma():
    """初始化ChromaDB"""
    ensure_runtime_dirs()
    persist_dir = RUNTIME_CHROMA_DIR

    client = chromadb.PersistentClient(path=persist_dir)
    collection = client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"description": "SOP页面双向索引"}
    )
    return client, collection


def get_image_path(img_filename: str) -> str:
    """获取图片路径"""
    runtime_path = os.path.join(RUNTIME_IMAGES_DIR, img_filename)
    if os.path.exists(runtime_path):
        return runtime_path
    return runtime_path


def pdf_page_to_image(pdf_path: str, page_num: int, max_size_kb: int = 3000) -> bytes:
    """将PDF页面转换为图片"""
    doc = fitz.open(pdf_path)
    page = doc[page_num]

    dpi = 100
    while dpi >= 50:
        mat = fitz.Matrix(dpi / 72, dpi / 72)
        pix = page.get_pixmap(matrix=mat)
        img_bytes = pix.tobytes("jpeg", jpg_quality=85)
        if len(img_bytes) <= max_size_kb * 1024:
            doc.close()
            return img_bytes
        dpi -= 10

    mat = fitz.Matrix(50 / 72, 50 / 72)
    pix = page.get_pixmap(matrix=mat)
    img_bytes = pix.tobytes("jpeg", jpg_quality=70)
    doc.close()
    return img_bytes


# 双模型配置 - 轮询使用以提高并发速度
VISION_MODELS = [
    'qwen3-omni-flash-2025-12-01',
    'qwen3-omni-flash-2025-09-15'
]
_model轮询计数器 = 0

def get_vision_model():
    """轮询获取模型，分散API负载"""
    global _model轮询计数器
    model = VISION_MODELS[_model轮询计数器 % len(VISION_MODELS)]
    _model轮询计数器 += 1
    return model


def get_page_info_by_vision(image_bytes: bytes) -> dict:
    """视觉识别页面信息（合并调用，一次获取作业名称和所有文本内容）

    Returns:
        dict: {"job_name": str, "part_numbers": list, "project": str, "keywords": list}
              job_name 为 "__NO_JOB__" 表示封面/目录等无需索引的页面
    """
    img_base64 = base64.b64encode(image_bytes).decode('utf-8')

    messages = [{
        "role": "user",
        "content": [
            {"image": f"data:image/jpeg;base64,{img_base64}"},
            {"text": """这是SOP页面，请识别以下信息：

1. 作业名称：在页眉表格中（如PA2720、PA03296等）
   - 封面/目录/修订历史页面返回 "__NO_JOB__"
   - 正常SOP页面返回实际作业名称

2. 零件编号：如 59-222137-01、59-081678-01 等格式的编号

3. 项目名称

4. 其他关键词

请用JSON格式返回：{"job_name": "作业名称或__NO_JOB__", "part_numbers": ["零件编号列表"], "project": "项目名称", "keywords": ["其他关键词"]}
只返回JSON，不要其他说明。"""}
        ]
    }]

    response = MultiModalConversation.call(model=get_vision_model(), messages=messages)

    if response.status_code == 200:
        content = response.output.choices[0].message.content
        if isinstance(content, list):
            for item in content:
                if isinstance(item, dict) and 'text' in item:
                    text = item['text'].strip()
                    break
            else:
                text = ""
        else:
            text = content.strip() if content else ""

        # 解析JSON
        try:
            # 尝试提取JSON部分
            if '{' in text and '}' in text:
                json_start = text.index('{')
                json_end = text.rindex('}') + 1
                text = text[json_start:json_end]
            data = json.loads(text)
            # 确保所有字段存在
            return {
                "job_name": data.get("job_name", "__NO_JOB__"),
                "part_numbers": data.get("part_numbers", []),
                "project": data.get("project", ""),
                "keywords": data.get("keywords", [])
            }
        except:
            pass

    return {"job_name": "__NO_JOB__", "part_numbers": [], "project": "", "keywords": []}


def get_text_embedding(text: str) -> list:
    """获取文本embedding（用于语义搜索）"""
    resp = TextEmbedding.call(
        model='text-embedding-v3',
        input=[text]
    )

    if resp.status_code == 200:
        return resp.output['embeddings'][0]['embedding']
    else:
        raise Exception(f"Text embedding失败: {resp.code}")


def process_page(pdf_path: str, page_num: int, safe_name: str) -> dict:
    """处理单个页面（用于并发调用）

    Returns:
        dict: 处理结果，包含 id, embedding, metadata, document 或 error
    """
    try:
        # 转换为图片
        img_bytes = pdf_page_to_image(pdf_path, page_num)

        # 一次性识别页面所有信息（作业名称、零件编号、项目名称等）
        page_info = get_page_info_by_vision(img_bytes)

        # 过滤无作业名称的页面（封面/目录等）
        job_name = page_info.get("job_name", "__NO_JOB__")
        if job_name == "__NO_JOB__":
            return {"page_num": page_num, "skipped": True, "reason": "无作业名称"}

        # 保存图片到运行时目录
        img_filename = f"{safe_name}_p{page_num+1}.jpg"
        img_path = os.path.join(RUNTIME_IMAGES_DIR, img_filename)

        with open(img_path, 'wb') as f:
            f.write(img_bytes)

        # 构建用于 embedding 的文本
        text_parts = [f"作业名称: {job_name}"]

        # 添加零件编号
        part_numbers = page_info.get('part_numbers', [])
        if part_numbers:
            text_parts.append(f"零件编号: {', '.join(part_numbers)}")

        # 添加项目名称
        project = page_info.get('project', '')
        if project:
            text_parts.append(f"项目: {project}")

        # 添加其他关键词
        keywords = page_info.get('keywords', [])
        if keywords:
            text_parts.append(f"关键词: {', '.join(keywords)}")

        text_for_embedding = ' '.join(text_parts)

        try:
            embedding = get_text_embedding(text_for_embedding)
        except Exception as e:
            return {"page_num": page_num, "skipped": True, "reason": f"embedding失败: {e}"}

        doc_id = f"{safe_name}_page{page_num+1}"

        return {
            "page_num": page_num,
            "skipped": False,
            "id": doc_id,
            "embedding": embedding,
            "metadata": {
                "job_name": job_name,
                "pdf_path": pdf_path,
                "page_num": page_num + 1,
                "image_path": img_path,
                "part_numbers": json.dumps(part_numbers, ensure_ascii=False) if part_numbers else "[]",
                "project": project,
                "keywords": json.dumps(keywords, ensure_ascii=False) if keywords else "[]"
            },
            "document": text_for_embedding,
            "job_name": job_name,
            "part_count": len(part_numbers)
        }
    except Exception as e:
        return {"page_num": page_num, "skipped": True, "reason": f"处理错误: {e}"}


def build_index(pdf_files: list = None, max_workers: int = 15):
    """构建索引 - 存储作业名称、文本向量、图片路径（并发版本）

    Args:
        pdf_files: PDF文件列表
        max_workers: 最大并发数（建议10-20，避免API限流）
    """
    ensure_runtime_dirs()
    os.makedirs(RUNTIME_IMAGES_DIR, exist_ok=True)

    if pdf_files is None:
        pdf_files = glob.glob("**/*.pdf", recursive=True)

    _, collection = init_chroma()

    total_files = len(pdf_files)
    indexed_count = 0
    skipped_count = 0

    print(f"找到 {total_files} 个PDF文件")
    print(f"并发数: {max_workers}\n")

    # 线程安全的打印锁
    print_lock = threading.Lock()

    for i, pdf_path in enumerate(pdf_files):
        print(f"[{i+1}/{total_files}] {os.path.basename(pdf_path)}")

        try:
            doc = fitz.open(pdf_path)
            page_count = len(doc)
            doc.close()

            # 生成安全的文件名
            safe_name = "".join(c for c in os.path.basename(pdf_path) if c.isalnum() or c in ' -_')

            # 准备任务列表
            tasks = [(pdf_path, page_num, safe_name) for page_num in range(page_count)]

            batch_ids = []
            batch_embeddings = []
            batch_metadatas = []
            batch_documents = []

            # 使用线程池并发处理
            with ThreadPoolExecutor(max_workers=max_workers) as executor:
                # 提交所有任务
                future_to_page = {executor.submit(process_page, *task): task[1] for task in tasks}

                # 收集结果
                for future in as_completed(future_to_page):
                    page_num = future_to_page[future]
                    try:
                        result = future.result()

                        if result.get("skipped"):
                            with print_lock:
                                print(f"  页{result['page_num']+1}: [跳过] {result.get('reason', '未知原因')}")
                            skipped_count += 1
                        else:
                            batch_ids.append(result["id"])
                            batch_embeddings.append(result["embedding"])
                            batch_metadatas.append(result["metadata"])
                            batch_documents.append(result["document"])

                            with print_lock:
                                print(f"  页{result['page_num']+1}: {result['job_name']} | 零件: {result['part_count']}个")
                            indexed_count += 1

                            # 批量插入
                            if len(batch_ids) >= 20:
                                collection.upsert(
                                    ids=batch_ids,
                                    embeddings=batch_embeddings,
                                    metadatas=batch_metadatas,
                                    documents=batch_documents
                                )
                                batch_ids = []
                                batch_embeddings = []
                                batch_metadatas = []
                                batch_documents = []

                    except Exception as e:
                        with print_lock:
                            print(f"  页{page_num+1}: [错误] {e}")
                        skipped_count += 1

            # 插入剩余数据
            if batch_ids:
                collection.upsert(
                    ids=batch_ids,
                    embeddings=batch_embeddings,
                    metadatas=batch_metadatas,
                    documents=batch_documents
                )

        except Exception as e:
            print(f"  错误: {e}")
            continue

    print(f"\n索引构建完成! 已索引: {indexed_count} 页, 跳过: {skipped_count} 页")


# get_all_job_names 缓存（TTL = 60s，避免每次 suggest 请求都全量加载 ChromaDB）
_job_names_cache: dict = {'names': [], 'ts': 0.0}
_JOB_NAMES_CACHE_TTL = 60  # 秒


def get_all_job_names() -> list:
    """获取所有作业名称（60s TTL 缓存，减少 ChromaDB 全量 collection.get() 频次）"""
    import time as _time
    now = _time.time()
    if now - _job_names_cache['ts'] < _JOB_NAMES_CACHE_TTL and _job_names_cache['names']:
        return _job_names_cache['names']

    _, collection = init_chroma()
    all_results = collection.get()

    job_names = set()
    for meta in all_results.get('metadatas', []):
        if meta and 'job_name' in meta:
            job_names.add(meta['job_name'])

    names = sorted(list(job_names))
    _job_names_cache['names'] = names
    _job_names_cache['ts'] = now
    return names


def suggest_job_names(keyword: str, top_k: int = 10) -> list:
    """联想搜索 - 支持汉字、拼音、纠错"""
    all_names = get_all_job_names()

    if not keyword:
        return all_names[:top_k]

    keyword_upper = keyword.upper()
    keyword_pinyin = ''.join(lazy_pinyin(keyword)).lower()

    # 先检查是否存在精确匹配
    for name in all_names:
        if name.upper() == keyword_upper:
            return [name]  # 精确匹配直接返回单个结果

    matched = []

    for name in all_names:
        name_upper = name.upper()
        name_pinyin = ''.join(lazy_pinyin(name)).lower()

        # 1. 前缀匹配（最高优先级）
        if name_upper.startswith(keyword_upper):
            matched.append((name, 10))
        # 2. 包含匹配
        elif keyword_upper in name_upper:
            matched.append((name, 8))
        # 3. 拼音前缀匹配
        elif keyword_pinyin and name_pinyin.startswith(keyword_pinyin):
            matched.append((name, 7))
        # 4. 拼音包含匹配
        elif keyword_pinyin and keyword_pinyin in name_pinyin:
            matched.append((name, 6))
        # 5. 字符模糊匹配
        elif all(c in name_upper for c in keyword_upper if c.isalnum()):
            matched.append((name, 4))
        # 6. 纠错匹配
        else:
            ratio = rapidfuzz.fuzz.ratio(keyword_upper, name_upper)
            if ratio >= 70:
                matched.append((name, ratio / 25))

    matched.sort(key=lambda x: (-x[1], x[0]))
    return [m[0] for m in matched[:top_k]]


def search_by_job_name(keyword: str, top_k: int = 10, exact_match: bool = False) -> list:
    """关键词搜索

    Args:
        keyword: 搜索关键词
        top_k: 返回数量
        exact_match: 是否精确匹配（作业名称完全等于关键词）
    """
    _, collection = init_chroma()
    all_results = collection.get()

    matched = []
    keyword_upper = keyword.upper()
    seen_ids = set()

    for i, doc_id in enumerate(all_results['ids']):
        meta = all_results['metadatas'][i]
        job = meta.get('job_name', '')

        match_found = False
        match_type = None

        # 1. 搜索作业名称
        if exact_match:
            if job.upper() == keyword_upper:
                match_found = True
                match_type = "exact_job"
        else:
            if keyword_upper in job.upper():
                match_found = True
                match_type = "substring_job"

        # 2. 搜索零件编号（存储为JSON字符串）
        if not match_found:
            part_numbers_json = meta.get('part_numbers', '[]')
            try:
                part_numbers = json.loads(part_numbers_json) if part_numbers_json else []
                for pn in part_numbers:
                    if keyword_upper in pn.upper():
                        match_found = True
                        match_type = "part_number"
                        break
            except:
                pass

        # 3. 搜索项目名称
        if not match_found:
            project = meta.get('project', '')
            if project and keyword_upper in project.upper():
                match_found = True
                match_type = "project"

        # 4. 搜索关键词列表
        if not match_found:
            keywords_json = meta.get('keywords', '[]')
            try:
                keywords = json.loads(keywords_json) if keywords_json else []
                for kw in keywords:
                    if keyword_upper in kw.upper():
                        match_found = True
                        match_type = "keyword"
                        break
            except:
                pass

        if match_found and doc_id not in seen_ids:
            seen_ids.add(doc_id)
            img_path = meta.get('image_path', '')
            if img_path and not os.path.isabs(img_path):
                img_path = get_image_path(os.path.basename(img_path))
            matched.append({
                "id": doc_id,
                "job_name": job,
                "pdf_path": meta.get('pdf_path', ''),
                "page_num": meta.get('page_num', 0),
                "image_path": img_path,
                "match_type": match_type
            })

    matched.sort(key=lambda x: x['job_name'])
    return matched[:top_k]


def search_by_text_description(description: str, top_k: int = 10) -> list:
    """向量语义搜索"""
    _, collection = init_chroma()

    query_embedding = get_text_embedding(description)

    results = collection.query(
        query_embeddings=[query_embedding],
        n_results=top_k
    )

    matched = []
    if results and results.get('ids') and results['ids'][0]:
        for i, doc_id in enumerate(results['ids'][0]):
            meta = results['metadatas'][0][i]
            distance = results['distances'][0][i]
            similarity = 1 - distance

            img_path = meta.get('image_path', '')
            # 转换为正确路径
            if img_path and not os.path.isabs(img_path):
                img_path = get_image_path(os.path.basename(img_path))

            matched.append({
                "id": doc_id,
                "job_name": meta.get('job_name', ''),
                "pdf_path": meta.get('pdf_path', ''),
                "page_num": meta.get('page_num', 0),
                "image_path": img_path,
                "similarity": round(similarity, 4),
                "match_type": "semantic"
            })

    return matched


def search_hybrid(keyword: str, top_k: int = 10) -> list:
    """混合搜索: 精确匹配 > 子串匹配 > 向量语义

    优先级：
    1. 精确匹配：作业名称完全等于关键词
    2. 子串匹配：关键词包含在作业名称中
    3. 向量语义：仅当关键词搜索无结果时才使用
    """
    # 1. 先尝试精确匹配
    exact_results = search_by_job_name(keyword, top_k, exact_match=True)
    if exact_results:
        return exact_results

    # 2. 精确匹配无结果，尝试子串匹配
    keyword_results = search_by_job_name(keyword, top_k, exact_match=False)

    # 3. 子串匹配有结果，直接返回（不混入语义搜索结果）
    if keyword_results:
        return keyword_results

    # 4. 关键词搜索完全无结果，才使用语义搜索
    semantic_results = search_by_text_description(keyword, top_k)

    return semantic_results[:top_k]


def get_stats():
    """获取统计"""
    _, collection = init_chroma()
    count = collection.count()
    job_names = get_all_job_names()
    return {
        "total_pages": count,
        "total_documents": count,
        "unique_job_names": len(job_names)
    }


if __name__ == "__main__":
    if len(sys.argv) > 1:
        cmd = sys.argv[1]
        if cmd == "build":
            # 从项目根目录的asserts目录查找PDF
            asserts_dir = os.path.join(os.path.dirname(BASE_DIR), "asserts")
            if not os.path.exists(asserts_dir):
                asserts_dir = os.path.join(DATA_DIR, "asserts")
            pdf_files = glob.glob(os.path.join(asserts_dir, "**/*.pdf"), recursive=True)
            build_index(pdf_files)
        elif cmd == "stats":
            stats = get_stats()
            print(f"已索引: {stats['total_pages']} 页, {stats['unique_job_names']} 个作业名称")
        elif cmd == "test":
            print("测试联想搜索:")
            print("PA ->", suggest_job_names("PA", 5))
    else:
        print("PDF SOP 检索系统")
        print("  python build_embedding.py build  - 构建索引")
        print("  python build_embedding.py stats - 统计")
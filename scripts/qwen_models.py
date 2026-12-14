# -*- coding: utf-8 -*-
"""千问AI平台 模型市场 → 模型能力 JSON（直连平台开放接口，无需鉴权）

用法:
    python qwen_models.py                  # 拉取并写出 qianwenai_models.json
    python qwen_models.py --out x.json     # 指定输出
    python qwen_models.py --raw            # 同时保存接口原始响应

数据源（浏览器实际请求，已从 trace 中核对）:
    POST https://platform-home.qianwenai.com/data/api.json?product=AliyunDeliveryService&action=ListModelSeries
    POST ...&action=GetModelSeriesFilter
    Content-Type: application/x-www-form-urlencoded
    body: params={"OrderType":"Featured","PageNo":1,"PageSize":200,"Language":"zh-CN"}
    注意 Language 必须放在 params JSON 内部，放 header 会返回 MissingLanguage。
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

API_BASE = "https://platform-home.qianwenai.com/data/api.json"
PRODUCT = "AliyunDeliveryService"
PAGE_SIZE = 200
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

# TaskTypeV2 → (输入模态, 输出模态, 能力)
TASK_MAP = {
    'text-and-code/general-text-and-code': (['text'], ['text'], 'text_generation'),
    'image/image-understanding/non-real-time-image-understanding': (['text', 'image'], ['text'], 'image_understanding'),
    'image/image-understanding/real-time-image-understanding': (['text', 'image'], ['text'], 'image_understanding'),
    'video/video-understanding/non-real-time-video-understanding': (['text', 'video'], ['text'], 'video_understanding'),
    'video/video-understanding/real-time-video-understanding': (['text', 'video'], ['text'], 'video_understanding'),
    'video/video-generation/text-to-video': (['text'], ['video'], 'video_generation'),
    'video/video-generation/image-to-video': (['text', 'image'], ['video'], 'video_generation'),
    'video/video-generation/video-to-video': (['text', 'video'], ['video'], 'video_generation'),
    'video/video-generation/reference-to-video': (['text', 'image'], ['video'], 'video_generation'),
    'video/video-editing/non-real-time-video-editing': (['text', 'video'], ['video'], 'video_editing'),
    'image/image-generation/text-to-image': (['text'], ['image'], 'image_generation'),
    'image/image-generation/image-to-image': (['text', 'image'], ['image'], 'image_editing'),
    'image/image-editing/non-real-time-image-editing': (['text', 'image'], ['image'], 'image_editing'),
    'multimodal/multimodal-processing/non-real-time-multimodal-processing': (['text', 'image', 'audio', 'video'], ['text'], 'omni'),
    'multimodal/multimodal-processing/real-time-multimodal-processing': (['text', 'image', 'audio', 'video'], ['text', 'audio'], 'omni'),
    'audio/audio-understanding/non-real-time-audio-understanding': (['text', 'audio'], ['text'], 'audio_understanding'),
    'audio/audio-understanding/real-time-audio-understanding': (['text', 'audio'], ['text'], 'audio_understanding'),
    'audio/speech-synthesis/non-real-time-speech-synthesis': (['text'], ['audio'], 'tts'),
    'audio/speech-synthesis/real-time-speech-synthesis/simplex-real-time-speech-synthesis': (['text'], ['audio'], 'tts'),
    'audio/speech-recognition/non-real-time-speech-recognition': (['audio'], ['text'], 'asr'),
    'audio/speech-recognition/real-time-speech-recognition/simplex-real-time-speech-recognition': (['audio'], ['text'], 'asr'),
    'audio/speech-interaction/real-time-speech-interaction/full-duplex': (['audio'], ['audio'], 'realtime_audio'),
    'audio/speech-interaction/real-time-speech-interaction/other-real-time-speech-interaction': (['audio'], ['audio'], 'realtime_audio'),
    'embedding/text-embedding': (['text'], ['embedding'], 'embedding'),
    'embedding/multimodal-embedding': (['text', 'image'], ['embedding'], 'embedding'),
    'reranking/text-reranking': (['text'], ['score'], 'rerank'),
    'reranking/multimodal-reranking': (['text', 'image'], ['score'], 'rerank'),
    '3d/3d-generation': (['text', 'image'], ['3d'], '3d_generation'),
}

# 平台能力码 → 语义名（码表来自 ModelSeries 的 Capabilities 字段取值全集）
CAP_NAME = {
    'TG': 'text_generation', 'Reasoning': 'reasoning',
    'VG': 'video_generation', 'VU': 'video_understanding',
    'IG': 'image_generation', 'TTS': 'text_to_speech',
    'ASR': 'speech_recognition', 'AU': 'audio_understanding',
    'TR': 'text_rerank', 'ME': 'multimodal_embedding',
    '3D-generation': '3d_generation',
    'Realtime-ASR': 'realtime_asr', 'Realtime-Text-to-Speech': 'realtime_tts',
    'Realtime-Chatting': 'realtime_chat', 'Realtime-Audio-Translate': 'realtime_translation',
    'Realtime-Omni': 'realtime_omni', 'Multimodal-Omni': 'multimodal_omni',
    'World-Model': 'world_model',
}

MODAL_ORDER = ['text', 'image', 'audio', 'video', '3d', 'embedding', 'score']

# TaskTypeV2 缺失时的回退：按平台能力码推导模态（8 个新上线/内部模型属此类）
CAP_MODALITY = {
    'TG': (['text'], ['text'], 'text_generation'),
    'Reasoning': ([], [], 'reasoning'),
    'VU': (['video'], [], 'video_understanding'),
    'VG': ([], ['video'], 'video_generation'),
    'IG': ([], ['image'], 'image_generation'),
    'TTS': ([], ['audio'], 'tts'),
    'ASR': (['audio'], ['text'], 'asr'),
    'AU': (['audio'], ['text'], 'audio_understanding'),
    'TR': ([], ['score'], 'rerank'),
    'ME': ([], ['embedding'], 'embedding'),
    '3D-generation': ([], ['3d'], '3d_generation'),
    'Multimodal-Omni': (['text', 'image', 'audio'], ['text'], 'omni'),
    'Realtime-Omni': (['audio'], ['text', 'audio'], 'realtime_omni'),
    'Realtime-Chatting': (['audio'], ['text', 'audio'], 'realtime_audio'),
    'Realtime-ASR': (['audio'], ['text'], 'asr'),
    'Realtime-Text-to-Speech': ([], ['audio'], 'tts'),
    'Realtime-Audio-Translate': (['audio'], ['audio'], 'translation'),
    'World-Model': (['text', 'image'], ['video'], 'world_model'),
}

PRICE_LABEL = {
    'input_token': '输入', 'output_token': '输出',
    'input_token_cache': '输入(命中缓存)', 'input_token_cache_read': '输入(缓存读取)',
    'input_token_cache_creation_5m': '输入(缓存写入5分钟)',
    'input_token_cache_creation_1h': '输入(缓存写入1小时)',
    'input_token_batch': '输入(批量)', 'output_token_batch': '输出(批量)',
    'input_token_batch_chat': '输入(批量对话)', 'output_token_batch_chat': '输出(批量对话)',
    'embedding_token': '向量化(tokens)', 'embedding_image_token': '向量化(图片tokens)',
    'asr_input_token': '语音识别输入', 'asr_output_token': '语音识别输出',
    'tts_text_number': '语音合成(字符)', 'cosy_tts_number': '语音合成(字符)',
    'tts_vc_model': '声音复刻', 'image_number': '图片(张)',
    'content_duration': '时长(秒)', 'provider_credits': '上游积分',
}


def canon(xs):
    seen = []
    for x in xs:
        if x and x not in seen:
            seen.append(x)
    return sorted(seen, key=lambda v: (MODAL_ORDER.index(v) if v in MODAL_ORDER else 99, v))


def post(action, params, retries=3):
    url = '%s?product=%s&action=%s' % (API_BASE, PRODUCT, action)
    body = urllib.parse.urlencode({
        'product': PRODUCT,
        'action': action,
        'sec_token': '',
        'params': json.dumps(params, ensure_ascii=False, separators=(',', ':')),
    }).encode()
    req = urllib.request.Request(url, data=body, method='POST', headers={
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': '*/*',
        'Origin': 'https://www.qianwenai.com',
        'Referer': 'https://www.qianwenai.com/models',
        'User-Agent': UA,
    })
    last = None
    for i in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                data = json.loads(r.read().decode('utf-8'))
            if not data.get('successResponse'):
                raise RuntimeError('接口返回失败 %s: %s' % (data.get('code'), data.get('message')))
            return data['data']
        except Exception as e:                       # 网络抖动重试，逻辑错误直接抛
            last = e
            if isinstance(e, RuntimeError):
                raise
            time.sleep(1.5 * (i + 1))
    raise last


def fetch_groups():
    groups, page = [], 1
    while True:
        d = post('ListModelSeries', {'OrderType': 'Featured', 'PageNo': page,
                                     'PageSize': PAGE_SIZE, 'Language': 'zh-CN'})
        batch = d.get('Data') or []
        groups.extend(batch)
        ext = d.get('Ext') or {}
        total = ext.get('totalCount') or 0
        if not batch or len(groups) >= total:
            break
        page += 1
    return groups


def offline_at(info):
    """OfflineInfo 子结构不统一，取任一子对象里的 OfflineTime"""
    if not isinstance(info, dict):
        return None
    for v in info.values():
        if isinstance(v, dict) and v.get('OfflineTime'):
            return v['OfflineTime']
    return None


def build_item(it, group):
    task_types = list(it.get('TaskTypeV2') or group.get('TaskTypeV2') or [])
    ins, outs, caps = [], [], []
    src = 'task_type'
    for t in task_types:
        m = TASK_MAP.get(t)
        if m:
            ins += m[0]
            outs += m[1]
            caps.append(m[2])
        else:
            caps.append('unknown:' + t)

    if not task_types:                      # 回退：TaskTypeV2 为空时按能力码推导
        src = 'capability_code'
        for code in (it.get('Capabilities') or group.get('Capabilities') or []):
            m = CAP_MODALITY.get(code)
            if m:
                ins += m[0]
                outs += m[1]
                caps.append(m[2])

    prices = []
    for p in (it.get('Prices') or []):
        ptype = p.get('Type') or ''
        try:
            amount = float(p.get('Price'))
        except (TypeError, ValueError):
            amount = None
        prices.append({'type': ptype,
                       'label': p.get('PriceName') or PRICE_LABEL.get(ptype, ptype),
                       'amount': amount,
                       'currency': 'CNY',
                       'unit': p.get('PriceUnit'),
                       'time_band': p.get('TimeBand')})

    info = it.get('ModelInfo') or {}
    ctx = it.get('ContextWindow') or info.get('ContextWindow') or None
    max_out = it.get('MaxOutputTokens') or info.get('MaxOutputTokens') or None
    max_in = it.get('MaxInputTokens') or info.get('MaxInputTokens') or None

    # 明细统一按 input price 优先排序，便于人读
    prices.sort(key=lambda x: ({'input_token': 0, 'output_token': 1}.get(x['type'], 2), x['label'] or ''))

    return {
        'id': it.get('Model') or it.get('DataId'),
        'name': it.get('Name'),
        'task_types': task_types,
        'modality': {'input': canon(ins), 'output': canon(outs)},
        'modality_source': src,
        'capabilities': canon(caps),
        'capability_codes': canon(it.get('Capabilities') or []),
        'context_window': ctx,
        'max_input_tokens': max_in,
        'max_output_tokens': max_out,
        'prices': prices,
        'tags': it.get('Tags') or [],
        'status': 'public' if not it.get('ActivationStatus') else 'apply',
        'offline': bool(it.get('OfflineInfo')),
        'offline_at': offline_at(it.get('OfflineInfo')),
        'open_source': bool(it.get('OpenSource')),
        'free_tier': bool(it.get('FreeTierOnly')),
        'need_apply': bool(it.get('NeedApply')),
        'release_at': it.get('LatestOnlineAt'),
        'doc_url': it.get('DocUrl'),
        'description': it.get('ShortDescription') or it.get('Description'),
    }


def main():
    argv = sys.argv[1:]
    out = 'qianwenai_models.json'
    if '--out' in argv:
        out = argv[argv.index('--out') + 1]
    save_raw = '--raw' in argv

    print('拉取 ListModelSeries ...')
    groups = fetch_groups()
    print('  系列数: %d' % len(groups))

    print('拉取 GetModelSeriesFilter ...')
    filt = post('GetModelSeriesFilter', {'Language': 'zh-CN'}).get('Data') or {}

    models, items = [], []
    unmapped = set()
    for g in groups:
        iset = [build_item(it, g) for it in (g.get('Items') or [])]
        items.extend(iset)
        for x in iset:
            for c in x['capabilities']:
                if c.startswith('unknown:'):
                    unmapped.add(c[8:])

        # 系列级模态 = 明细并集；系列级能力 = 明细能力去掉 unknown + 自身码表
        ins = [m for it in iset for m in it['modality']['input']]
        outs = [m for it in iset for m in it['modality']['output']]
        caps = [c for it in iset for c in it['capabilities'] if not c.startswith('unknown:')]
        codes = list(g.get('Capabilities') or [])

        models.append({
            'id': g.get('Model') or g.get('DataId'),
            'name': g.get('Name'),
            'name_source': 'page' if (g.get('Name') or '').lower().replace(' ', '')
                            != (g.get('Provider') or '').lower().replace(' ', '') else 'provider',
            'group': True,
            'status': 'public' if not g.get('ActivationStatus') else 'apply',
            'provider': g.get('Provider'),
            'inference_provider': g.get('InferenceProvider'),
            'providers': g.get('Providers') or [],
            'task_types': g.get('TaskTypeV2') or [],
            'modality': {'input': canon(ins), 'output': canon(outs)},
            'capabilities': canon(caps),
            'capability_codes': canon(codes),
            'context_window': {'min': g.get('MinContextWindow'), 'max': g.get('MaxContextWindow')},
            'categories': g.get('Categories') or [],
            'collection': g.get('CollectionTag'),
            'open_source': bool(g.get('OpenSource')),
            'free_tier': bool(g.get('FreeTierOnly')),
            'need_apply': bool(g.get('NeedApply')),
            'aliyun_recommend': bool(g.get('AliyunRecommend')),
            'features': g.get('Features') or [],
            'supports': g.get('Supports') or {},
            'release_at': g.get('LatestOnlineAt'),
            'doc_url': g.get('DocUrl'),
            'item_count': len(iset),
            'items': iset,
        })

    models.sort(key=lambda m: m['id'] or '')

    # 扁平可调用模型表：harness 选型与调用都以它为准（明细 Model 即调用 ID，395 条全唯一）
    catalog = []
    for m in models:
        for it in m['items']:
            prices = {p['type']: p for p in it['prices']}
            catalog.append({
                'id': it['id'],
                'name': it['name'],
                'series': m['id'],
                'provider': m['provider'],
                'capabilities': it['capabilities'],
                'input': it['modality']['input'],
                'output': it['modality']['output'],
                'context_window': it['context_window'],
                'max_output_tokens': it['max_output_tokens'],
                'price_input': (prices.get('input_token') or {}).get('amount'),
                'price_output': (prices.get('output_token') or {}).get('amount'),
                'price_unit': (prices.get('input_token') or prices.get('output_token') or {}).get('unit'),
                'offline_at': it['offline_at'],
                'status': it['status'],
            })

    by_cap, by_mod, by_provider = {}, {}, {}
    for m in models:
        for c in m['capabilities']:
            by_cap.setdefault(c, []).append(m['id'])
        sig = '+'.join(m['modality']['input']) + '→' + '+'.join(m['modality']['output'])
        by_mod.setdefault(sig, []).append(m['id'])
        by_provider.setdefault(m['provider'] or '?', []).append(m['id'])

    doc = {
        'schema': 'qianwenai-models/2',
        'source': {
            'platform': '千问AI平台 AI模型市场',
            'api': API_BASE,
            'actions': ['ListModelSeries', 'GetModelSeriesFilter'],
            'auth': 'none（公开接口，无需登录态与 cookie）',
            'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%S%z'),
            'note': 'series=模型系列，items=具体版本；modality 由 TaskTypeV2 推导，'
                    'capabilities 取自平台能力码（capability_codes 为原始码）',
        },
        'enums': {
            'task_types': sorted({t for m in models for t in m['task_types']}),
            'task_type_filter': filt.get('TaskTypeV2') or [],
            'capabilities': sorted({c for m in models for c in m['capabilities']}),
            'capability_codes': sorted({c for m in models for c in m['capability_codes']}),
            'providers': filt.get('Providers') or [],
            'inference_providers': filt.get('InferenceProviders') or [],
            'task_types_short': filt.get('TaskTypes') or [],
            'input_modality': (filt.get('Modality') or {}).get('InputModality') or [],
            'output_modality': (filt.get('Modality') or {}).get('OutputModality') or [],
            'price_types': sorted({p['type'] for m in models for it in m['items'] for p in it['prices']}),
            'feature_options': filt.get('FeatureOptions') or [],
        },
        'totals': {
            'series': len(models),
            'items': len(items),
            'callable_models': len(catalog),
            'with_items': sum(1 for m in models if m['items']),
            'with_context_window': sum(1 for m in models if m['context_window']['max']),
            'with_pricing': sum(1 for m in models if any(it['prices'] for it in m['items'])),
            'need_apply': sum(1 for m in models if m['status'] == 'apply'),
            'offline_items': sum(1 for it in items if it['offline']),
        },
        'index': {'by_capability': by_cap, 'by_modality': by_mod, 'by_provider': by_provider},
        'field_notes': {
            'catalog[].id': '可调用模型 ID（明细 Model 字段），395 条全唯一，harness 按它选型/调用',
            'models[].id': '系列 ID（如 group-qwen4-max），仅用于分组展示',
            'modality.input/output': '取值 text/image/audio/video/3d/embedding/score，已排序去重',
            'modality 来源': '由 task_types 中的 TaskTypeV2 路径推导',
            'capabilities': '语义名；capability_codes 为平台原始码（TG/VU/VG/TTS/ASR/IG/TR/ME/AU…）',
            'context_window': '系列给 min/max 区间；明细为各自 ContextWindow，非语言模型为 null',
            'prices[].unit': '平台原文（每百万tokens、每张、每秒…）',
            'prices[].label': '优先用平台 PriceName，缺失时按 type 翻译',
            'status': 'public=可直接调用；apply=需提交申请（ActivationStatus/Scope=APPLY）',
            'offline_at': '平台下线时间（OfflineInfo.OfflineTime），null 表示未公告下线',
            '名称': '系列名为厂商聚合名时 name_source=provider（如 Kimi/GLM/Tripo），明细名更精确',
            '平台未启用字段': 'FreeTierOnly 与 OpenSource 接口恒为 false，不可作为筛选依据，故未输出',
        },
        'models': models,
        'catalog': catalog,
    }
    if unmapped:
        doc['field_notes']['unmapped_task_types'] = sorted(unmapped)

    with open(out, 'w', encoding='utf-8') as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
    print('写出 %s | %.1f KB' % (out, os.path.getsize(out) / 1024))
    print('系列 %d / 可调用 %d / 明细 %d | 有上下文 %d | 有价格 %d | 需申请 %d | 已公告下线 %d'
          % (len(models), len(catalog), len(items), doc['totals']['with_context_window'],
             doc['totals']['with_pricing'], doc['totals']['need_apply'],
             doc['totals']['offline_items']))
    if unmapped:
        print('!! 未映射的 TaskTypeV2:', sorted(unmapped))

    if save_raw:
        with open('raw_groups.json', 'w', encoding='utf-8') as f:
            json.dump(groups, f, ensure_ascii=False, indent=1)
        with open('raw_filter.json', 'w', encoding='utf-8') as f:
            json.dump(filt, f, ensure_ascii=False, indent=1)
        print('原始响应已保存 raw_groups.json / raw_filter.json')


if __name__ == '__main__':
    main()

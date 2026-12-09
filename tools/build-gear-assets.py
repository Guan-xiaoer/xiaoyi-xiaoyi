# -*- coding: utf-8 -*-
"""
build-gear-assets.py —— 把「整身装备立绘」标准化成可直接贴在 PetArt 上的透明贴图

输入：gear-src/raw-XX.png（1536x1536，浅灰白底；文件实为 webp 容器，无 alpha）
输出：public/assets/gear/<gearId>.webp（1120x1140 透明画布，与 src/assets/pet/base.png 同一尺度）

流程：
1. rembg(isnet-anime) 去背 —— 3D 卡通人物专用模型，白大褂不会被误删
2. 头顶锚点归一化：取剪影最高处往下 12% 的横带，用它的水平中心当人物中轴
   缩放统一用 SCALE（1077/1395），保证换装备时小人不跳尺寸
3. 落到 1120x1140 画布：人物中轴固定在画布中缝（x=560）、头顶固定在 y=19
   画布比底图 640x1115 更宽更高，是为了别把横伸出去的器械、脚下的双屏底座裁掉
   前端对应写法：left:-37.5% / top:0 / width:175% / height:auto

用法：python tools/build-gear-assets.py
"""

import os
import numpy as np
from PIL import Image
from rembg import remove, new_session

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'gear-src')
CACHE = os.path.join(SRC, 'cut')
OUT = os.path.join(ROOT, 'public', 'assets', 'gear')
BASE = os.path.join(ROOT, 'src', 'assets', 'pet', 'base.png')

CANVAS_W, CANVAS_H = 1120, 1140
AXIS_X = CANVAS_W // 2          # 人物中轴
TOP_Y = 19                      # 与 base.png 头顶对齐（base alpha bbox 上沿）
SCALE = 1077.0 / 1395.0         # base 人物高 / 立绘人物高

# 上传顺序 → 装备 id（顺序即附件顺序）
ORDER = [
    'laryngoscope',        # 00 手持间接喉镜/口腔镜
    'sphygmomanometer',    # 01 电子血压计 + 袖带
    'pulse-oximeter',      # 02 指脉氧夹
    'stethoscope',         # 03 听诊器
    'headlight-loupe',     # 04 头灯 + 放大镜
    'surgical-scissors',   # 05 手术剪
    'needle-holder',       # 06 持针器 + 缝线
    'towel-clip',          # 07 巾钳
    'scalpel',             # 08 手术刀柄 + 刀片
    'retractor',           # 09 拉钩
    'suture-needle',       # 10 缝合针 + 线
    'hemostat',            # 11 止血钳
    'tissue-forceps',      # 12 组织钳
    'surgical-forceps',    # 13 医用镊 + 纱布
    'badge-intern',        # 14 实习胸牌
    'badge-attending',     # 15 主治医师胸牌
    'badge-director',      # 16 主任医师胸牌
    'notebook',            # 17 查房记录本 + 笔
    'tablet',              # 18 平板
    'dual-screen',         # 19 双屏工作站
    'hazmat-suit',         # 20 全套防护服（连体服 + N95 + 护目镜）
    'n95-goggles',         # 21 N95 口罩 + 护目镜
    'mask',                # 22 医用外科口罩
]

_SESSION = None


def session():
    global _SESSION
    if _SESSION is None:
        _SESSION = new_session('isnet-anime')
    return _SESSION


def cutout(path, cache):
    """rembg 去背，带磁盘缓存"""
    if os.path.exists(cache):
        return Image.open(cache).convert('RGBA')
    im = Image.open(path).convert('RGB')
    out = remove(im, session=session(), post_process_mask=False)
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    out.save(cache)
    return out.convert('RGBA')


def crown_anchor(alpha):
    """头顶锚点：剪影最高处往下 12% 的横带，用其水平中心当人物中轴。
    器械、屏幕都在胸口以下，不会污染这条带子。"""
    m = alpha > 25
    ys, xs = np.where(m)
    top = int(ys.min())
    h = int(ys.max()) - top
    band = m[top:top + max(1, int(h * 0.12)), :]
    bys, bxs = np.where(band)
    return dict(top=top, cx=float(bxs.mean()))


def normalize(sprite):
    a = np.asarray(sprite.getchannel('A'))
    anchor = crown_anchor(a)
    tx = AXIS_X - anchor['cx'] * SCALE
    ty = TOP_Y - anchor['top'] * SCALE

    scaled = sprite.resize(
        (max(1, round(sprite.width * SCALE)), max(1, round(sprite.height * SCALE))),
        Image.LANCZOS,
    )
    canvas = Image.new('RGBA', (CANVAS_W, CANVAS_H), (0, 0, 0, 0))
    canvas.alpha_composite(scaled, (int(round(tx)), int(round(ty))))
    return canvas, anchor


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    for i, gear_id in enumerate(ORDER):
        src = os.path.join(SRC, f'raw-{i:02d}.png')
        if not os.path.exists(src):
            print('缺文件', src)
            continue
        sprite = cutout(src, os.path.join(CACHE, f'cut-{i:02d}.png'))
        canvas, anchor = normalize(sprite)
        out = os.path.join(OUT, f'{gear_id}.webp')
        canvas.save(out, 'WEBP', quality=92, method=6)
        kb = os.path.getsize(out) // 1024
        total += kb
        print(f'{i:02d} {gear_id:18s} 头顶x={anchor["cx"]:6.1f} 顶部y={anchor["top"]:4d} -> {kb}KB')
    print(f'合计 {total}KB')


if __name__ == '__main__':
    main()
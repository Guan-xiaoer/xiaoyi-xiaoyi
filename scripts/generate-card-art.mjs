/* ============================================================
 * generate-card-art.mjs
 * 为 207 张知识卡逐个生成“医学图解”风格的 SVG 插画。
 *
 * 设计原则：
 *   1. 图形必须由该卡所属系统 + 该卡的病理状态决定，不做通用装饰。
 *   2. 每张卡固定一个 motif（器官/机制）和 style（病变状态）。
 *   3. 底部只放两条极短的知识标签，长解释仍由卡片背面承载。
 *   4. 全部矢量，无外部字体/图片依赖，适配 Vite/Capacitor。
 * ============================================================ */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CARDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/cards.json'), 'utf8'));
const OUT = path.join(ROOT, 'src/assets/cards');

fs.mkdirSync(OUT, { recursive: true });
for (const file of fs.readdirSync(OUT)) {
  if (file.endsWith('.svg')) fs.unlinkSync(path.join(OUT, file));
}

const C = {
  ink: '#15344f',
  softInk: '#5d7890',
  line: '#a9c2d8',
  paleLine: '#d8e5f1',
  paper: '#fbfdff',
  wash: '#f1f8fd',
  red: '#d95353',
  coral: '#ee8c76',
  salmon: '#f4b3a3',
  pink: '#fae1dc',
  rose: '#f6c9c6',
  teal: '#3f9f96',
  mint: '#d8eee9',
  blue: '#4d83bf',
  sky: '#dcebf8',
  purple: '#7e67ad',
  lavender: '#e7ddf3',
  gold: '#d9ac4d',
  cream: '#fbf1d4',
  brown: '#946b51',
  bone: '#f3eadc',
  white: '#ffffff',
};

const SUBJECT = {
  病理学: '病理学',
  病理生理学: '病理生理学',
};

const CHAPTER_SHORT = (chapter) => {
  const m = chapter.match(/第[一二三四五六七八九十百]+章|绪论/);
  return m ? m[0] : '';
};

const hexAlpha = (hex, alpha) => {
  const h = String(hex || '#4d83bf').replace('#', '');
  if (!/^([0-9a-f]{6})$/i.test(h)) return `rgba(77,131,191,${alpha})`;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
};

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function rng(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- 基础绘图单元 ---------- */

const cell = (cx, cy, rx, ry, fill, stroke = C.line, extra = '', rot = 0) => `
  <g transform="translate(${cx} ${cy}) rotate(${rot})">
    <ellipse rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="1.8"/>
    <ellipse cx="${rx * 0.16}" cy="${-ry * 0.1}" rx="${rx * 0.32}" ry="${ry * 0.3}" fill="${C.purple}" opacity=".62"/>
    ${extra}
  </g>`;

const dot = (x, y, r, fill, opacity = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;

const rbc = (x, y, r = 5, fill = C.red) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${x}" cy="${y}" r="${r * 0.48}" fill="${C.pink}"/>`;

const arrow = (x1, y1, x2, y2, color = C.red, width = 3, dashed = false) => `
  <g>
    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"
      ${dashed ? 'stroke-dasharray="7 6"' : ''} stroke-linecap="round"/>
    <path d="M${x2} ${y2} l-10 -5 l2 10 z" fill="${color}" transform="rotate(${Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI} ${x2} ${y2})"/>
  </g>`;

const noteDot = (x, y, color = C.red) => `
  <circle cx="${x}" cy="${y}" r="4.5" fill="${color}"/>
  <circle cx="${x}" cy="${y}" r="8" fill="none" stroke="${color}" stroke-width="1.2" opacity=".45"/>`;

const blob = (cx, cy, rx, ry, fill, stroke = 'none', opacity = 1, rot = 0) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" opacity="${opacity}" transform="rotate(${rot} ${cx} ${cy})"/>`;

const tumorCluster = (cx, cy, rx, ry, n, seed, colors = [C.coral, C.red, C.gold]) => {
  const rand = rng(seed);
  let out = '';
  for (let i = 0; i < n; i += 1) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand());
    const x = cx + Math.cos(a) * rx * d;
    const y = cy + Math.sin(a) * ry * d;
    const r = 5.5 + rand() * 4;
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${colors[i % colors.length]}" stroke="${C.white}" stroke-width="1.4"/>
      <circle cx="${x}" cy="${y}" r="${r * 0.38}" fill="${C.purple}" opacity=".55"/>`;
  }
  return out;
};

const vesselPath = (variant = 'normal') => {
  const d =
    variant === 'aneurysm'
      ? 'M42 190 C105 178 145 156 186 148 C204 144 214 122 236 126 C264 131 266 171 294 166 C327 160 344 188 360 192'
      : 'M44 196 C108 142 154 244 214 204 C272 166 312 112 358 170';
  return d;
};

const drawVesselTube = (d, { wall = C.salmon, lumen = '#fff6f4', width = 48 } = {}) => `
  <path d="${d}" fill="none" stroke="${C.line}" stroke-width="${width + 13}" stroke-linecap="round" opacity=".55"/>
  <path d="${d}" fill="none" stroke="${wall}" stroke-width="${width + 8}" stroke-linecap="round"/>
  <path d="${d}" fill="none" stroke="${lumen}" stroke-width="${width}" stroke-linecap="round"/>
`;

function caption(a, b) {
  return `
  <g>
    <rect x="34" y="298" width="332" height="28" rx="14" fill="${C.white}" stroke="${C.paleLine}" stroke-width="1.2"/>
    <circle cx="55" cy="312" r="4" fill="${C.teal}"/>
    <text x="68" y="317" font-size="16" font-weight="600" fill="${C.ink}">${esc(a)}</text>
    <circle cx="209" cy="312" r="2.6" fill="${C.line}"/>
    <text x="222" y="317" font-size="16" font-weight="600" fill="${C.softInk}">${esc(b)}</text>
  </g>`;
}

/* ---------- 器官 / 机制插画 ---------- */

function drawCell(style, accent) {
  if (style === 'metaplasia') return drawEpithelium(style, accent);
  if (style === 'hyperplasia')
    return `
    <g>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const x = 105 + (i % 3) * 95 + (i > 2 ? 24 : 0);
        const y = 112 + Math.floor(i / 3) * 68;
        return cell(x, y, 32, 27, i % 2 ? C.mint : C.pink, C.softInk, '', i % 3 === 0 ? -7 : 6);
      }).join('')}
      ${arrow(90, 252, 300, 252, accent, 2, true)}
    </g>`;

  if (style === 'hyaline')
    return `
    <g>
      ${blob(198, 170, 116, 76, '#f7ece8', C.line, 1, -7)}
      <path d="M100 158 C154 120 226 228 312 166" fill="none" stroke="${C.rose}" stroke-width="17" opacity=".8"/>
      <path d="M110 188 C174 150 240 242 306 190" fill="none" stroke="#efd7d1" stroke-width="10"/>
      <path d="M132 205 C190 180 230 214 288 198" fill="none" stroke="${C.white}" stroke-width="3" opacity=".8"/>
      <text x="196" y="176" font-size="16" fill="${C.softInk}" text-anchor="middle">均质、无结构</text>
    </g>`;

  if (style === 'calcification')
    return `
    <g>
      ${blob(202, 172, 102, 82, '#f1eef7', C.line, 1, 7)}
      ${Array.from({ length: 34 }, (_, i) => {
        const rand = rng(`calc-${i}`);
        return dot(130 + rand() * 150, 112 + rand() * 120, 2 + rand() * 3.2, i % 3 ? C.blue : C.purple, 0.8);
      }).join('')}
      <text x="202" y="272" font-size="14" fill="${C.blue}" text-anchor="middle">蓝色颗粒状钙盐</text>
    </g>`;

  if (style === 'apoptosis')
    return `
    <g>
      ${blob(206, 176, 72, 64, C.pink, C.softInk, 1, 11)}
      <path d="M152 145 l-18 -14 l8 -13 l17 8" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.5"/>
      <path d="M258 205 l18 14 l-8 13 l-17 -8" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.5"/>
      ${dot(188, 160, 14, C.purple, 0.55)}
      ${dot(224, 190, 8, C.purple, 0.38)}
      ${dot(208, 146, 5, C.purple, 0.28)}
      ${arrow(160, 96, 250, 130, C.red, 2.4)}
      <text x="268" y="92" font-size="15" fill="${C.red}" text-anchor="middle">p53</text>
    </g>`;

  if (style === 'swelling')
    return `
    <g>
      ${blob(202, 174, 116, 98, '#fbe7e1', C.coral, 1, -5)}
      ${Array.from({ length: 9 }, (_, i) => {
        const rand = rng(`swell-${i}`);
        return blob(120 + rand() * 160, 110 + rand() * 120, 6 + rand() * 6, 4 + rand() * 5, C.white, 'none', 0.8, rand() * 40);
      }).join('')}
      ${dot(196, 164, 25, C.purple, 0.5)}
      <path d="M88 206 C128 230 274 230 316 204" fill="none" stroke="${C.coral}" stroke-width="3" stroke-dasharray="8 6"/>
      <text x="202" y="286" font-size="14" fill="${C.coral}" text-anchor="middle">胞质疏松 · 气球样变</text>
    </g>`;

  if (style === 'atrophy')
    return `
    <g>
      ${blob(206, 172, 58, 52, '#f8e3dd', C.softInk, 1, 5)}
      ${dot(198, 164, 15, C.purple, 0.4)}
      ${Array.from({ length: 12 }, (_, i) => {
        const rand = rng(`atrophy-${i}`);
        return dot(156 + rand() * 90, 138 + rand() * 66, 2 + rand() * 2.5, C.brown, 0.75);
      }).join('')}
      <path d="M268 134 C306 154 306 196 268 214" fill="none" stroke="${C.softInk}" stroke-width="2" stroke-dasharray="6 5"/>
      <text x="310" y="176" font-size="14" fill="${C.softInk}" text-anchor="middle">脂褐素</text>
    </g>`;

  if (style === 'hypertrophy')
    return `
    <g>
      ${[0, 1, 2, 3].map((i) => `<path d="M${96 + i * 48} 118 C${128 + i * 48} 138 ${128 + i * 48} 214 ${96 + i * 48} 238 C${74 + i * 48} 210 ${74 + i * 48} 146 ${96 + i * 48} 118Z" fill="${i % 2 ? '#f7d5cf' : C.pink}" stroke="${C.softInk}" stroke-width="1.6"/>`).join('')}
      ${[0, 1, 2, 3].map((i) => dot(96 + i * 48, 180, 6, C.purple, 0.45)).join('')}
      ${arrow(92, 270, 210, 270, accent, 2.2)}
      <text x="292" y="274" font-size="14" fill="${C.softInk}" text-anchor="middle">细胞体积↑</text>
    </g>`;

  return `
    <g>
      ${blob(200, 168, 94, 78, '#fae1dc', C.softInk, 1, -6)}
      ${dot(202, 160, 26, C.purple, 0.55)}
      ${Array.from({ length: 5 }, (_, i) => dot(164 + i * 18, 195, 4, C.coral, 0.4)).join('')}
    </g>`;
}

function drawEpithelium(style, accent) {
  const cells = Array.from({ length: 9 }, (_, i) => {
    const x = 70 + i * 33;
    return `<path d="M${x} 150 l28 0 l-7 76 l-22 0 z" fill="${i % 2 ? C.mint : C.pink}" stroke="${C.softInk}" stroke-width="1.2"/>
      <ellipse cx="${x + 13}" cy="194" rx="6" ry="15" fill="${C.purple}" opacity=".38"/>`;
  }).join('');
  return `
    <g>
      <path d="M58 232 C124 224 278 244 344 230" fill="none" stroke="${C.line}" stroke-width="30" opacity=".4"/>
      ${cells}
      <path d="M58 150 C132 142 278 158 344 148" fill="none" stroke="${C.blue}" stroke-width="2"/>
      ${style === 'metaplasia' ? `<path d="M205 122 C226 148 224 202 205 230 C184 204 184 148 205 122Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>` : ''}
      ${arrow(210, 258, 210, 236, C.red, 2)}
    </g>`;
}

function drawRepair(style, accent) {
  const wound = style === 'complete' ? '' : `<path d="M178 108 C194 148 186 210 204 252" fill="none" stroke="${C.red}" stroke-width="7"/>`;
  const vessels = [0, 1, 2]
    .map(
      (i) => `<path d="M${122 + i * 18} 250 C${112 + i * 10} 214 ${150 + i * 18} 173 ${166 + i * 14} 138" fill="none" stroke="${C.teal}" stroke-width="3" opacity=".7"/>
      ${dot(112 + i * 10, 250, 5, C.red, 0.8)}`,
    )
    .join('');
  return `
    <g>
      <path d="M54 118 C148 112 276 126 348 116" fill="none" stroke="${C.softInk}" stroke-width="3"/>
      <path d="M54 118 L54 244 C152 252 266 244 348 250 L348 116" fill="none" stroke="${C.line}" stroke-width="1"/>
      <path d="M54 214 C152 206 266 222 348 208" fill="none" stroke="${C.rose}" stroke-width="24" opacity=".65"/>
      ${wound}
      ${style === 'granulation' || style === 'normal' ? vessels : ''}
      ${Array.from({ length: 9 }, (_, i) => dot(98 + i * 25, 220 + (i % 3) * 8, 5.8, i % 2 ? C.coral : C.pink)).join('')}
      <text x="286" y="180" font-size="13" fill="${C.softInk}" text-anchor="middle">${style === 'complete' ? '结构复原' : '肉芽组织'}</text>
    </g>`;
}

function drawFoot() {
  return `
    <g>
      <path d="M138 112 C112 160 112 213 126 258 C136 286 174 292 204 278 C232 264 246 230 252 201 L236 197 C220 218 202 232 184 238 C170 236 160 223 158 205 L158 112 Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.8"/>
      ${[0, 1, 2, 3].map((i) => `<ellipse cx="${170 + i * 23}" cy="${150 - (i % 2) * 4}" rx="11" ry="15" fill="${C.rose}" stroke="${C.softInk}" stroke-width="1.2"/>`).join('')}
      <path d="M168 238 C194 250 218 240 230 218" fill="none" stroke="${C.blue}" stroke-width="4" stroke-dasharray="10 7"/>
      <path d="M142 196 C152 216 156 236 148 258" fill="none" stroke="${C.brown}" stroke-width="18" opacity=".55"/>
      <text x="286" y="250" font-size="13" fill="${C.brown}" text-anchor="middle">干性坏疽</text>
    </g>`;
}

function drawVessel(style, accent) {
  const d = vesselPath(style);
  let overlay = '';
  if (style === 'plaque') {
    overlay = `
      <path d="M110 189 C150 176 170 196 202 190 C206 207 174 220 138 214" fill="${C.gold}" opacity=".82"/>
      <path d="M118 191 C152 183 173 199 195 195" fill="none" stroke="${C.brown}" stroke-width="3" opacity=".5"/>`;
  } else if (style === 'thrombus') {
    overlay = `
      <path d="M202 182 C221 168 242 184 241 204 C238 221 216 228 202 216 Z" fill="${C.red}" stroke="${C.brown}" stroke-width="2"/>
      ${[0, 1, 2, 3, 4].map((i) => rbc(218 + (i % 3) * 9, 196 + Math.floor(i / 3) * 12, 4.5)).join('')}`;
  } else if (style === 'embolism') {
    overlay = `
      ${dot(200, 196, 20, C.red, 0.9)}
      <path d="M132 146 C158 166 176 180 190 191" fill="none" stroke="${C.red}" stroke-width="3" stroke-dasharray="8 6"/>
      ${noteDot(204, 194, C.red)}`;
  } else if (style === 'aneurysm') {
    overlay = `<ellipse cx="232" cy="140" rx="37" ry="26" fill="${C.rose}" stroke="${C.red}" stroke-width="2" opacity=".7"/>
      <text x="290" y="126" font-size="13" fill="${C.red}" text-anchor="middle">管壁扩张</text>`;
  } else if (style === 'congestion') {
    overlay = Array.from({ length: 18 }, (_, i) => {
      const rand = rng(`cong-${i}`);
      return rbc(80 + rand() * 260, 172 + rand() * 50, 4.5 + rand() * 1.5);
    }).join('');
  } else if (style === 'hyperemia') {
    overlay = `<path d="M80 188 C140 152 170 212 220 184 C270 156 294 144 330 162" fill="none" stroke="${C.red}" stroke-width="12" opacity=".35"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => rbc(96 + i * 42, 176 + (i % 3) * 10, 6.5)).join('')}
      <text x="296" y="244" font-size="12" fill="${C.red}" text-anchor="middle">动脉充血</text>`;
  } else if (style === 'hemorrhagic') {
    overlay = `${[[118, 160], [154, 220], [262, 158], [292, 220], [218, 250]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${14 + (i % 3) * 5}" fill="${C.red}" opacity=".55"/>`).join('')}
      ${[0, 1, 2, 3, 4].map((i) => rbc(90 + i * 50, 188 + (i % 2) * 8, 5)).join('')}`;
  } else if (style === 'fatEmbolism') {
    overlay = `${Array.from({ length: 12 }, (_, i) => {
      const rand = rng(`fat-${i}`);
      return `<circle cx="${112 + rand() * 190}" cy="${156 + rand() * 74}" r="${5 + rand() * 4}" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/>`;
    }).join('')}<text x="292" y="246" font-size="12" fill="${C.gold}" text-anchor="middle">脂肪滴</text>`;
  } else if (style === 'anemic') {
    overlay = `<path d="M186 140 L262 176 L186 228Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      <path d="M206 182 C232 164 254 178 264 194" fill="none" stroke="${C.brown}" stroke-width="2" opacity=".4"/>
      <text x="286" y="244" font-size="12" fill="${C.brown}" text-anchor="middle">贫血性梗死</text>`;
  } else if (style === 'infarct') {
    overlay = `<path d="M180 138 L270 174 L180 236Z" fill="${C.brown}" opacity=".55" stroke="${C.gold}" stroke-width="2"/>
      ${[0, 1, 2, 3].map((i) => `<circle cx="${202 + i * 12}" cy="${180 + (i % 2) * 10}" r="7" fill="${C.cream}" stroke="${C.brown}" stroke-width="1.2"/>`).join('')}
      <text x="286" y="244" font-size="11" fill="${C.brown}" text-anchor="middle">凝固性坏死</text>`;
  } else if (style === 'malignantHtn') {
    overlay = `<path d="M204 174 C214 156 238 156 246 176 C254 198 234 214 216 204" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="6 4"/>
      ${[0, 1, 2].map((i) => `<path d="M${220 + i * 10} ${184 + i * 8} l8 -8" stroke="${C.gold}" stroke-width="3"/>`).join('')}
      <text x="286" y="244" font-size="12" fill="${C.red}" text-anchor="middle">纤维素样坏死</text>`;
  } else if (style === 'hemorrhage') {
    overlay = Array.from({ length: 22 }, (_, i) => {
      const rand = rng(`hem-${i}`);
      return dot(82 + rand() * 90, 150 + rand() * 100, 2 + rand() * 4, C.red, 0.8);
    }).join('');
  } else if (style === 'calcified') {
    overlay = `${dot(220, 194, 19, C.purple, 0.55)}${dot(216, 182, 5, C.blue, 0.9)}${dot(229, 201, 4, C.blue, 0.9)}`;
  } else {
    overlay = [0, 1, 2, 3, 4, 5, 6].map((i) => rbc(82 + i * 38, 182 + (i % 3) * 10, 5)).join('');
  }

  return `<g>${drawVesselTube(d)}${overlay}</g>`;
}

function drawInflammation(style, accent) {
  const d = 'M54 180 C120 142 164 220 218 194 C268 170 308 144 350 166';
  let overlay = '';
  if (style === 'granuloma') {
    overlay = `
      <circle cx="206" cy="186" r="56" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.8"/>
      ${Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return cell(206 + Math.cos(a) * 43, 186 + Math.sin(a) * 43, 11, 10, i % 3 ? C.lavender : C.pink, C.softInk, '', (a * 180) / Math.PI);
      }).join('')}
      ${cell(206, 186, 21, 19, C.salmon, C.softInk)}
      <text x="286" y="244" font-size="13" fill="${C.softInk}" text-anchor="middle">巨噬细胞环绕</text>`;
  } else if (style === 'abscess') {
    overlay = `
      <ellipse cx="218" cy="186" rx="64" ry="49" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${tumorCluster(218, 186, 44, 30, 18, 'abscess', [C.cream, C.gold, C.pink])}
      <path d="M218 138 C226 148 222 160 218 170" fill="none" stroke="${C.gold}" stroke-width="3"/>`;
  } else if (style === 'fibrinous') {
    overlay = `
      <path d="M136 160 l24 26 l-22 20 M190 145 l19 30 l28 -16 M248 194 l25 18 l-20 22" stroke="${C.gold}" stroke-width="3.5" fill="none"/>
      ${Array.from({ length: 10 }, (_, i) => dot(150 + i * 18, 180 + (i % 3) * 9, 3.4, C.cream)).join('')}`;
  } else if (style === 'serous') {
    overlay = `
      ${blob(214, 186, 55, 38, C.sky, C.blue, 0.85)}
      ${Array.from({ length: 9 }, (_, i) => dot(176 + i * 10, 178 + (i % 3) * 11, 3, C.white, 0.8)).join('')}`;
  } else if (style === 'rheumatic') {
    overlay = `
      ${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${96 + i * 37} 148 C${112 + i * 37} 178 ${100 + i * 37} 220 ${118 + i * 37} 252" fill="none" stroke="${C.rose}" stroke-width="7" opacity=".55"/>`).join('')}
      <circle cx="218" cy="194" r="48" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.8"/>
      ${Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * Math.PI * 2;
        return `<circle cx="${218 + Math.cos(a) * 35}" cy="${194 + Math.sin(a) * 35}" r="8.5" fill="${C.lavender}" stroke="${C.purple}" stroke-width="1.2"/>`;
      }).join('')}
      <circle cx="218" cy="194" r="20" fill="${C.coral}" opacity=".55" stroke="${C.red}" stroke-width="1.5"/>
      ${Array.from({ length: 5 }, (_, i) => `<path d="M218 194 l${-12 + i * 6} ${-10 + (i % 2) * 20}" stroke="${C.purple}" stroke-width="2"/>`).join('')}
      <text x="286" y="258" font-size="12" fill="${C.purple}" text-anchor="middle">风湿小体</text>`;
  } else {
    overlay = `
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => cell(104 + i * 42, 176 + Math.sin(i) * 18, 12, 11, i % 2 ? C.lavender : C.pink, C.softInk)).join('')}
      ${arrow(190, 230, 190, 210, C.red, 2)}`;
  }

  const base =
    style === 'rheumatic'
      ? `${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M28 ${142 + i * 34} C104 ${126 + i * 34} 160 ${164 + i * 34} 228 ${146 + i * 34} C286 ${132 + i * 34} 322 ${154 + i * 34} 374 ${142 + i * 34}" fill="none" stroke="${C.rose}" stroke-width="19" opacity=".5"/>
        <path d="M28 ${142 + i * 34} C104 ${126 + i * 34} 160 ${164 + i * 34} 228 ${146 + i * 34}" fill="none" stroke="${C.pink}" stroke-width="2" opacity=".6"/>`).join('')}`
      : drawVesselTube(d, { wall: C.rose, width: 40 });

  return `
    <g>
      ${base}
      ${overlay}
      ${noteDot(220, 176, C.red)}
    </g>`;
}

function drawTumor(style, accent) {
  const base = `
    <path d="M106 154 C124 104 284 98 300 150 C316 202 278 258 208 266 C138 260 88 208 106 154Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
    <path d="M132 164 C164 138 262 138 280 166 C288 206 250 238 208 240 C166 236 122 210 132 164Z" fill="${C.white}" opacity=".45"/>`;
  let lesion = '';
  if (style === 'carcinoma') {
    lesion = `${tumorCluster(212, 178, 62, 42, 22, 'carc', [C.purple, C.coral, C.gold])}
      <path d="M156 214 C182 228 242 236 270 208" fill="none" stroke="${C.red}" stroke-width="3" stroke-dasharray="7 5"/>`;
  } else if (style === 'sarcoma') {
    lesion = `${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${160 + i * 17} ${146 + (i % 2) * 22} C${166 + i * 17} 178 ${184 + i * 17} 198 ${172 + i * 17} 234" stroke="${i % 2 ? C.purple : C.coral}" stroke-width="8" fill="none"/>`).join('')}`;
  } else if (style === 'adenocarcinoma') {
    lesion = `${[0, 1, 2].map((i) => `<ellipse cx="${186 + i * 34}" cy="${174 + (i % 2) * 18}" rx="18" ry="13" fill="none" stroke="${C.red}" stroke-width="3"/><ellipse cx="${186 + i * 34}" cy="${174 + (i % 2) * 18}" rx="7" ry="5" fill="${C.coral}"/>`).join('')}`;
  } else if (style === 'metastasis') {
    lesion = `${[[152, 150], [244, 148], [268, 210], [168, 216]].map(([x, y], i) => tumorCluster(x, y, 20, 16, 8, `met-${i}`)).join('')}
      ${arrow(212, 132, 300, 98, C.red, 2, true)}`;
  } else if (style === 'differentiation') {
    lesion = `${[0, 1, 2].map((i) => `<rect x="${142 + i * 55}" y="150" width="34" height="34" rx="18" fill="${i === 0 ? C.mint : i === 1 ? C.gold : C.red}" opacity=".75"/>`).join('')}
      <path d="M142 205 C190 230 248 218 286 195" fill="none" stroke="${C.softInk}" stroke-width="2"/>`;
  }
  return `<g>${base}${lesion}</g>`;
}

function drawHeart(style, accent) {
  const cavity = `<path d="M198 158 C176 177 174 212 198 236 C222 212 220 177 198 158Z" fill="${C.rose}" opacity=".7"/>`;
  let extra = '';
  if (style === 'hypertrophy' || style === 'concentric' || style === 'hypertension' || style === 'remodeling') {
    extra = `<path d="M210 150 C166 150 150 210 198 256 C246 210 244 150 210 150Z" fill="none" stroke="${C.red}" stroke-width="18" opacity=".7"/>
      ${[[146, 168], [256, 178], [160, 230]].map(([x, y], i) => `<path d="M${x} ${y} l${i % 2 ? 12 : -12} 8" stroke="${C.gold}" stroke-width="2"/>`).join('')}
      <text x="300" y="210" font-size="12" fill="${C.red}" text-anchor="middle">室壁增厚</text>`;
  } else if (style === 'diameter' || style === 'dilation' || style === 'eccentric') {
    extra = `<path d="M216 154 C158 168 150 212 200 258 C250 222 260 172 216 154Z" fill="${C.rose}" stroke="${C.red}" stroke-width="3" opacity=".5"/>`;
  } else if (style === 'infarct') {
    extra = `<path d="M156 198 C176 182 198 202 206 226 C184 238 160 224 156 198Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${tumorCluster(184, 210, 24, 17, 8, 'infarct', [C.gold, C.coral, C.brown])}`;
  } else if (style === 'inflammation') {
    extra = `${tumorCluster(204, 204, 42, 31, 18, 'myo', [C.lavender, C.coral, C.pink])}`;
  } else if (style === 'vegetation') {
    extra = `${[0, 1, 2, 3, 4].map((i) => dot(198 + i * 8, 152 + (i % 2) * 6, 6, C.gold, 0.9)).join('')}`;
  } else if (style === 'pericarditis') {
    extra = `<path d="M210 128 C136 132 118 214 168 270 C202 300 266 294 292 256 C320 208 274 132 210 128Z" fill="none" stroke="${C.coral}" stroke-width="12" opacity=".55"/>`;
  } else if (style === 'failure') {
    extra = `${arrow(288, 174, 340, 142, C.blue, 2.5)}${arrow(132, 210, 76, 244, C.blue, 2.5)}
      ${dot(340, 140, 14, C.sky, 0.9)}${dot(72, 246, 12, C.sky, 0.9)}`;
  } else if (style === 'exertional' || style === 'pnd') {
    extra = `<path d="M76 148 C108 138 124 160 112 188 C136 198 154 188 158 160" fill="none" stroke="${C.blue}" stroke-width="8" opacity=".5"/>`;
  } else if (style === 'highOutput') {
    extra = `<path d="M216 154 C164 168 154 212 202 258 C252 222 262 170 216 154Z" fill="${C.rose}" stroke="${C.red}" stroke-width="2" opacity=".45"/>
      ${[0, 1, 2].map((i) => arrow(256 + i * 4, 140 + i * 18, 288 + i * 3, 120 + i * 16, C.red, 2.4)).join('')}
      <text x="300" y="210" font-size="12" fill="${C.red}" text-anchor="middle">高动力</text>`;
  } else if (style === 'asthma') {
    extra = `<path d="M94 156 C126 142 146 164 132 188 C160 198 174 180 178 150" fill="none" stroke="${C.blue}" stroke-width="8" opacity=".45"/>
      <path d="M300 170 C314 188 310 218 292 230" fill="none" stroke="${C.blue}" stroke-width="6" opacity=".45"/>
      <text x="108" y="136" font-size="11" fill="${C.blue}" text-anchor="middle">夜间气促</text>`;
  } else if (style === 'rheumaticValve') {
    extra = `<ellipse cx="198" cy="160" rx="24" ry="9" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      <path d="M178 160 C184 176 192 184 198 188 M218 160 C212 176 204 184 198 188" fill="none" stroke="${C.red}" stroke-width="4"/>
      <path d="M176 156 C168 148 168 140 178 136 M220 156 C228 148 228 140 218 136" fill="none" stroke="${C.red}" stroke-width="2"/>
      <text x="294" y="182" font-size="12" fill="${C.coral}" text-anchor="middle">瓣膜增厚</text>`;
  }
  return `
    <g>
      <path d="M207 118 C182 92 140 94 126 122 C101 162 128 204 160 244 C181 271 200 288 207 298 C218 284 238 264 258 240 C292 199 310 160 284 123 C261 91 226 92 207 118Z" fill="#f4c6c1" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M207 118 C202 143 196 167 190 190" fill="none" stroke="${C.red}" stroke-width="3" opacity=".7"/>
      <path d="M184 118 C172 100 146 108 144 132 C142 158 160 182 184 206" fill="none" stroke="${C.blue}" stroke-width="4" opacity=".55"/>
      ${cavity}${extra}
      ${style === 'failure' || style === 'congestive' ? `<text x="338" y="126" font-size="12" fill="${C.blue}" text-anchor="middle">淤血</text>` : ''}
    </g>`;
}

function drawLung(style, accent) {
  let lesion = '';
  if (style === 'lobar') {
    lesion = `<path d="M208 146 C240 132 294 148 308 190 C314 226 282 262 232 252 C212 230 198 176 208 146Z" fill="${C.salmon}" opacity=".7"/>
      ${tumorCluster(260, 198, 38, 28, 14, 'lobar', [C.cream, C.coral, C.gold])}`;
  } else if (style === 'bronchopneumonia') {
    lesion = `${[[182, 158], [250, 170], [214, 226], [286, 212]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="18" fill="${C.salmon}" opacity=".72"/>${tumorCluster(x, y, 14, 11, 6, `bron-${i}`, [C.cream, C.coral])}`).join('')}`;
  } else if (style === 'emphysema') {
    lesion = `${Array.from({ length: 8 }, (_, i) => {
      const rand = rng(`emph-${i}`);
      return `<circle cx="${112 + rand() * 184}" cy="${130 + rand() * 116}" r="${9 + rand() * 12}" fill="${C.white}" stroke="${C.line}" stroke-width="1.5"/>`;
    }).join('')}`;
  } else if (style === 'bronchiectasis') {
    lesion = `${[0, 1, 2, 3].map((i) => `<ellipse cx="${160 + i * 34}" cy="${170 + (i % 2) * 34}" rx="17" ry="8" fill="${C.white}" stroke="${C.blue}" stroke-width="8" opacity=".75"/>`).join('')}`;
  } else if (style === 'silicosis') {
    lesion = `${[[166, 168], [208, 140], [248, 174], [218, 222], [272, 218]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="11" fill="${C.purple}" opacity=".66"/>${Array.from({ length: 6 }, (_, j) => dot(x + 4 + j * 2, y + 2 + (j % 3) * 3, 1.5, C.blue)).join('')}`).join('')}`;
  } else if (style === 'cancer' || style === 'mass') {
    lesion = `${tumorCluster(248, 202, 34, 28, 18, 'lungmass', [C.purple, C.red, C.coral])}
      <path d="M230 206 C208 226 186 234 166 230" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="6 5"/>`;
  } else if (style === 'infiltrativeTb' || style === 'tuberculosis') {
    lesion = `<path d="M238 146 C278 130 306 154 300 186 C294 220 266 226 244 208 C226 188 224 160 238 146Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${style === 'tuberculosis' ? `<ellipse cx="268" cy="174" rx="18" ry="14" fill="${C.white}" stroke="${C.gold}" stroke-width="2"/>` : ''}
      ${tumorCluster(266, 176, 22, 17, 8, 'tb-lung', [C.cream, C.gold, C.coral])}`;
  } else if (style === 'chronicBronchitis') {
    lesion = `${[0, 1, 2].map((i) => `<path d="M196 ${118 + i * 18} C224 ${112 + i * 18} 250 ${128 + i * 18} 264 ${142 + i * 18}" fill="none" stroke="${C.coral}" stroke-width="9" opacity=".5"/>`).join('')}
      <text x="286" y="248" font-size="12" fill="${C.coral}" text-anchor="middle">管壁增厚</text>`;
  } else if (style === 'restrictive') {
    lesion = `${[0, 1, 2, 3, 4].map((i) => `<path d="M${78 + i * 18} 132 C${66 + i * 16} 178 ${68 + i * 16} 220 ${82 + i * 18} 260" fill="none" stroke="${C.blue}" stroke-width="4" opacity=".55"/><path d="M${322 - i * 18} 132 C${334 - i * 16} 178 ${332 - i * 16} 220 ${318 - i * 18} 260" fill="none" stroke="${C.blue}" stroke-width="4" opacity=".55"/>`).join('')}
      ${arrow(100, 176, 128, 176, C.red, 2.5)}${arrow(300, 176, 272, 176, C.red, 2.5)}`;
  } else if (style === 'obstructive') {
    lesion = `<path d="M198 88 L198 126" stroke="${C.coral}" stroke-width="12" opacity=".55" fill="none"/>
      ${[0, 1, 2].map((i) => `<path d="M198 ${104 + i * 10} C214 ${102 + i * 10} 228 ${110 + i * 10} 232 ${118 + i * 10}" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="4 4"/>`).join('')}
      <text x="286" y="232" font-size="12" fill="${C.red}" text-anchor="middle">气道狭窄</text>`;
  } else if (style === 'leptospirosis') {
    lesion = `${Array.from({ length: 20 }, (_, i) => {
      const rand = rng(`lepto-${i}`);
      return dot(104 + rand() * 192, 126 + rand() * 128, 2.5 + rand() * 4, C.red, 0.7);
    }).join('')}<text x="292" y="248" font-size="12" fill="${C.red}" text-anchor="middle">肺出血</text>`;
  } else {
    lesion = `${Array.from({ length: 6 }, (_, i) => `<path d="M198 ${130 + i * 22} C214 ${124 + i * 22} 238 ${136 + i * 22} 248 ${146 + i * 22}" fill="none" stroke="${C.line}" stroke-width="2"/>`).join('')}`;
  }
  return `
    <g>
      <path d="M197 72 L197 130" fill="none" stroke="${C.softInk}" stroke-width="9" stroke-linecap="round"/>
      <path d="M197 124 L170 108 M203 124 L230 108" stroke="${C.blue}" stroke-width="3.5" opacity=".6" fill="none"/>
      <path d="M194 126 C164 108 128 112 112 140 C94 168 96 214 110 244 C126 274 168 280 192 266 L194 242Z" fill="#f4c3ba" stroke="${C.softInk}" stroke-width="1.8"/>
      <path d="M206 126 C234 106 272 112 288 142 C306 172 302 220 286 250 C270 278 226 280 208 264 L206 242Z" fill="#f4c3ba" stroke="${C.softInk}" stroke-width="1.8"/>
      ${lesion}
      <path d="M174 144 C158 174 156 210 166 242 M226 144 C242 174 244 210 234 242" fill="none" stroke="${C.cream}" stroke-width="3" opacity=".55"/>
    </g>`;
}

function drawAlveolus(style, accent) {
  const sacs = [[160, 154, 34], [218, 140, 28], [258, 176, 31], [190, 204, 32], [236, 222, 25]];
  let overlay = '';
  if (style === 'functionalShunt') {
    overlay = `<path d="M112 242 C160 242 180 212 204 204" fill="none" stroke="${C.blue}" stroke-width="4" stroke-dasharray="8 6"/>
      <path d="M272 116 C286 144 288 176 274 206" fill="none" stroke="${C.red}" stroke-width="4"/>
      <text x="124" y="268" font-size="12" fill="${C.blue}" text-anchor="middle">静脉血掺杂</text>`;
  } else if (style === 'deadSpace') {
    overlay = `<path d="M286 130 C320 150 322 199 286 213" fill="none" stroke="${C.red}" stroke-width="5"/>
      ${dot(320, 170, 7, C.red)}${dot(322, 196, 6, C.red)}
      <text x="302" y="242" font-size="12" fill="${C.red}" text-anchor="middle">血流↓</text>`;
  } else if (style === 'anatomicShunt') {
    overlay = `<path d="M112 112 L292 112" stroke="${C.red}" stroke-width="5" stroke-dasharray="10 5" fill="none"/>
      <path d="M292 112 L272 100 M292 112 L272 124" stroke="${C.red}" stroke-width="5" fill="none"/>`;
  } else if (style === 'ards') {
    overlay = `${Array.from({ length: 16 }, (_, i) => {
      const rand = rng(`ards-${i}`);
      return dot(142 + rand() * 142, 132 + rand() * 110, 3 + rand() * 5, C.sky, 0.8);
    }).join('')}
      <path d="M130 120 C168 104 258 112 300 142" fill="none" stroke="${C.coral}" stroke-width="7" opacity=".7"/>`;
  } else if (style === 'failure' || style === 'type1' || style === 'type2') {
    overlay = `<text x="132" y="246" font-size="15" font-weight="700" fill="${C.red}">O₂↓</text>
      <text x="246" y="246" font-size="15" font-weight="700" fill="${C.blue}">CO₂${style === 'type2' ? '↑' : '正常'}</text>`;
  }
  return `
    <g>
      <path d="M204 86 L204 126" fill="none" stroke="${C.softInk}" stroke-width="9"/>
      ${sacs.map(([x, y, r], i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? '#f8cfc8' : C.pink}" stroke="${C.softInk}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="${C.white}" opacity=".3"/>`).join('')}
      <path d="M100 120 C126 188 112 236 154 270" fill="none" stroke="${C.blue}" stroke-width="8" opacity=".55"/>
      ${overlay}
    </g>`;
}

function drawLiver(style, accent) {
  let overlay = '';
  if (style === 'cirrhosis') {
    overlay = `${Array.from({ length: 10 }, (_, i) => {
      const rand = rng(`cirr-${i}`);
      return `<circle cx="${124 + rand() * 150}" cy="${132 + rand() * 94}" r="${9 + rand() * 10}" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>`;
    }).join('')}
      <path d="M110 160 C142 184 172 154 202 184 C232 214 262 178 286 196" fill="none" stroke="${C.coral}" stroke-width="7" opacity=".65"/>`;
  } else if (style === 'congestion') {
    overlay = `${Array.from({ length: 12 }, (_, i) => {
      const rand = rng(`live-${i}`);
      return `<circle cx="${120 + rand() * 158}" cy="${132 + rand() * 90}" r="${4 + rand() * 5}" fill="${C.brown}" opacity=".65"/>`;
    }).join('')}`;
  } else if (style === 'mass') {
    overlay = `${tumorCluster(240, 173, 31, 25, 16, 'livermass', [C.purple, C.coral, C.gold])}`;
  } else if (style === 'inflammation' || style === 'viral') {
    overlay = `${[[154, 148], [212, 170], [262, 148], [188, 204]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="24" fill="${C.salmon}" opacity=".55"/>${tumorCluster(x, y, 18, 14, 7, `hep-${i}`, [C.lavender, C.coral])}`).join('')}`;
  } else if (style === 'amino') {
    overlay = `<path d="M142 238 L142 150 L190 150 L190 198 L238 198 L238 168 L286 168" fill="none" stroke="${C.blue}" stroke-width="15" opacity=".35"/>`;
  }
  return `
    <g>
      <path d="M100 142 C132 96 252 88 298 126 C332 154 326 208 286 232 C250 252 188 256 142 236 C106 220 82 176 100 142Z" fill="#e9b6aa" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M120 154 C158 128 230 132 277 154" fill="none" stroke="${C.rose}" stroke-width="5" opacity=".55"/>
      <path d="M184 138 C200 176 212 220 208 254" fill="none" stroke="${C.cream}" stroke-width="5" opacity=".55"/>
      ${overlay}
    </g>`;
}

function drawKidney(style, accent) {
  const glomerulus =
    style === 'glomerulonephritis'
      ? `<g transform="translate(292 118)">
          <circle r="44" fill="${C.white}" stroke="${C.blue}" stroke-width="2"/>
          <circle r="35" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.3"/>
          ${Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            return `<path d="M${Math.cos(a) * 30} ${Math.sin(a) * 30} C${Math.cos(a + 0.8) * 18} ${Math.sin(a + 0.8) * 18} ${Math.cos(a - 0.8) * 12} ${Math.sin(a - 0.8) * 12} 0 0" fill="none" stroke="${i % 3 ? C.red : C.purple}" stroke-width="2.2"/>`;
          }).join('')}
          <circle r="7" fill="${C.red}" opacity=".55"/>
          <path d="M-44 0 L-54 -12 M-54 12 L-44 0" stroke="${C.teal}" stroke-width="3" fill="none"/>
          <path d="M44 0 L56 10 M56 -10 L44 0" stroke="${C.blue}" stroke-width="3" fill="none"/>
          <text y="58" font-size="10" fill="${C.softInk}" text-anchor="middle">肾小球</text>
        </g>`
      : '';
  let overlay = '';
  if (style === 'pyelo' || style === 'chronicPyelo') {
    overlay = `${[[182, 168], [220, 192], [246, 154]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="17" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="6" fill="${C.coral}"/>`).join('')}
      ${style === 'chronicPyelo' ? `<path d="M174 132 C204 150 190 212 226 236" fill="none" stroke="${C.brown}" stroke-width="20" opacity=".38"/>` : ''}`;
  } else if (style === 'mass' || style === 'rcc') {
    overlay = `${tumorCluster(232, 184, 30, 25, 16, 'kidmass', [C.gold, C.coral, C.purple])}`;
  } else if (style === 'obstruction') {
    overlay = `<path d="M232 118 C240 160 244 208 232 254" fill="none" stroke="${C.blue}" stroke-width="8"/>
      ${dot(232, 254, 10, C.red)}`;
  } else if (style === 'uremia' || style === 'azotemia') {
    overlay = `${Array.from({ length: 18 }, (_, i) => {
      const rand = rng(`ure-${i}`);
      return dot(158 + rand() * 70, 140 + rand() * 100, 2 + rand() * 3, C.purple, 0.7);
    }).join('')}
      ${style === 'uremia' ? `<text x="292" y="248" font-size="11" fill="${C.purple}" text-anchor="middle">毒素潴留</text>` : `<text x="292" y="248" font-size="11" fill="${C.purple}" text-anchor="middle">NPN↑</text>`}`;
  } else if (style === 'aki') {
    overlay = `<path d="M128 122 C116 160 126 216 154 252" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="7 5"/>
      <text x="108" y="112" font-size="12" fill="${C.red}" text-anchor="middle">灌注↓</text>
      <text x="292" y="248" font-size="11" fill="${C.red}" text-anchor="middle">功能骤降</text>`;
  } else if (style === 'ckd') {
    overlay = `<path d="M150 148 C176 170 166 220 196 248" fill="none" stroke="${C.brown}" stroke-width="16" opacity=".35"/>
      ${[0, 1, 2].map((i) => `<circle cx="${170 + i * 28}" cy="${172 + (i % 2) * 34}" r="9" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.2"/>`).join('')}
      <text x="292" y="246" font-size="11" fill="${C.brown}" text-anchor="middle">瘢痕化</text>`;
  } else if (style === 'renalHtn') {
    overlay = `<circle cx="294" cy="150" r="34" fill="${C.white}" stroke="${C.blue}" stroke-width="2"/>
      <path d="M294 150 L276 136" stroke="${C.red}" stroke-width="3"/>
      <circle cx="294" cy="150" r="3" fill="${C.red}"/>
      <text x="294" y="198" font-size="11" fill="${C.red}" text-anchor="middle">血压↑</text>`;
  }
  return `
    <g>
      <path d="M250 102 C210 94 162 122 148 168 C132 218 168 264 214 276 C242 270 246 240 234 214 C220 188 226 156 250 142 C272 130 286 122 282 108Z" fill="#e8b4aa" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M200 122 C172 152 174 202 202 226 C218 208 216 160 200 122Z" fill="${C.cream}" opacity=".55"/>
      ${overlay}${glomerulus}
    </g>`;
}

function drawBrain(style, accent) {
  const base = `
    <path d="M112 158 C106 116 148 92 188 104 C214 82 278 86 292 116 C334 122 344 172 318 202 C338 242 306 272 274 252 C250 278 212 276 198 252 C160 268 122 238 134 206 C104 190 96 170 112 158Z" fill="#e9d8e9" stroke="${C.softInk}" stroke-width="2"/>
    <path d="M202 102 C196 146 200 208 190 264" fill="none" stroke="${C.purple}" stroke-width="2.3" opacity=".55"/>
    <path d="M142 168 C166 154 184 166 194 186 M262 152 C240 142 220 154 210 176 M150 218 C174 230 190 220 198 200 M268 218 C242 228 226 218 214 204" fill="none" stroke="${C.purple}" stroke-width="2" opacity=".38"/>`;
  let overlay = '';
  if (style === 'infarct') {
    overlay = `<path d="M246 164 C280 150 310 178 300 210 C286 238 254 230 238 208 C228 186 230 172 246 164Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${Array.from({ length: 12 }, (_, i) => dot(250 + (i % 4) * 11, 174 + Math.floor(i / 4) * 14, 2.2, C.brown, 0.55)).join('')}`;
  } else if (style === 'hemorrhage' || style === 'sah') {
    const spread = style === 'sah' ? [[150, 134], [260, 128], [288, 190], [170, 232]] : [[244, 196]];
    overlay = `${spread.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${style === 'sah' ? 28 : 24}" fill="${C.red}" opacity=".55"/>${tumorCluster(x, y, 20, 16, 10, `brain-${x}`, [C.red, C.coral])}`).join('')}`;
  } else if (style === 'meningitis') {
    overlay = `<path d="M106 156 C120 92 196 78 228 86 C292 72 340 112 332 168 C350 214 318 266 268 260 C220 282 158 268 132 232 C100 208 92 174 106 156Z" fill="none" stroke="${C.coral}" stroke-width="10" opacity=".55"/>`;
  } else if (style === 'tumor' || style === 'glioma' || style === 'meningioma') {
    overlay = `<path d="M278 114 C318 104 340 142 320 174 C302 202 270 192 258 168 C250 138 258 120 278 114Z" fill="${C.purple}" opacity=".55"/>
      ${tumorCluster(298, 150, 19, 17, 8, 'brainmass', [C.purple, C.coral])}`;
  } else if (style === 'parkinson') {
    overlay = `<path d="M182 214 C193 196 220 200 228 222 C235 247 218 258 203 252 C188 247 176 231 182 214Z" fill="${C.red}" opacity=".45"/>
      ${[0, 1, 2].map((i) => dot(196 + i * 10, 224 + i * 5, 4, C.red)).join('')}`;
  } else if (style === 'hepaticEnceph' || style === 'pulmonaryEnceph') {
    overlay = `${tumorCluster(228, 184, 66, 42, 20, 'enceph', [C.lavender, C.coral, C.pink])}
      <path d="M108 104 C90 136 92 212 116 246" fill="none" stroke="${C.blue}" stroke-width="3" stroke-dasharray="7 5"/>`;
  } else if (style === 'astrocyte' || style === 'astroglioma') {
    overlay = `${Array.from({ length: 5 }, (_, i) => {
      const x = 170 + i * 34;
      const y = 170 + (i % 2) * 24;
      return `<path d="M${x} ${y} l-18 -12 M${x} ${y} l18 -11 M${x} ${y} l-15 15 M${x} ${y} l14 14" stroke="${C.purple}" stroke-width="2.5" opacity=".45"/>${dot(x, y, 5, C.purple, 0.7)}`;
    }).join('')}
      <text x="284" y="238" font-size="12" fill="${C.purple}" text-anchor="middle">星形胶质细胞</text>`;
  } else if (style === 'flatline') {
    overlay = `<path d="M104 196 C142 188 160 204 194 196 L226 196 L238 176 L250 220 L264 196 L318 196" fill="none" stroke="${C.red}" stroke-width="4"/>
      <path d="M108 128 C150 106 264 108 318 134" fill="none" stroke="${C.line}" stroke-width="2" stroke-dasharray="7 5"/>
      <text x="210" y="252" font-size="13" fill="${C.red}" text-anchor="middle">脑电消失 · 全脑死亡</text>`;
  } else if (style === 'je') {
    overlay = `${[[166, 146], [230, 134], [272, 168], [206, 206]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${9 + i * 2}" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/>${Array.from({ length: 5 }, (_, j) => dot(x + 2 + j * 2, y + 1 + (j % 3) * 3, 1.4, C.brown)).join('')}`).join('')}
      <text x="294" y="234" font-size="12" fill="${C.gold}" text-anchor="middle">筛状软化灶</text>`;
  } else if (style === 'falseNeuro') {
    overlay = `<path d="M132 186 C158 166 176 194 204 180 C230 166 246 184 268 172" fill="none" stroke="${C.purple}" stroke-width="4"/>
      ${[0, 1, 2].map((i) => `<circle cx="${156 + i * 40}" cy="${184 - i * 6}" r="9" fill="${i === 1 ? C.cream : C.lavender}" stroke="${C.purple}" stroke-width="1.5"/>`).join('')}
      <path d="M244 148 C256 138 270 142 276 152" fill="none" stroke="${C.red}" stroke-width="2.5" stroke-dasharray="5 4"/>
      <text x="292" y="132" font-size="11" fill="${C.red}" text-anchor="middle">效能弱</text>`;
  }
  return `<g>${base}${overlay}</g>`;
}

function drawNeuron(style, accent) {
  const body = `<ellipse cx="204" cy="180" rx="44" ry="52" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
    <path d="M204 128 C188 104 170 98 150 108 M204 128 C217 100 238 94 258 106 M204 226 C188 256 162 260 144 252 M204 226 C220 258 246 258 266 248" fill="none" stroke="${C.purple}" stroke-width="3"/>
    <ellipse cx="204" cy="174" rx="19" ry="23" fill="${C.purple}" opacity=".55"/>`;
  let overlay = '';
  if (style === 'nissl') {
    overlay = `${[0, 1, 2, 3, 4, 5].map((i) => dot(182 + (i % 3) * 19, 156 + Math.floor(i / 3) * 33, 5, C.teal, 0.55)).join('')}
      <path d="M138 138 C158 122 180 140 182 166" fill="none" stroke="${C.red}" stroke-width="3"/>`;
  } else if (style === 'ischemia') {
    overlay = `<path d="M180 158 C198 146 214 160 216 180 C218 206 194 214 178 204" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="7 5"/>`;
  }
  return `<g>${body}${overlay}<text x="300" y="140" font-size="12" fill="${C.purple}" text-anchor="middle">神经元</text></g>`;
}

function drawGI(style, accent) {
  let overlay = '';
  if (style === 'ulcer') {
    overlay = `<path d="M170 160 C190 144 216 152 226 172 C232 196 210 212 188 204 C170 198 162 178 170 160Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2.4"/>
      <ellipse cx="198" cy="178" rx="12" ry="8" fill="${C.red}" opacity=".55"/>
      ${[0, 1, 2, 3, 4].map((i) => `<path d="M${176 + i * 10} ${208 + i * 2} C${180 + i * 10} ${218 + i * 2} ${190 + i * 10} ${218 + i * 2} ${194 + i * 10} ${210 + i * 2}" fill="none" stroke="${C.red}" stroke-width="2"/>`).join('')}
      <text x="292" y="220" font-size="10" fill="${C.gold}" text-anchor="middle">黏膜缺损</text>`;
  } else if (style === 'gastricCancer') {
    overlay = `${tumorCluster(242, 158, 31, 23, 15, 'gastric', [C.purple, C.coral, C.gold])}`;
  } else if (style === 'esophageal') {
    overlay = `<path d="M154 98 C182 102 212 100 238 106 L232 150 L162 146Z" fill="none" stroke="${C.red}" stroke-width="4"/>
      ${tumorCluster(196, 128, 24, 18, 10, 'eso', [C.purple, C.coral])}`;
  }
  return `
    <g>
      <path d="M166 84 C198 104 224 132 218 170 C212 210 182 230 198 264 C214 292 252 282 268 258 C280 238 268 222 250 220 C232 218 228 200 248 194 C278 184 294 160 284 138 C270 106 226 92 198 84Z" fill="#f0c7bf" stroke="${C.softInk}" stroke-width="2"/>
      ${overlay}
    </g>`;
}

function drawIntestine(style, accent) {
  let overlay = '';
  if (style === 'typhoid') {
    overlay = `${[0, 1, 2, 3].map((i) => `<ellipse cx="${150 + i * 24}" cy="${194 + (i % 2) * 18}" rx="9" ry="5" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/>`).join('')}`;
  } else if (style === 'dysentery') {
    overlay = `${[0, 1, 2].map((i) => `<circle cx="${172 + i * 31}" cy="${174 + i * 11}" r="13" fill="${C.coral}" opacity=".6"/>`).join('')}`;
  } else if (style === 'translocation') {
    overlay = `${[[296, 132], [320, 162], [286, 188]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="6" fill="${C.purple}"/><circle cx="${x}" cy="${y}" r="10" fill="none" stroke="${C.red}" stroke-width="2" opacity=".5"/>`).join('')}
      ${arrow(260, 172, 312, 146, C.red, 2.2)}`;
  } else if (style === 'schistosomiasis') {
    overlay = `${Array.from({ length: 8 }, (_, i) => {
      const rand = rng(`schis-${i}`);
      return `<ellipse cx="${150 + rand() * 110}" cy="${170 + rand() * 50}" rx="9" ry="5" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.2"/>`;
    }).join('')}
      ${[0, 1, 2].map((i) => `<circle cx="${210 + i * 22}" cy="${176 + i * 9}" r="12" fill="${C.coral}" opacity=".5"/>`).join('')}`;
  }
  return `
    <g>
      <path d="M126 114 C198 92 264 118 278 158 C290 194 264 220 228 222 C190 224 174 250 206 260 C246 272 296 248 306 214" fill="none" stroke="${C.softInk}" stroke-width="50" stroke-linecap="round"/>
      <path d="M126 114 C198 92 264 118 278 158 C290 194 264 220 228 222 C190 224 174 250 206 260 C246 272 296 248 306 214" fill="none" stroke="#f2c8bf" stroke-width="40" stroke-linecap="round"/>
      <path d="M126 114 C198 92 264 118 278 158 C290 194 264 220 228 222 C190 224 174 250 206 260 C246 272 296 248 306 214" fill="none" stroke="#fff4f0" stroke-width="28" stroke-linecap="round"/>
      ${overlay}
    </g>`;
}

function drawLymph(style, accent) {
  let overlay = '';
  if (style === 'hodgkin') {
    overlay = `<path d="M188 154 C210 144 224 164 218 182 C214 198 194 202 182 188 C176 174 178 160 188 154Z" fill="${C.lavender}" stroke="${C.purple}" stroke-width="2"/>
      <circle cx="200" cy="176" r="3" fill="${C.red}"/><circle cx="212" cy="174" r="3" fill="${C.red}"/>`;
  } else if (style === 'lymphoma' || style === 'nhl') {
    overlay = `${tumorCluster(200, 174, 44, 34, 20, 'lymph', [C.lavender, C.purple, C.coral])}`;
  }
  return `
    <g>
      <path d="M150 132 C120 154 120 202 150 224 C180 244 252 242 276 214 C304 182 288 136 254 126 C222 116 184 118 150 132Z" fill="#f0c7bf" stroke="${C.softInk}" stroke-width="2"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${160 + (i % 3) * 50}" cy="${148 + Math.floor(i / 3) * 52}" r="13" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.2"/>`).join('')}
      ${overlay}
    </g>`;
}

function drawMarrow(style, accent) {
  return `
    <g>
      <path d="M132 116 L272 96 L290 218 L150 246Z" fill="${C.bone}" stroke="${C.softInk}" stroke-width="2"/>
      <ellipse cx="212" cy="174" rx="58" ry="40" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${tumorCluster(212, 174, 46, 30, 20, 'marrow', [C.purple, C.coral, C.sky])}
      <path d="M294 130 C330 144 336 188 304 210" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="8 6"/>
    </g>`;
}

function drawBreast(style, accent) {
  let overlay = '';
  if (style === 'cancer') {
    overlay = `${tumorCluster(224, 182, 29, 24, 15, 'breast', [C.purple, C.coral, C.red])}
      ${[0, 1, 2, 3, 4].map((i) => `<path d="M224 182 l${-22 + i * 12} ${-26 + (i % 2) * 52}" stroke="${C.red}" stroke-width="1.8" opacity=".6"/>`).join('')}
      <path d="M248 206 C266 220 284 226 298 226" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="6 5"/>`;
  } else if (style === 'fibroadenoma') {
    overlay = `<circle cx="228" cy="186" r="30" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>
      ${Array.from({ length: 10 }, (_, i) => dot(212 + (i % 5) * 8, 174 + Math.floor(i / 5) * 18, 3.5, i % 2 ? C.coral : C.pink)).join('')}
      <text x="286" y="246" font-size="12" fill="${C.gold}" text-anchor="middle">边界清楚</text>`;
  }
  return `
    <g>
      <path d="M102 112 C102 108 118 108 118 112 L118 256 L102 256Z" fill="${C.bone}" stroke="${C.softInk}" stroke-width="1.5"/>
      <path d="M118 118 C166 106 236 112 268 144 C300 178 292 226 262 248 C230 272 174 264 146 232 C120 202 108 156 118 118Z" fill="#f6ccc4" stroke="${C.softInk}" stroke-width="2"/>
      <circle cx="274" cy="202" r="12" fill="${C.coral}" stroke="${C.softInk}" stroke-width="1.5"/>
      <circle cx="274" cy="202" r="5" fill="${C.pink}"/>
      <path d="M272 200 C248 190 228 180 202 176 M272 202 C250 202 230 204 206 208 M270 206 C246 218 226 224 204 232" fill="none" stroke="${C.teal}" stroke-width="2.2" opacity=".65"/>
      ${overlay}
      <text x="138" y="276" font-size="10" fill="${C.softInk}" text-anchor="middle">乳腺 / 导管</text>
    </g>`;
}

function drawUterus(style, accent) {
  let overlay = '';
  if (style === 'cervicalCancer') {
    overlay = `${tumorCluster(200, 226, 16, 12, 10, 'cervix', [C.purple, C.coral])}`;
  } else if (style === 'hpv') {
    overlay = `${Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      return `<circle cx="${200 + Math.cos(a) * 13}" cy="${226 + Math.sin(a) * 9}" r="5.5" fill="${C.purple}"/><circle cx="${200 + Math.cos(a) * 13}" cy="${226 + Math.sin(a) * 9}" r="1.6" fill="${C.white}"/>`;
    }).join('')}
      <path d="M234 210 C248 198 262 202 268 214" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="5 4"/>`;
  } else if (style === 'mole') {
    overlay = `${Array.from({ length: 12 }, (_, i) => {
      const rand = rng(`mole-${i}`);
      return `<circle cx="${170 + rand() * 62}" cy="${136 + rand() * 58}" r="${7 + rand() * 6}" fill="${C.lavender}" stroke="${C.purple}" stroke-width="1.4"/>`;
    }).join('')}`;
  } else if (style === 'choriocarcinoma') {
    overlay = `${tumorCluster(200, 166, 26, 20, 14, 'chori', [C.coral, C.purple, C.red])}`;
  }
  return `
    <g>
      <path d="M96 146 C82 132 86 116 98 104 M98 104 L92 94 M98 104 L106 92 M96 146 L88 154 M96 146 L104 156" fill="none" stroke="${C.coral}" stroke-width="2" opacity=".7"/>
      <path d="M304 146 C318 132 314 116 302 104 M302 104 L308 94 M302 104 L294 92 M304 146 L312 154 M304 146 L296 156" fill="none" stroke="${C.coral}" stroke-width="2" opacity=".7"/>
      <path d="M154 122 C176 104 224 104 246 122 C260 150 246 184 220 202 L220 220 L180 220 L180 202 C154 184 140 150 154 122Z" fill="#f2c8c4" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M160 126 C128 110 104 122 96 146 M240 126 C272 110 296 122 304 146" fill="none" stroke="${C.teal}" stroke-width="4" opacity=".55"/>
      <path d="M182 202 L180 246 L220 246 L218 202" fill="none" stroke="${C.rose}" stroke-width="8" opacity=".55"/>
      ${overlay}
      <text x="200" y="278" font-size="11" fill="${C.softInk}" text-anchor="middle">子宫 / 宫颈</text>
    </g>`;
}

function drawProstate(style, accent) {
  return `
    <g>
      <path d="M150 126 C176 102 238 108 250 142 C260 172 242 204 216 212 C188 218 160 198 154 168Z" fill="#f1c7c0" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M202 212 L202 250" fill="none" stroke="${C.softInk}" stroke-width="7"/>
      ${tumorCluster(206, 238, 34, 20, 14, 'prostate', [C.purple, C.coral])}
      <path d="M144 126 C166 108 232 112 252 142" fill="none" stroke="${C.blue}" stroke-width="3" opacity=".45"/>
    </g>`;
}

function drawTeratoma(style, accent) {
  return `
    <g>
      <ellipse cx="204" cy="180" rx="92" ry="74" fill="#f4e8de" stroke="${C.softInk}" stroke-width="2"/>
      <ellipse cx="204" cy="180" rx="78" ry="60" fill="${C.cream}" opacity=".6"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const rand = rng(`tera-${i}`);
        return `<path d="M${154 + rand() * 92} ${140 + rand() * 58} C${170 + rand() * 70} ${130 + rand() * 50} ${190 + rand() * 68} ${180 + rand() * 44} ${206 + rand() * 44} ${172 + rand() * 48}" fill="none" stroke="${C.brown}" stroke-width="2"/>`;
      }).join('')}
      ${[0, 1, 2].map((i) => `<circle cx="${174 + i * 28}" cy="${206 + (i % 2) * 9}" r="9" fill="${C.white}" stroke="${C.softInk}" stroke-width="1.5"/>`).join('')}
    </g>`;
}

function drawThyroid(style, accent) {
  let overlay = '';
  if (style === 'goiter') {
    overlay = `<path d="M130 154 C104 174 108 222 142 238 C166 248 176 214 168 186 C162 164 146 150 130 154Z" fill="${C.pink}" stroke="${C.coral}" stroke-width="2"/>
      <path d="M278 154 C304 174 300 222 266 238 C242 248 232 214 240 186 C246 164 262 150 278 154Z" fill="${C.pink}" stroke="${C.coral}" stroke-width="2"/>`;
  } else if (style === 'cancer' || style === 'medullary') {
    overlay = `${tumorCluster(238, 204, 28, 18, 12, 'thyroid', [C.purple, C.coral, C.gold])}
      ${style === 'medullary' ? `<text x="296" y="238" font-size="12" fill="${C.gold}" text-anchor="middle">降钙素↑</text>` : ''}`;
  } else if (style === 'myxedema') {
    overlay = `<path d="M114 116 C134 98 260 98 288 122 C306 152 288 184 254 196 C216 210 174 206 138 188 C110 172 100 136 114 116Z" fill="${C.cream}" opacity=".6"/>`;
  }
  return `
    <g>
      <path d="M190 92 L190 154 M210 92 L210 154" fill="none" stroke="${C.softInk}" stroke-width="7"/>
      <path d="M184 146 C154 134 132 156 136 184 C140 214 164 222 184 208 C190 196 190 160 184 146Z" fill="${C.coral}" opacity=".55"/>
      <path d="M216 146 C246 134 268 156 264 184 C260 214 236 222 216 208 C210 196 210 160 216 146Z" fill="${C.coral}" opacity=".55"/>
      ${overlay}
    </g>`;
}

function drawPancreas(style, accent) {
  let overlay = '';
  if (style === 'diabetes') {
    overlay = `<path d="M154 212 C188 224 238 224 270 210" fill="none" stroke="${C.blue}" stroke-width="4" stroke-dasharray="8 5"/>
      ${[0, 1, 2, 3, 4].map((i) => dot(168 + i * 24, 212 + (i % 2) * 8, 5, C.red, 0.7)).join('')}`;
  } else if (style === 'iddm') {
    overlay = `<path d="M158 176 C184 186 226 186 252 174" fill="none" stroke="${C.red}" stroke-width="10" opacity=".45"/>
      <text x="290" y="220" font-size="12" fill="${C.red}" text-anchor="middle">胰岛素↓</text>`;
  }
  return `
    <g>
      <path d="M98 168 C138 126 238 120 292 156 C320 176 298 210 268 214 C228 220 198 206 164 224 C128 244 98 226 92 198 C88 184 90 174 98 168Z" fill="#e8b0a8" stroke="${C.softInk}" stroke-width="2"/>
      ${[0, 1, 2, 3].map((i) => `<circle cx="${142 + i * 38}" cy="${180 + (i % 2) * 12}" r="8" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.3"/>`).join('')}
      ${overlay}
    </g>`;
}

function drawPituitary(style, accent) {
  return `
    <g>
      <path d="M112 114 C166 82 272 84 314 118 C342 142 330 176 300 192 C262 212 186 210 148 190 C108 168 92 142 112 114Z" fill="#e7d8e7" stroke="${C.softInk}" stroke-width="2" opacity=".55"/>
      <path d="M188 126 C186 150 200 164 228 164 C256 164 270 148 268 122" fill="none" stroke="${C.purple}" stroke-width="4"/>
      <circle cx="228" cy="172" r="20" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      ${style === 'acromegaly' ? `<path d="M282 228 C300 210 326 214 330 236 C334 258 308 270 290 256Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><text x="306" y="286" font-size="12" fill="${C.softInk}" text-anchor="middle">肢端肥大</text>` : ''}
    </g>`;
}

function drawBone(style, accent) {
  return `
    <g>
      <path d="M188 100 C174 114 174 136 188 150 L188 242 C174 256 174 280 188 292 C204 280 204 256 188 242 L188 150 C204 136 204 114 188 100Z" fill="${C.bone}" stroke="${C.softInk}" stroke-width="2"/>
      <ellipse cx="188" cy="196" rx="34" ry="18" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/>
      ${[0, 1, 2, 3].map((i) => `<circle cx="170 + i * 12" cy="${192 + (i % 2) * 8}" r="5" fill="${C.gold}" opacity=".55"/>`).join('')}
      ${style === 'renalOsteo' ? `<path d="M248 156 C282 142 314 160 312 194 C310 228 278 242 250 224" fill="none" stroke="${C.blue}" stroke-width="3" stroke-dasharray="8 5"/><text x="280" y="264" font-size="12" fill="${C.blue}" text-anchor="middle">钙磷/VitD</text>` : ''}
    </g>`;
}

function drawSkin(style, accent) {
  return `
    <g>
      <path d="M70 126 C150 114 264 126 332 118" fill="none" stroke="${C.softInk}" stroke-width="3"/>
      <path d="M70 126 L70 236 C158 246 258 232 332 238 L332 118" fill="none" stroke="${C.line}" stroke-width="1.2"/>
      <path d="M70 154 C152 144 262 156 332 146" fill="none" stroke="${C.rose}" stroke-width="18" opacity=".6"/>
      ${[0, 1, 2, 3, 4].map((i) => `<path d="M${170 + i * 22} ${196} C${176 + i * 22} 180 ${188 + i * 22} 216 ${196 + i * 22} 198" fill="none" stroke="${C.coral}" stroke-width="4"/>`).join('')}
      <path d="M208 166 C222 180 218 204 204 216" fill="none" stroke="${C.purple}" stroke-width="3"/>
      ${style === 'condyloma' ? `${[0, 1, 2, 3].map((i) => `<path d="M${190 + i * 18} 214 C${184 + i * 18} 196 ${196 + i * 18} 188 ${202 + i * 18} 206 C${208 + i * 18} 196 ${218 + i * 18} 202 ${216 + i * 18} 216" fill="${C.pink}" stroke="${C.purple}" stroke-width="2"/>`).join('')}<text x="278" y="230" font-size="11" fill="${C.purple}" text-anchor="middle">乳头状增生</text>` : ''}
    </g>`;
}

function drawPlacenta(style, accent) {
  return `
    <g>
      <ellipse cx="202" cy="180" rx="92" ry="72" fill="#f1c9c7" stroke="${C.softInk}" stroke-width="2" opacity=".7"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const x = 202 + Math.cos(a) * 56;
        const y = 180 + Math.sin(a) * 46;
        return `<path d="M202 180 C${(202 + x) / 2} ${y - 18} ${x} ${y - 24} ${x} ${y}" fill="none" stroke="${C.coral}" stroke-width="3" opacity=".8"/><circle cx="${x}" cy="${y}" r="7" fill="${C.cream}"/>`;
      }).join('')}
      ${style === 'choriocarcinoma' ? tumorCluster(202, 180, 44, 34, 18, 'chori2', [C.purple, C.coral, C.red]) : ''}
    </g>`;
}

function drawFluid(style, accent) {
  if (style === 'edema' || style === 'pitting' || style === 'hidden') {
    return `
    <g>
      <path d="M58 134 C110 120 164 148 218 132 C268 116 314 130 342 148" fill="none" stroke="${C.softInk}" stroke-width="35" stroke-linecap="round" opacity=".6"/>
      <path d="M58 134 C110 120 164 148 218 132 C268 116 314 130 342 148" fill="none" stroke="${C.rose}" stroke-width="25" stroke-linecap="round"/>
      <path d="M58 134 C110 120 164 148 218 132 C268 116 314 130 342 148" fill="none" stroke="${C.white}" stroke-width="16" stroke-linecap="round"/>
      ${[0, 1, 2, 3].map((i) => `<circle cx="${104 + i * 45}" cy="${130 + (i % 2) * 8}" r="5" fill="${C.red}"/>`).join('')}
      <path d="M60 182 C130 174 240 188 338 178" fill="none" stroke="${C.line}" stroke-width="2" stroke-dasharray="7 5"/>
      ${Array.from({ length: 12 }, (_, i) => {
        const rand = rng(`edema-${style}-${i}`);
        return `<circle cx="${80 + rand() * 244}" cy="${188 + rand() * 32}" r="${3 + rand() * 4}" fill="${C.sky}" opacity=".8"/>`;
      }).join('')}
      ${[0, 1, 2, 3].map((i) => `<circle cx="${108 + i * 65}" cy="244" r="26" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.4"/><circle cx="${108 + i * 65}" cy="244" r="10" fill="${C.purple}" opacity=".35"/>`).join('')}
      ${style === 'pitting' ? `<path d="M232 198 C252 194 264 214 252 230 C238 242 218 228 220 210Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/><text x="298" y="228" font-size="12" fill="${C.gold}" text-anchor="middle">按压凹陷</text>` : ''}
      ${style === 'hidden' ? `<text x="296" y="218" font-size="12" fill="${C.softInk}" text-anchor="middle">体重↑</text>` : ''}
    </g>`;
  }

  if (style === 'lowK' || style === 'highK') {
    const high = style === 'highK';
    return `
    <g>
      <ellipse cx="190" cy="184" rx="72" ry="54" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      <ellipse cx="190" cy="184" rx="42" ry="28" fill="${C.rose}" opacity=".55"/>
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<circle cx="${150 + (i % 4) * 22}" cy="${164 + Math.floor(i / 4) * 24}" r="4" fill="${high ? C.red : C.teal}" opacity=".7"/>`).join('')}
      <path d="M282 132 L282 240 M282 160 L310 160 L310 180 L334 180 L334 200 L310 200 L310 224 L282 224" fill="none" stroke="${C.softInk}" stroke-width="2"/>
      <text x="190" y="268" font-size="15" font-weight="700" fill="${high ? C.red : C.teal}" text-anchor="middle">K⁺ ${high ? '↑' : '↓'}</text>
      ${high ? `<path d="M238 252 C252 260 262 258 268 250" fill="none" stroke="${C.red}" stroke-width="2"/>` : `<path d="M238 252 C252 246 266 256 274 264" fill="none" stroke="${C.teal}" stroke-width="2"/>`}
    </g>`;
  }

  if (style === 'lowNa' || style === 'highNa' || style === 'waterTox' || style === 'isotonic') {
    const swollen = style === 'lowNa' || style === 'waterTox';
    const shrunken = style === 'highNa';
    return `
    <g>
      <path d="M70 154 C100 128 138 170 168 148 C198 126 236 166 264 148 C290 130 318 146 334 164" fill="none" stroke="${C.line}" stroke-width="2" stroke-dasharray="7 5"/>
      <ellipse cx="202" cy="186" rx="${swollen ? 82 : shrunken ? 49 : 64}" ry="${swollen ? 68 : shrunken ? 43 : 54}" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      <ellipse cx="202" cy="186" rx="${swollen ? 54 : shrunken ? 29 : 40}" ry="${swollen ? 42 : shrunken ? 24 : 33}" fill="${C.rose}" opacity=".5"/>
      ${Array.from({ length: 10 }, (_, i) => {
        const rand = rng(`fluid-${style}-${i}`);
        return dot(142 + rand() * 118, 138 + rand() * 94, 2.5 + rand() * 3, C.teal, 0.55);
      }).join('')}
      ${swollen ? `<path d="M104 228 C146 254 262 252 300 224" fill="none" stroke="${C.teal}" stroke-width="3" stroke-dasharray="7 5"/>` : ''}
      ${shrunken ? `${arrow(150, 120, 178, 136, C.red, 2.5)}${arrow(254, 120, 226, 136, C.red, 2.5)}` : ''}
      <text x="202" y="288" font-size="13" fill="${swollen ? C.teal : shrunken ? C.red : C.blue}" text-anchor="middle">${swollen ? '细胞肿胀 · 水潴留' : shrunken ? '细胞脱水' : '水钠等比丢失'}</text>
    </g>`;
  }

  return drawVessel('normal', accent);
}

function drawAcidBase(style, accent) {
  let value = '7.35–7.45';
  let side = '';
  if (style === 'metAcid' || style === 'anionGap') {
    value = 'pH ↓';
    side = `<path d="M246 98 C278 130 278 194 246 224" fill="none" stroke="${C.red}" stroke-width="4"/><text x="292" y="170" font-size="12" fill="${C.red}" text-anchor="middle">HCO₃⁻↓</text>`;
  } else if (style === 'respAcid') {
    value = 'pH ↓';
    side = `<text x="292" y="170" font-size="13" fill="${C.red}" text-anchor="middle">PaCO₂↑</text>`;
  } else if (style === 'metAlk') {
    value = 'pH ↑';
    side = `<text x="292" y="170" font-size="13" fill="${C.blue}" text-anchor="middle">HCO₃⁻↑</text>`;
  } else if (style === 'respAlk') {
    value = 'pH ↑';
    side = `<text x="292" y="170" font-size="13" fill="${C.blue}" text-anchor="middle">PaCO₂↓</text>`;
  } else if (style === 'type1' || style === 'type2') {
    value = style === 'type1' ? 'O₂↓' : 'O₂↓ CO₂↑';
    side = `<text x="286" y="170" font-size="12" fill="${C.blue}" text-anchor="middle">血气</text>`;
  }
  return `
    <g>
      <rect x="150" y="88" width="32" height="188" rx="16" fill="${C.white}" stroke="${C.line}" stroke-width="2"/>
      <rect x="156" y="162" width="20" height="46" fill="${C.teal}" opacity=".55"/>
      ${[0, 1, 2, 3, 4].map((i) => `<line x1="150" y1="${108 + i * 30}" x2="158" y2="${108 + i * 30}" stroke="${C.line}" stroke-width="2"/>`).join('')}
      <text x="166" y="146" font-size="18" font-weight="700" fill="${C.ink}">${value}</text>
      ${side}
      ${style === 'anionGap' ? `<path d="M108 232 L108 132 L152 132" fill="none" stroke="${C.red}" stroke-width="4"/><text x="94" y="252" font-size="12" fill="${C.red}" text-anchor="middle">AG↑</text>` : ''}
    </g>`;
}

function drawThermometer(style, accent) {
  const fill = style === 'dehydration' ? C.coral : style === 'overheated' ? C.red : C.gold;
  return `
    <g>
      <path d="M198 96 C194 96 190 102 190 108 L190 236 C174 246 172 270 188 282 C204 294 222 286 222 266 C222 252 212 244 202 238 L202 108 C202 100 202 96 198 96Z" fill="${C.white}" stroke="${C.softInk}" stroke-width="2"/>
      <rect x="194" y="${style === 'overheated' ? 122 : style === 'setpoint' ? 142 : 156}" width="8" height="${style === 'overheated' ? 118 : 94}" fill="${fill}" opacity=".7"/>
      <circle cx="198" cy="258" r="15" fill="${fill}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M246 124 C272 110 296 122 300 148 C306 178 280 196 254 186" fill="${style === 'setpoint' ? C.sky : C.cream}" stroke="${C.blue}" stroke-width="1.5"/>
      <text x="276" y="160" font-size="12" fill="${C.blue}" text-anchor="middle">${style === 'overheated' ? '调定点正常' : style === 'setpoint' ? '调定点上移' : '体温↑'}</text>
      ${style === 'dehydration' ? `<path d="M112 238 C134 224 138 202 124 190 C112 180 94 190 94 206 C94 222 104 232 112 238Z" fill="${C.sky}" opacity=".6"/>` : ''}
    </g>`;
}

function drawOxygen(style, accent) {
  const stationLabel = (x, text, ok) => `
    <rect x="${x - 30}" y="262" width="60" height="20" rx="10" fill="${ok ? C.mint : C.pink}" opacity=".7"/>
    <text x="${x}" y="276" font-size="10" fill="${ok ? C.teal : C.red}" text-anchor="middle">${text}</text>`;

  const lungs = `
    <g transform="translate(38 34) scale(.58)">
      <path d="M104 64 L104 118" stroke="${C.softInk}" stroke-width="10" fill="none"/>
      <path d="M100 112 C72 96 44 100 34 126 C22 154 24 190 38 214 C54 240 88 244 100 230Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M108 112 C136 94 164 100 174 126 C186 154 184 190 170 214 C154 240 120 244 108 230Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M104 122 L80 104 M108 122 L132 104" stroke="${C.blue}" stroke-width="4" fill="none" opacity=".6"/>
    </g>`;
  const blood = `
    <g>
      <path d="M154 152 C186 128 224 176 258 148" fill="none" stroke="${C.rose}" stroke-width="18" opacity=".6"/>
      ${[0, 1, 2].map((i) => rbc(174 + i * 28, 160 + (i % 2) * 10, 7)).join('')}
      ${style === 'blood' || style === 'cyanosis' || style === 'methemoglobin' ? `<text x="206" y="128" font-size="13" fill="${C.red}" text-anchor="middle">${style === 'methemoglobin' ? '高铁Hb' : style === 'cyanosis' ? '还原Hb↑' : 'Hb↓'}</text>` : ''}
    </g>`;
  const tissue = `
    <g>
      <path d="M286 132 C264 154 264 186 286 206 C310 224 336 208 338 180 C340 150 314 128 286 132Z" fill="${C.sky}" stroke="${C.blue}" stroke-width="2"/>
      ${style === 'tissue' ? `<path d="M292 164 C306 148 322 154 326 172 C330 192 310 202 298 190" fill="none" stroke="${C.red}" stroke-width="3" stroke-dasharray="6 4"/>` : `<path d="M296 168 C310 156 324 166 324 182 C324 198 308 202 298 192" fill="none" stroke="${C.teal}" stroke-width="3"/>`}
      <text x="310" y="226" font-size="11" fill="${C.softInk}" text-anchor="middle">组织细胞</text>
    </g>`;
  let arrows = `${arrow(118, 150, 154, 150, C.teal, 3)}${arrow(258, 154, 286, 154, C.teal, 3)}`;
  if (style === 'circulatory') {
    arrows = `${arrow(118, 150, 154, 150, C.teal, 3)}${arrow(258, 154, 286, 154, C.red, 3)}<path d="M170 112 C220 88 286 110 310 132" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="7 5"/><text x="240" y="96" font-size="12" fill="${C.red}" text-anchor="middle">灌注↓</text>`;
  } else if (style === 'hypotonic') {
    arrows = `${arrow(118, 152, 148, 152, C.red, 3)}<text x="128" y="138" font-size="11" fill="${C.red}" text-anchor="middle">PaO₂↓</text>`;
  } else if (style === 'cyanosis') {
    arrows = `${arrow(118, 150, 154, 150, C.teal, 3)}${arrow(258, 154, 286, 154, C.blue, 3)}<path d="M268 110 C296 118 314 132 320 150" fill="none" stroke="${C.blue}" stroke-width="2" stroke-dasharray="7 5"/>`;
  }
  return `
    <g>
      ${lungs}${blood}${tissue}${arrows}
      ${stationLabel(96, '肺通气', style !== 'hypotonic')}
      ${stationLabel(206, '血液携氧', style !== 'blood' && style !== 'cyanosis' && style !== 'methemoglobin')}
      ${stationLabel(310, '组织利用', style !== 'tissue' && style !== 'circulatory')}
    </g>`;
}

function drawStress(style, accent) {
  let organs = '';
  if (style === 'ulcer') {
    organs = `<path d="M214 184 C242 168 268 190 258 218 C248 242 218 236 212 214Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><ellipse cx="235" cy="202" rx="9" ry="6" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.5"/>`;
  } else if (style === 'acutePhase') {
    organs = `<path d="M150 168 C180 148 226 154 232 184 C238 216 194 232 162 214 C140 202 136 180 150 168Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><text x="190" y="228" font-size="12" fill="${C.red}" text-anchor="middle">肝脏合成↑</text>`;
  } else if (style === 'hsp') {
    organs = `<path d="M174 150 C158 170 164 204 190 218 C216 232 240 216 244 190 C248 164 218 142 194 146Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><path d="M186 178 C200 164 218 168 224 184 C230 200 212 214 198 202" fill="none" stroke="${C.teal}" stroke-width="3"/>`;
  } else if (style === 'ptsd') {
    organs = `<path d="M188 118 C158 104 128 130 136 162 C142 190 168 210 190 224 C214 208 238 188 244 160 C250 128 218 104 188 118Z" fill="${C.lavender}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M168 154 C180 144 192 160 204 150 M158 180 C174 170 188 186 202 176" fill="none" stroke="${C.purple}" stroke-width="2" opacity=".45"/>
      <circle cx="252" cy="196" r="24" fill="${C.white}" stroke="${C.blue}" stroke-width="1.8"/>
      <path d="M252 184 L252 198 L262 204" fill="none" stroke="${C.blue}" stroke-width="2"/>
      <text x="252" y="234" font-size="10" fill="${C.blue}" text-anchor="middle">延迟</text>`;
  }
  return `
    <g>
      <ellipse cx="136" cy="126" rx="38" ry="28" fill="${C.lavender}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M164 140 C192 158 196 186 214 202" fill="none" stroke="${C.coral}" stroke-width="4" stroke-dasharray="8 5"/>
      <path d="M164 146 C182 168 160 196 158 220" fill="none" stroke="${C.blue}" stroke-width="3" stroke-dasharray="7 5"/>
      ${organs}
      ${style === 'stressor' ? `<path d="M92 94 L120 122 L100 128 L136 162" fill="none" stroke="${C.red}" stroke-width="4"/>` : ''}
    </g>`;
}

function drawIschemia(style, accent) {
  const burst = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<line x1="${232 + Math.cos(a) * 38}" y1="${168 + Math.sin(a) * 30}" x2="${232 + Math.cos(a) * 57}" y2="${168 + Math.sin(a) * 46}" stroke="${i % 2 ? C.red : C.gold}" stroke-width="3"/>`;
  }).join('');
  return `
    <g>
      <path d="M150 146 C160 118 206 110 228 132 C250 154 270 160 284 180 C304 210 278 240 250 238 C214 236 190 216 174 192 C158 168 142 164 150 146Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M136 130 C146 108 172 100 194 112 C210 120 218 132 224 148" fill="none" stroke="${C.blue}" stroke-width="5"/>
      <path d="M152 126 L184 158" stroke="${C.softInk}" stroke-width="5"/>
      <circle cx="148" cy="122" r="8" fill="${C.gold}"/><circle cx="184" cy="158" r="8" fill="${C.gold}"/>
      ${style === 'calcium' ? `<text x="238" y="170" font-size="24" font-weight="700" fill="${C.red}" text-anchor="middle">Ca²⁺↑</text>` : ''}
      ${style === 'noReflow' ? `<path d="M244 224 C264 250 296 254 318 236" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="5 5"/>
        ${[0, 1, 2].map((i) => `<circle cx="${268 + i * 16}" cy="${244 + i * 3}" r="6" fill="${C.brown}" opacity=".65"/><path d="M${262 + i * 16} ${240 + i * 3} l12 8" stroke="${C.red}" stroke-width="2"/>`).join('')}
        <text x="294" y="278" font-size="11" fill="${C.red}" text-anchor="middle">微血管无血流</text>` : ''}
      ${style === 'oxygenRadical' ? `${burst}<text x="238" y="170" font-size="14" font-weight="700" fill="${C.red}" text-anchor="middle">O₂•−</text>` : ''}
      ${style === 'arrhythmia' ? `<path d="M120 254 L152 254 L162 230 L174 278 L188 246 L202 264 L218 232 L234 276 L248 250 L286 250" fill="none" stroke="${C.red}" stroke-width="3"/>
        <text x="206" y="292" font-size="11" fill="${C.red}" text-anchor="middle">再灌注心律失常</text>` : ''}
      ${style === 'injury' || style === 'radical' ? burst : ''}
    </g>`;
}

function drawCirculation(style, accent) {
  const body = `
    <g>
      <circle cx="198" cy="92" r="22" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.5"/>
      <path d="M166 120 C184 110 210 110 230 120 L246 188 C248 210 236 228 218 234 L216 280 L198 302 L188 280 L184 236 C164 226 150 208 152 186Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.5" opacity=".55"/>
      <path d="M152 186 C136 198 128 226 130 256 M246 188 C262 202 270 228 266 256" fill="none" stroke="${C.softInk}" stroke-width="9" opacity=".35"/>
      <path d="M186 236 L170 296 M216 236 L230 296" fill="none" stroke="${C.softInk}" stroke-width="9" opacity=".35"/>
    </g>`;
  const heart = `<path d="M200 146 C190 132 168 138 166 156 C164 178 184 196 200 210 C218 196 236 178 234 156 C232 138 210 132 200 146Z" fill="${C.rose}" stroke="${C.softInk}" stroke-width="1.8"/>`;
  const pipes = `
    <path d="M172 162 C142 172 128 204 130 238" fill="none" stroke="${C.coral}" stroke-width="5" opacity=".55"/>
    <path d="M228 160 C260 172 272 206 268 240" fill="none" stroke="${C.blue}" stroke-width="5" opacity=".45"/>
    <circle cx="130" cy="246" r="8" fill="${C.sky}" stroke="${C.blue}" stroke-width="1.2"/>
    <circle cx="268" cy="246" r="8" fill="${C.sky}" stroke="${C.blue}" stroke-width="1.2"/>`;
  let overlay = '';
  if (style === 'vasogenic') {
    overlay = `<path d="M120 154 C102 172 102 198 120 214" fill="none" stroke="${C.red}" stroke-width="10" opacity=".45"/>
      <path d="M276 154 C294 172 294 198 276 214" fill="none" stroke="${C.red}" stroke-width="10" opacity=".45"/>
      <text x="104" y="132" font-size="12" fill="${C.red}" text-anchor="middle">血管扩张</text>`;
  } else if (style === 'cardiogenic') {
    overlay = `<path d="M166 160 C150 150 138 152 132 166" fill="none" stroke="${C.red}" stroke-width="5"/>
      ${arrow(132, 166, 116, 190, C.red, 2.5)}<text x="106" y="212" font-size="11" fill="${C.red}" text-anchor="middle">泵衰竭</text>`;
  } else if (style === 'lowOutput') {
    overlay = `${[0, 1, 2].map((i) => `<path d="M262 ${180 + i * 26} C278 ${184 + i * 26} 288 ${196 + i * 26} 290 ${210 + i * 26}" fill="none" stroke="${C.blue}" stroke-width="3"/>`).join('')}<text x="296" y="156" font-size="11" fill="${C.blue}" text-anchor="middle">外周阻力↑</text>`;
  } else if (style === 'highOutput') {
    overlay = `${[0, 1, 2].map((i) => arrow(244 + i * 6, 128 + i * 18, 276 + i * 5, 112 + i * 16, C.red, 2.4)).join('')}<text x="294" y="98" font-size="11" fill="${C.red}" text-anchor="middle">高动力</text>`;
  } else if (style === 'autotransfusion') {
    overlay = `<path d="M126 220 C108 190 118 158 144 144" fill="none" stroke="${C.teal}" stroke-width="3" stroke-dasharray="7 5"/>
      <text x="106" y="248" font-size="11" fill="${C.teal}" text-anchor="middle">储血</text>`;
  } else if (style === 'autotransfusionFluid') {
    overlay = `${[0, 1, 2, 3, 4].map((i) => dot(118 + i * 10, 228 + (i % 2) * 9, 4, C.sky, 0.85)).join('')}<text x="124" y="264" font-size="11" fill="${C.blue}" text-anchor="middle">组织液入血</text>`;
  } else if (style === 'hypovolemic') {
    overlay = `<path d="M280 164 C302 184 304 218 286 238" fill="none" stroke="${C.red}" stroke-width="4"/>
      <text x="306" y="254" font-size="11" fill="${C.red}" text-anchor="middle">容量↓</text>`;
  } else if (style === 'shockKidney') {
    overlay = `<path d="M188 238 C178 252 184 266 198 268 C210 270 216 258 210 246" fill="none" stroke="${C.red}" stroke-width="2.5"/><text x="166" y="286" font-size="11" fill="${C.red}" text-anchor="middle">肾灌注↓</text>`;
  } else if (style === 'shockLung') {
    overlay = `<path d="M154 136 C142 148 144 164 156 170 M244 136 C256 148 254 164 242 170" fill="none" stroke="${C.red}" stroke-width="5" opacity=".55"/><text x="198" y="126" font-size="11" fill="${C.red}" text-anchor="middle">肺泡损伤</text>`;
  } else if (style === 'septic') {
    overlay = `${[0, 1, 2, 3].map((i) => `<circle cx="${132 + i * 45}" cy="${270 + (i % 2) * 8}" r="5" fill="${C.purple}"/>`).join('')}<text x="258" y="286" font-size="11" fill="${C.red}" text-anchor="middle">感染灶</text>`;
  } else if (style === 'shock') {
    overlay = `<text x="104" y="104" font-size="12" fill="${C.red}" text-anchor="middle">有效循环↓</text>${arrow(132, 114, 118, 144, C.red, 2.5)}`;
  }
  return `<g>${body}${pipes}${heart}${overlay}</g>`;
}

function drawCoag(style, accent) {
  const d = 'M54 190 C122 144 168 226 226 194 C280 166 312 132 352 166';
  const mesh = `${Array.from({ length: 8 }, (_, i) => {
    const x = 150 + i * 22;
    return `<line x1="${x}" y1="150" x2="${x - 18}" y2="236" stroke="${C.gold}" stroke-width="2.2"/><line x1="${x - 24}" y1="150" x2="${x}" y2="236" stroke="${C.gold}" stroke-width="2.2"/>`;
  }).join('')}`;
  return `
    <g>
      ${drawVesselTube(d, { wall: C.rose, width: 42 })}
      ${[0, 1, 2, 3, 4, 5].map((i) => rbc(96 + i * 38, 174 + (i % 3) * 12, 6)).join('')}
      ${style === 'dic' || style === 'dDimer' ? `<g opacity=".65">${mesh}</g>${[0, 1, 2].map((i) => `<path d="M${194 + i * 24} 156 l16 18 l-16 16" fill="none" stroke="${C.red}" stroke-width="3"/>`).join('')}` : ''}
      ${style === 'schistocyte' ? `${[0, 1, 2, 3].map((i) => `<path d="M${160 + i * 36} 186 l16 -10 l-8 16 l14 4 l-18 6" fill="none" stroke="${C.red}" stroke-width="3"/>`).join('')}` : ''}
      ${style === 'mah' ? `<path d="M226 156 L226 226" stroke="${C.gold}" stroke-width="2"/><path d="M210 190 C226 180 238 202 252 190" fill="none" stroke="${C.gold}" stroke-width="2"/>` : ''}
      ${style === 'p3' ? `<path d="M164 128 C196 126 214 146 212 174 L208 242 L176 246 L180 174 C182 146 148 132 164 128Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/><path d="M178 214 C190 202 206 206 210 220" fill="none" stroke="${C.teal}" stroke-width="3"/>` : ''}
    </g>`;
}

function drawNetwork(style, accent) {
  const nodes = [
    [126, 148, C.blue, '心'],
    [198, 118, C.teal, '肺'],
    [270, 146, C.gold, '肝'],
    [276, 218, C.purple, '肾'],
    [196, 250, C.red, '脑'],
    [124, 222, C.rose, '肠'],
  ];
  if (style === 'mods') {
    return `<g>${nodes.map(([x, y, color, label]) => `<circle cx="${x}" cy="${y}" r="26" fill="${color}" opacity=".32"/><circle cx="${x}" cy="${y}" r="18" fill="${C.white}" stroke="${color}" stroke-width="1.5"/><text x="${x}" y="${y + 5}" font-size="12" fill="${color}" text-anchor="middle">${label}</text>`).join('')}${nodes.map(([x, y], i) => i < nodes.length - 1 ? `<line x1="${x}" y1="${y}" x2="${nodes[i + 1][0]}" y2="${nodes[i + 1][1]}" stroke="${C.softInk}" stroke-width="2" opacity=".4"/>` : '').join('')}</g>`;
  }
  if (style === 'hepatorenal') {
    return `<g><path d="M118 168 C140 136 198 130 224 158 C248 184 228 224 192 230 C158 236 126 210 118 168Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><path d="M264 152 C238 142 212 168 212 204 C212 240 238 262 270 250 C288 232 292 200 288 184Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><path d="M226 180 C244 184 256 186 266 188" fill="none" stroke="${C.red}" stroke-width="4" stroke-dasharray="6 5"/></g>`;
  }
  if (style === 'mars') {
    return `<g><path d="M112 148 C136 104 198 98 226 136 C254 96 310 118 304 164 C344 190 326 242 286 248 C256 292 194 286 172 248 C126 246 92 208 110 178Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/><path d="M198 174 C216 152 252 158 260 184 C268 212 230 226 212 204" fill="none" stroke="${C.red}" stroke-width="2.5"/></g>`;
  }
  if (style === 'shared') {
    return `<g>${nodes.map(([x, y, color, label], i) => `<circle cx="${x}" cy="${y}" r="23" fill="${C.white}" stroke="${color}" stroke-width="2"/><text x="${x}" y="${y + 5}" font-size="11" fill="${color}" text-anchor="middle">${label}</text>${i < 5 ? `<line x1="${x}" y1="${y}" x2="${nodes[i + 1][0]}" y2="${nodes[i + 1][1]}" stroke="${C.line}" stroke-width="1.5" opacity=".6"/>` : ''}`).join('')}<circle cx="198" cy="184" r="20" fill="${accent}" opacity=".7"/><text x="198" y="189" font-size="11" fill="${C.white}" text-anchor="middle">共同</text></g>`;
  }
  return `<g>${nodes.map(([x, y, color, label]) => `<circle cx="${x}" cy="${y}" r="21" fill="${color}" opacity=".28"/><text x="${x}" y="${y + 5}" font-size="11" fill="${C.softInk}" text-anchor="middle">${label}</text>`).join('')}</g>`;
}

function drawMicroscope(style, accent) {
  return `
    <g>
      <path d="M168 248 L248 248 L254 268 L162 268Z" fill="${C.bone}" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M190 248 L186 192 C184 170 198 162 214 164 L240 170" fill="none" stroke="${C.blue}" stroke-width="16" stroke-linecap="round"/>
      <path d="M206 186 L242 128 C250 114 270 122 268 138 L232 194" fill="${C.lavender}" stroke="${C.softInk}" stroke-width="3"/>
      <circle cx="238" cy="126" r="14" fill="${C.white}" stroke="${C.softInk}" stroke-width="2"/>
      <rect x="140" y="218" width="44" height="10" rx="3" fill="${C.sky}" stroke="${C.blue}" stroke-width="1.5"/>
      <circle cx="160" cy="224" r="3" fill="${C.purple}"/>
      ${style === 'animal' ? `<path d="M282 218 C302 204 330 212 332 234 C334 258 306 264 286 254 C276 246 274 226 282 218Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.8"/><circle cx="302" cy="206" r="9" fill="${C.pink}" stroke="${C.softInk}" stroke-width="1.2"/><path d="M332 238 C350 242 350 256 338 260" fill="none" stroke="${C.softInk}" stroke-width="2"/>` : ''}
      ${style === 'diagnosis' ? `<path d="M132 116 C154 104 176 118 176 140 C176 162 154 174 134 164Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/><text x="154" y="146" font-size="13" fill="${C.gold}" text-anchor="middle">活检</text>` : ''}
    </g>`;
}

function drawBalance(style, accent) {
  if (style === 'continuum') {
    return `<g><path d="M88 206 C152 158 252 156 316 200" fill="none" stroke="${C.line}" stroke-width="8"/><circle cx="194" cy="184" r="12" fill="${C.gold}"/><text x="110" y="238" font-size="13" fill="${C.teal}" text-anchor="middle">健康</text><text x="294" y="238" font-size="13" fill="${C.red}" text-anchor="middle">疾病</text></g>`;
  }
  const tilt = style === 'disease' ? -7 : 0;
  return `
    <g transform="rotate(${tilt} 200 180)">
      <line x1="200" y1="100" x2="200" y2="252" stroke="${C.softInk}" stroke-width="4"/>
      <path d="M104 128 L296 128" stroke="${C.softInk}" stroke-width="4"/>
      <path d="M104 128 L80 196 L128 196" fill="none" stroke="${C.blue}" stroke-width="2"/>
      <path d="M296 128 L272 196 L320 196" fill="none" stroke="${C.red}" stroke-width="2"/>
      <circle cx="80" cy="196" r="18" fill="${C.sky}" stroke="${C.blue}" stroke-width="1.5"/>
      <circle cx="320" cy="196" r="18" fill="${C.pink}" stroke="${C.red}" stroke-width="1.5"/>
      <text x="80" y="202" font-size="12" fill="${C.blue}" text-anchor="middle">稳态</text>
      <text x="320" y="202" font-size="12" fill="${C.red}" text-anchor="middle">紊乱</text>
      <circle cx="200" cy="128" r="10" fill="${C.gold}"/>
    </g>`;
}

function drawGear(style, accent) {
  const gear = (x, y, r, color) => {
    let teeth = '';
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      teeth += `<rect x="${x + Math.cos(a) * r - 4}" y="${y + Math.sin(a) * r - 4}" width="8" height="8" fill="${color}" transform="rotate(${(a * 180) / Math.PI} ${x + Math.cos(a) * r} ${y + Math.sin(a) * r})"/>`;
    }
    return `${teeth}<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" opacity=".45"/><circle cx="${x}" cy="${y}" r="${r * 0.45}" fill="${C.white}"/>`;
  };
  return `<g>${gear(160, 150, 38, C.blue)}${gear(244, 190, 31, C.teal)}${gear(146, 224, 25, C.gold)}<path d="M198 128 L198 112 C198 94 220 94 220 112" fill="none" stroke="${C.red}" stroke-width="3"/><text x="250" y="132" font-size="12" fill="${C.red}" text-anchor="middle">条件</text></g>`;
}

function drawMatch(style, accent) {
  return `<g><rect x="186" y="158" width="18" height="112" rx="8" fill="${C.bone}" stroke="${C.softInk}" stroke-width="1.5"/><path d="M174 106 C186 82 210 90 214 112 C218 138 198 152 186 126 C180 114 176 110 174 106Z" fill="${C.coral}" opacity=".75"/><path d="M190 154 C210 150 220 168 210 182" fill="none" stroke="${C.red}" stroke-width="2.5"/>${arrow(238, 158, 276, 126, C.red, 2.5)}<text x="292" y="184" font-size="12" fill="${C.red}" text-anchor="middle">加强病因</text></g>`;
}

function drawWarning(style, accent) {
  return `<g><path d="M202 106 L296 250 L108 250Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="3"/><text x="202" y="226" font-size="42" font-weight="700" fill="${C.gold}" text-anchor="middle">!</text><path d="M92 150 C128 132 156 146 172 170" fill="none" stroke="${C.red}" stroke-width="2.5" stroke-dasharray="7 5"/><text x="294" y="132" font-size="12" fill="${C.red}" text-anchor="middle">危险因素</text></g>`;
}

function drawFever(style, accent) {
  const setpoint = style === 'setpoint';
  const overheated = style === 'overheated';
  return `
    <g>
      <path d="M98 148 C96 104 128 82 164 96 C178 80 210 88 214 112 C224 116 226 138 214 150 C222 180 204 206 176 208 C158 226 126 218 120 198 C102 190 94 166 98 148Z" fill="#eadceb" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M150 128 C168 120 186 132 190 152 C196 176 178 192 158 186 C140 180 132 160 140 144" fill="none" stroke="${C.purple}" stroke-width="2" opacity=".4"/>
      <circle cx="162" cy="154" r="12" fill="${setpoint ? C.red : overheated ? C.gold : C.coral}" opacity=".8"/>
      <path d="M164 154 C172 136 186 134 196 142" fill="none" stroke="${C.red}" stroke-width="2.5" stroke-dasharray="5 4"/>
      <text x="160" y="236" font-size="12" fill="${C.softInk}" text-anchor="middle">体温调节中枢</text>

      <path d="M268 92 C264 92 260 98 260 104 L260 216 C246 224 244 246 258 258 C272 270 290 262 290 244 C290 232 280 224 276 218 L276 104 C276 96 272 92 268 92Z" fill="${C.white}" stroke="${C.softInk}" stroke-width="2"/>
      <rect x="264" y="${overheated ? 116 : setpoint ? 136 : 150}" width="8" height="${overheated ? 110 : 92}" fill="${overheated ? C.red : setpoint ? C.gold : C.coral}" opacity=".75"/>
      <circle cx="268" cy="238" r="14" fill="${overheated ? C.red : setpoint ? C.gold : C.coral}" stroke="${C.softInk}" stroke-width="1.6"/>
      ${[0, 1, 2, 3].map((i) => `<line x1="276" y1="${112 + i * 26}" x2="286" y2="${112 + i * 26}" stroke="${C.line}" stroke-width="1.5"/>`).join('')}

      <path d="M218 160 C236 154 244 154 252 158" fill="none" stroke="${setpoint ? C.red : C.blue}" stroke-width="3"/>
      ${arrow(224, 178, 252, 190, setpoint ? C.red : C.blue, 2.5)}
      <text x="312" y="154" font-size="13" fill="${setpoint ? C.red : C.blue}" text-anchor="middle">${overheated ? '调定点正常' : setpoint ? '调定点上移' : '产热↑ / 散热↓'}</text>
      <text x="312" y="178" font-size="11" fill="${C.softInk}" text-anchor="middle">${overheated ? '被动性体温↑' : setpoint ? '调节性体温↑' : '体温升高'}</text>
    </g>`;
}

function drawNasopharynx(style, accent) {
  return `
    <g>
      <path d="M198 82 C262 80 306 118 304 172 C302 214 292 246 286 272 L252 272 C246 238 232 220 214 208 C190 224 154 232 130 226 C120 218 120 204 126 190 L108 176 C100 170 104 162 112 158 L122 144 C126 116 160 98 198 82Z" fill="#f4d9d4" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M198 82 C270 84 306 126 300 180 C296 218 286 248 280 266" fill="none" stroke="${C.purple}" stroke-width="2" opacity=".35"/>
      <path d="M116 158 C142 148 172 152 196 164 L194 198 C168 202 140 196 124 186Z" fill="${C.sky}" stroke="${C.blue}" stroke-width="1.8" opacity=".75"/>
      <path d="M196 162 C224 152 248 166 252 190 C254 210 242 226 224 226 L210 204 L194 198Z" fill="${C.mint}" stroke="${C.teal}" stroke-width="1.8" opacity=".75"/>
      ${[0, 1, 2].map((i) => `<path d="M126 ${166 + i * 10} C148 ${160 + i * 10} 170 ${164 + i * 10} 190 ${172 + i * 10}" fill="none" stroke="${C.blue}" stroke-width="2" opacity=".45"/>`).join('')}
      ${tumorCluster(246, 188, 22, 18, 13, 'naso', [C.purple, C.coral, C.red])}
      <path d="M264 166 C282 158 294 168 298 182" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="282" y="154" font-size="10" fill="${C.red}" text-anchor="middle">鼻咽顶</text>
      <text x="176" y="286" font-size="11" fill="${C.softInk}" text-anchor="middle">鼻腔 / 鼻咽</text>
    </g>`;
}

function drawBladder(style, accent) {
  return `
    <g>
      <path d="M170 252 C148 220 154 174 178 158 C192 150 208 150 222 158 C246 174 252 220 230 252 C216 270 184 270 170 252Z" fill="#f3cdc6" stroke="${C.softInk}" stroke-width="2"/>
      <path d="M178 160 C168 140 166 122 172 108 M222 160 C232 140 234 122 228 108" fill="none" stroke="${C.teal}" stroke-width="4" opacity=".55"/>
      <path d="M188 254 L188 286 L212 286 L212 254" fill="none" stroke="${C.rose}" stroke-width="8" opacity=".55"/>
      ${tumorCluster(226, 206, 24, 18, 14, 'bladder', [C.purple, C.coral, C.red])}
      <path d="M204 188 C188 196 178 208 176 224" fill="none" stroke="${C.red}" stroke-width="2" stroke-dasharray="5 4"/>
      <text x="148" y="226" font-size="10" fill="${C.red}" text-anchor="middle">膀胱壁</text>
    </g>`;
}

function drawInfection(style, accent) {
  if (style === 'syphilis' || style === 'leptospirosis') {
    return `<g>${Array.from({ length: 7 }, (_, i) => {
      const rand = rng(`spiro-${i}`);
      return `<path d="M${110 + i * 30} 110 C${130 + i * 30} 130 ${120 + i * 30} 150 ${150 + i * 30} 170 C${170 + i * 30} 190 ${150 + i * 30} 210 ${176 + i * 30} 232 C${190 + i * 30} 248 ${180 + i * 30} 260 ${200 + i * 30} 270" fill="none" stroke="${i % 2 ? C.coral : C.red}" stroke-width="3.5" opacity=".75"/>`;
    }).join('')}<circle cx="294" cy="118" r="24" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/><text x="294" y="123" font-size="10" fill="${C.softInk}" text-anchor="middle">螺旋体</text></g>`;
  }
  const base = `
    <path d="M112 118 C154 92 270 96 300 132 C324 162 302 212 264 228 C224 244 154 234 132 206 C110 180 96 142 112 118Z" fill="${C.pink}" stroke="${C.softInk}" stroke-width="2"/>`;
  let lesion = '';
  if (style === 'caseous' || style === 'infiltrativeTb' || style === 'tuberculosis') {
    lesion = `<path d="M210 128 C254 114 302 148 292 190 C282 224 240 226 218 202 C200 180 194 146 210 128Z" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>${tumorCluster(254, 170, 26, 20, 11, 'caseous', [C.cream, C.gold, C.coral])}${style === 'infiltrativeTb' ? '<path d="M164 172 C188 184 204 206 208 230" fill="none" stroke="${C.coral}" stroke-width="5" opacity=".5"/>' : ''}`;
  } else if (style === 'gumma') {
    lesion = `<circle cx="248" cy="176" r="34" fill="${C.cream}" stroke="${C.gold}" stroke-width="2"/>${Array.from({ length: 8 }, (_, i) => dot(234 + (i % 4) * 10, 166 + Math.floor(i / 4) * 14, 3, C.brown, 0.45)).join('')}`;
  } else if (style === 'schistosomiasis') {
    lesion = `${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="${168 + i * 24}" cy="${170 + (i % 2) * 18}" rx="10" ry="6" fill="${C.cream}" stroke="${C.gold}" stroke-width="1.2"/>`).join('')}`;
  }
  return `<g>${base}${lesion}</g>`;
}

/* ---------- 每张卡的插画配置 ---------- */

const SPECS = {
  'kb-physio-001': ['network', 'shared', '共同通路', '多病共存'],
  'kb-physio-002': ['microscope', 'normal', '功能·代谢', '形态结构'],
  'kb-physio-003': ['microscope', 'animal', '动物复制', '研究手段'],
  'kb-physio-004': ['balance', 'disease', '稳态紊乱', '异常生命'],
  'kb-physio-005': ['warning', 'normal', '决定特异性', '必需因素'],
  'kb-physio-006': ['brain', 'flatline', '全脑死亡', '功能停止'],
  'kb-physio-007': ['balance', 'continuum', '健康↔疾病', '中间状态'],
  'kb-physio-008': ['gear', 'normal', '内外条件', '影响发生'],
  'kb-physio-009': ['match', 'normal', '加强病因', '促进发展'],
  'kb-physio-010': ['warning', 'normal', '促进发病', '特定疾病'],
  'kb-physio-011': ['fluid', 'lowNa', '失Na>失水', '细胞外液↓'],
  'kb-physio-012': ['fluid', 'waterTox', '水潴留', '低钠血症'],
  'kb-physio-013': ['fluid', 'highNa', '失水>失Na', '细胞内液↓'],
  'kb-physio-014': ['fluid', 'edema', '组织间隙', '液体积聚'],
  'kb-physio-015': ['fluid', 'pitting', '按压凹陷', '显性水肿'],
  'kb-physio-016': ['fluid', 'hidden', '凹陷不明显', '体重可增10%'],
  'kb-physio-017': ['fluid', 'lowK', '血钾<3.5', '肌无力'],
  'kb-physio-018': ['fluid', 'highK', '血钾>5.5', '心律失常'],
  'kb-physio-019': ['fluid', 'isotonic', '水钠等比', '血容量↓'],
  'kb-physio-020': ['thermometer', 'dehydration', '散热减少', '体温升高'],
  'kb-physio-021': ['acidbase', 'metAcid', 'HCO₃⁻↓', 'pH↓'],
  'kb-physio-022': ['acidbase', 'anionGap', 'AG↑', '血氯正常'],
  'kb-physio-023': ['acidbase', 'respAcid', 'PaCO₂↑', 'pH↓'],
  'kb-physio-024': ['acidbase', 'metAlk', 'HCO₃⁻↑', 'pH↑'],
  'kb-physio-025': ['acidbase', 'respAlk', 'PaCO₂↓', 'pH↑'],
  'kb-physio-026': ['fever', 'setpoint', '调定点上移', '调节性体温↑'],
  'kb-physio-027': ['fever', 'overheated', '调定点正常', '被动性体温↑'],
  'kb-physio-028': ['fever', 'activator', '激活产热细胞', '释放内生致热原'],
  'kb-physio-029': ['fever', 'endogenous', '内生致热原', '体温↑'],
  'kb-physio-030': ['fever', 'exogenous', '体外致热原', '感染/炎症'],
  'kb-physio-031': ['oxygen', 'general', '氧供不足', '利用障碍'],
  'kb-physio-032': ['oxygen', 'hypotonic', 'PaO₂↓', '氧饱和度↓'],
  'kb-physio-033': ['oxygen', 'blood', 'Hb↓/性质改变', '氧含量↓'],
  'kb-physio-034': ['oxygen', 'cyanosis', '还原Hb↑', '皮肤青紫'],
  'kb-physio-035': ['oxygen', 'circulatory', '灌注↓', '组织缺氧'],
  'kb-physio-036': ['oxygen', 'methemoglobin', '高铁Hb', '肠源性发绀'],
  'kb-physio-037': ['oxygen', 'tissue', '细胞利用氧↓', '线粒体障碍'],
  'kb-physio-038': ['stress', 'stressor', '强烈刺激', '应激反应'],
  'kb-physio-039': ['stress', 'normal', '稳态重建', '适应性变化'],
  'kb-physio-040': ['stress', 'ulcer', '胃黏膜糜烂', '浅溃疡/渗血'],
  'kb-physio-041': ['stress', 'acutePhase', '肝脏合成', '血浆蛋白↑'],
  'kb-physio-042': ['stress', 'hsp', '热休克蛋白', '细胞保护'],
  'kb-physio-043': ['stress', 'ptsd', '延迟出现', '精神障碍'],
  'kb-physio-044': ['ischemia', 'injury', '缺血后复灌', '损伤加重'],
  'kb-physio-045': ['ischemia', 'calcium', '细胞内Ca²⁺↑', '结构损伤'],
  'kb-physio-046': ['ischemia', 'radical', '不配对电子', '氧化损伤'],
  'kb-physio-047': ['ischemia', 'noReflow', '复灌无血流', '微血管阻塞'],
  'kb-physio-048': ['ischemia', 'oxygenRadical', '氧自由基', '再灌注爆发'],
  'kb-physio-049': ['ischemia', 'arrhythmia', '再灌注', '心律紊乱'],
  'kb-physio-050': ['circulation', 'shock', '有效循环↓', '组织灌注不足'],
  'kb-physio-051': ['circulation', 'cardiogenic', '心输出量↓', '泵衰竭'],
  'kb-physio-052': ['circulation', 'vasogenic', '血管扩张', '外周阻力↓'],
  'kb-physio-053': ['circulation', 'shockKidney', '肾灌注↓', '急性肾衰'],
  'kb-physio-054': ['circulation', 'shockLung', '肺泡损伤', 'ARDS'],
  'kb-physio-055': ['circulation', 'septic', '严重感染', '炎症风暴'],
  'kb-physio-056': ['circulation', 'highOutput', '高动力', '代谢↑'],
  'kb-physio-057': ['network', 'mods', '≥2个器官', '功能障碍'],
  'kb-physio-058': ['circulation', 'lowOutput', '心输出量↓', '外周阻力↑'],
  'kb-physio-059': ['circulation', 'autotransfusion', '储血器官收缩', '回心血量↑'],
  'kb-physio-060': ['circulation', 'autotransfusionFluid', '组织液入血', '自身输液'],
  'kb-physio-061': ['circulation', 'hypovolemic', '血容量↓', '失血/失液'],
  'kb-physio-062': ['coag', 'dic', '凝血激活', '微血栓'],
  'kb-physio-063': ['coag', 'schistocyte', '盔甲/新月形', '红细胞碎片'],
  'kb-physio-064': ['coag', 'mah', '纤维蛋白切割', '溶血性贫血'],
  'kb-physio-065': ['coag', 'dDimer', '纤溶产物', 'DIC指标'],
  'kb-physio-066': ['coag', 'fdp', '纤维蛋白降解', '片段总称'],
  'kb-physio-067': ['coag', 'p3', '鱼精蛋白', '凝胶析出'],
  'kb-physio-068': ['heart', 'failure', '泵血↓', '静脉淤血'],
  'kb-physio-069': ['heart', 'highOutput', '心输出量仍高', '需求不满足'],
  'kb-physio-070': ['heart', 'concentric', '室壁增厚', '心腔不扩大'],
  'kb-physio-071': ['heart', 'eccentric', '心腔扩大', '室壁变薄'],
  'kb-physio-072': ['heart', 'remodeling', '结构重塑', '适应/增生'],
  'kb-physio-073': ['heart', 'exertional', '活动后气促', '端坐缓解'],
  'kb-physio-074': ['heart', 'pnd', '夜间惊醒', '端坐缓解'],
  'kb-physio-075': ['heart', 'asthma', '夜间气促', '哮鸣音'],
  'kb-physio-076': ['heart', 'congestive', '体/肺淤血', '水肿'],
  'kb-physio-077': ['lung', 'failure', 'PaO₂<60', 'PaCO₂>50'],
  'kb-physio-078': ['lung', 'restrictive', '肺泡扩张受限', '通气↓'],
  'kb-physio-079': ['lung', 'obstructive', '气道狭窄', '通气↓'],
  'kb-physio-080': ['alveolus', 'functionalShunt', 'V/Q↓', '静脉血掺杂'],
  'kb-physio-081': ['alveolus', 'deadSpace', 'V/Q↑', '通气浪费'],
  'kb-physio-082': ['alveolus', 'ards', '肺泡-毛细血管损伤', '顽固低氧'],
  'kb-physio-083': ['brain', 'pulmonaryEnceph', 'CO₂潴留', '脑水肿'],
  'kb-physio-084': ['alveolus', 'anatomicShunt', '解剖短路', '真性分流'],
  'kb-physio-085': ['acidbase', 'type1', 'PaO₂↓', 'PaCO₂正常/↓'],
  'kb-physio-086': ['acidbase', 'type2', 'PaO₂↓', 'PaCO₂↑'],
  'kb-physio-087': ['liver', 'failure', '肝细胞广泛损害', '多功能障碍'],
  'kb-physio-088': ['brain', 'hepaticEnceph', '氨/假性递质', '神经精神症状'],
  'kb-physio-089': ['brain', 'falseNeuro', '结构相似', '效能弱'],
  'kb-physio-090': ['liver', 'amino', 'BCAA↓', 'AAA↑'],
  'kb-physio-091': ['network', 'hepatorenal', '肝衰', '功能性肾衰'],
  'kb-physio-092': ['kidney', 'aki', '肾功能骤降', '氮质血症'],
  'kb-physio-093': ['kidney', 'azotemia', 'NPN↑', '尿素/肌酐↑'],
  'kb-physio-094': ['kidney', 'ckd', '肾单位破坏', '不可逆'],
  'kb-physio-095': ['kidney', 'renalHtn', '肾实质病变', '血压↑'],
  'kb-physio-096': ['bone', 'renalOsteo', '钙磷/VitD障碍', '骨病'],
  'kb-physio-097': ['kidney', 'uremia', '毒素潴留', '自体中毒'],
  'kb-physio-098': ['network', 'shared', '全身炎症', '感染/非感染'],
  'kb-physio-099': ['intestine', 'translocation', '肠屏障↓', '细菌入血'],
  'kb-physio-100': ['network', 'mars', 'SIRS+CARS', '反应增强'],
  'kb-path-001': ['microscope', 'normal', '疾病规律', '诊断治疗'],
  'kb-path-002': ['microscope', 'diagnosis', '镜下诊断', '质控指标'],
  'kb-path-003': ['microscope', 'animal', '动物实验', '研究基础'],
  'kb-path-004': ['cell', 'apoptosis', 'p53诱导', '程序性死亡'],
  'kb-path-005': ['epithelium', 'metaplasia', '上皮转化', '癌前病变'],
  'kb-path-006': ['foot', 'gangrene', '动脉阻塞', '干性坏疽'],
  'kb-path-007': ['cell', 'hyperplasia', '细胞增多', '代偿/病理'],
  'kb-path-008': ['cell', 'hyaline', '均质玻璃样', '纤维瘢痕'],
  'kb-path-009': ['cell', 'calcification', '蓝色颗粒', '异位沉积'],
  'kb-path-010': ['cell', 'swelling', '气球样变', '水肿极期'],
  'kb-path-011': ['cell', 'hypertrophy', '细胞体积↑', '胚胎型蛋白'],
  'kb-path-012': ['cell', 'atrophy', '细胞变小', '脂褐素'],
  'kb-path-013': ['repair', 'normal', '损伤修复', '再生能力'],
  'kb-path-014': ['repair', 'complete', '结构恢复', '轻度损伤'],
  'kb-path-015': ['repair', 'stable', '稳定细胞', '肝再生强'],
  'kb-path-016': ['repair', 'granulation', '新生血管', '肌成纤维'],
  'kb-path-017': ['repair', 'permanent', '心肌/神经', '不能再生'],
  'kb-path-018': ['vessel', 'hyperemia', '动脉充血', '局部鲜红'],
  'kb-path-019': ['vessel', 'hemorrhagic', '严重淤血', '出血性梗死'],
  'kb-path-020': ['vessel', 'embolism', '栓子运行', '血管阻塞'],
  'kb-path-021': ['vessel', 'infarct', '血供中断', '凝固性坏死'],
  'kb-path-022': ['vessel', 'congestion', '静脉回流受阻', '淤血'],
  'kb-path-023': ['vessel', 'fatEmbolism', '脂肪滴', '瘀斑皮疹'],
  'kb-path-024': ['vessel', 'thrombus', '血小板/纤维蛋白', '管腔阻塞'],
  'kb-path-025': ['vessel', 'anemic', '终动脉', '贫血性梗死'],
  'kb-path-026': ['vessel', 'calcified', '血栓钙化', '静脉石'],
  'kb-path-027': ['inflammation', 'neutrophil', '趋化聚集', '吞噬杀菌'],
  'kb-path-028': ['inflammation', 'degeneration', '组织变质', '超急性炎'],
  'kb-path-029': ['inflammation', 'acute', '红肿热痛', '渗出/变质'],
  'kb-path-030': ['inflammation', 'serous', '浆液渗出', '水疱/滑膜'],
  'kb-path-031': ['inflammation', 'exudate', '血管通透性↑', '稀释毒素'],
  'kb-path-032': ['inflammation', 'fibrinous', '纤维蛋白网', '渗出性炎'],
  'kb-path-033': ['inflammation', 'granuloma', '巨噬细胞聚集', '肉芽肿'],
  'kb-path-034': ['inflammation', 'abscess', '脓腔', '金葡菌'],
  'kb-path-035': ['tumor', 'differentiation', '分化程度', '恶性度'],
  'kb-path-036': ['tumor', 'carcinoma', '腺管形成', '上皮来源'],
  'kb-path-037': ['tumor', 'sarcoma', '间叶来源', '骨肉瘤'],
  'kb-path-038': ['tumor', 'adenocarcinoma', '腺管结构', '腺上皮'],
  'kb-path-039': ['tumor', 'metastasis', '种植/血行', '远处播散'],
  'kb-path-040': ['vessel', 'aneurysm', '血管扩张', '破裂猝死'],
  'kb-path-041': ['vessel', 'plaque', '脂质斑块', '管腔狭窄'],
  'kb-path-042': ['heart', 'pericarditis', '心包炎症', '舒张受限'],
  'kb-path-043': ['heart', 'infarct', '冠脉阻塞', '心肌坏死'],
  'kb-path-044': ['heart', 'inflammation', '心肌炎症', '小脓肿'],
  'kb-path-045': ['vessel', 'malignantHtn', '血压骤升', '小动脉坏死'],
  'kb-path-046': ['heart', 'vegetation', '赘生物', '栓塞'],
  'kb-path-047': ['heart', 'rheumaticValve', '瓣膜增厚', '粘连'],
  'kb-path-048': ['inflammation', 'rheumatic', '风湿小体', '心脏炎'],
  'kb-path-049': ['heart', 'hypertension', '左室肥厚', '血压↑'],
  'kb-path-050': ['lung', 'lobar', '肺叶实变', '渗出播散'],
  'kb-path-051': ['lung', 'bronchopneumonia', '细支气管中心', '化脓性炎'],
  'kb-path-052': ['lung', 'chronicBronchitis', '管壁纤维化', '肺气肿基础'],
  'kb-path-053': ['lung', 'bronchiectasis', '支气管扩张', '清除功能↓'],
  'kb-path-054': ['lung', 'silicosis', '硅结节', '肺纤维化'],
  'kb-path-055': ['lung', 'emphysema', '肺泡间隔破坏', '肺弹性↓'],
  'kb-path-056': ['lung', 'cancer', '浸润/转移', '周围型'],
  'kb-path-057': ['nasopharynx', 'nasopharyngeal', '鼻咽顶部', '颅底侵犯'],
  'kb-path-058': ['gi', 'ulcer', '黏膜缺损', '幽门螺杆菌'],
  'kb-path-059': ['liver', 'viral', '肝细胞损伤', '气球样变'],
  'kb-path-060': ['brain', 'hepaticEnceph', '门腔分流', '氨中毒'],
  'kb-path-061': ['liver', 'cirrhosis', '假小叶', '门脉高压'],
  'kb-path-062': ['gi', 'gastricCancer', '浆膜浸润', '种植转移'],
  'kb-path-063': ['gi', 'esophageal', '管壁浸润', '早期无症状'],
  'kb-path-064': ['lymph', 'normal', '组织细胞增生', '可自然消退'],
  'kb-path-065': ['lymph', 'lymphoma', '淋巴结肿大', '免疫表型'],
  'kb-path-066': ['marrow', 'normal', '骨髓白血病', '外周血'],
  'kb-path-067': ['lymph', 'hodgkin', 'RS细胞', '淋巴结'],
  'kb-path-068': ['lymph', 'lymphoma', '淋巴结', 'Ann Arbor'],
  'kb-path-069': ['kidney', 'pyelo', '肾盂炎症', '菌尿'],
  'kb-path-070': ['kidney', 'chronicPyelo', '瘢痕', '肾衰原因'],
  'kb-path-071': ['kidney', 'glomerulonephritis', '肾小球硬化', '双轨征'],
  'kb-path-072': ['kidney', 'rcc', '肾静脉播散', '副肿瘤'],
  'kb-path-073': ['bladder', 'bladder', '膀胱壁', '血尿'],
  'kb-path-074': ['uterus', 'hpv', 'E6/E7', 'TP53/RB'],
  'kb-path-075': ['breast', 'cancer', '血行转移', 'HER2'],
  'kb-path-076': ['breast', 'fibroadenoma', '纤维+腺体', '边界清楚'],
  'kb-path-077': ['prostate', 'normal', 'Gleason', '筛状腺体'],
  'kb-path-078': ['uterus', 'cervicalCancer', '宫颈', '原位癌0期'],
  'kb-path-079': ['teratoma', 'normal', '囊性', '毛发/皮脂'],
  'kb-path-080': ['placenta', 'choriocarcinoma', '滋养细胞', '化疗敏感'],
  'kb-path-081': ['uterus', 'mole', '绒毛水肿', '葡萄串'],
  'kb-path-082': ['thyroid', 'cancer', '低分化', '甲状腺'],
  'kb-path-083': ['thyroid', 'goiter', '甲状腺肿大', '碘代谢'],
  'kb-path-084': ['pancreas', 'diabetes', '胰岛素', '微血管'],
  'kb-path-085': ['pituitary', 'acromegaly', '生长激素', '肢端肥大'],
  'kb-path-086': ['pancreas', 'iddm', '胰岛素缺乏', '终身依赖'],
  'kb-path-087': ['thyroid', 'medullary', 'C细胞', '降钙素↑'],
  'kb-path-088': ['thyroid', 'myxedema', '氨基多糖', '怕冷/嗜睡'],
  'kb-path-089': ['brain', 'je', '筛状软化灶', '胶质瘢痕'],
  'kb-path-090': ['neuron', 'nissl', '尼氏体消失', '红色神经元'],
  'kb-path-091': ['brain', 'parkinson', 'Lewy小体', '黑质'],
  'kb-path-092': ['brain', 'astrocyte', '星形胶质', '罗森塔尔'],
  'kb-path-093': ['neuron', 'normal', '凝固性坏死', '不可逆'],
  'kb-path-094': ['brain', 'glioma', '胶质瘤', '胶质母细胞'],
  'kb-path-095': ['brain', 'meningitis', '脑膜炎症', '脑脊液'],
  'kb-path-096': ['brain', 'meningioma', '脑膜瘤', '肺/淋巴结'],
  'kb-path-097': ['brain', 'sah', '蛛网膜下腔', '血性脑脊液'],
  'kb-path-098': ['intestine', 'typhoid', '髓样肿胀', '肠出血'],
  'kb-path-099': ['skin', 'condyloma', 'HPV', '尖锐湿疣'],
  'kb-path-100': ['infection', 'caseous', '干酪样坏死', '结核'],
  'kb-path-101': ['infection', 'gumma', '树胶样肿', '三期梅毒'],
  'kb-path-102': ['infection', 'syphilis', '螺旋体', '青霉素'],
  'kb-path-103': ['lung', 'infiltrativeTb', '上叶浸润', '干酪坏死'],
  'kb-path-104': ['intestine', 'dysentery', '结肠溃疡', '2–7岁'],
  'kb-path-105': ['lung', 'tuberculosis', '空洞', '肾结核'],
  'kb-path-106': ['intestine', 'schistosomiasis', '虫卵', '结肠'],
  'kb-path-107': ['lung', 'leptospirosis', '螺旋体', '肺出血'],
};

function drawMotif(motif, style, accent, cardId) {
  switch (motif) {
    case 'cell':
      return drawCell(style, accent);
    case 'epithelium':
      return drawEpithelium(style, accent);
    case 'foot':
      return drawFoot();
    case 'repair':
      return drawRepair(style, accent);
    case 'vessel':
      return drawVessel(style, accent);
    case 'inflammation':
      return drawInflammation(style, accent);
    case 'tumor':
      return drawTumor(style, accent);
    case 'heart':
      return drawHeart(style, accent);
    case 'lung':
      return drawLung(style, accent);
    case 'alveolus':
      return drawAlveolus(style, accent);
    case 'liver':
      return drawLiver(style, accent);
    case 'kidney':
      return drawKidney(style, accent);
    case 'brain':
      return drawBrain(style, accent);
    case 'neuron':
      return drawNeuron(style, accent);
    case 'gi':
      return drawGI(style, accent);
    case 'intestine':
      return drawIntestine(style, accent);
    case 'lymph':
      return drawLymph(style, accent);
    case 'marrow':
      return drawMarrow(style, accent);
    case 'breast':
      return drawBreast(style, accent);
    case 'uterus':
      return drawUterus(style, accent);
    case 'prostate':
      return drawProstate(style, accent);
    case 'teratoma':
      return drawTeratoma(style, accent);
    case 'thyroid':
      return drawThyroid(style, accent);
    case 'pancreas':
      return drawPancreas(style, accent);
    case 'pituitary':
      return drawPituitary(style, accent);
    case 'bone':
      return drawBone(style, accent);
    case 'skin':
      return drawSkin(style, accent);
    case 'placenta':
      return drawPlacenta(style, accent);
    case 'nasopharynx':
      return drawNasopharynx(style, accent);
    case 'bladder':
      return drawBladder(style, accent);
    case 'fluid':
      return drawFluid(style, accent);
    case 'acidbase':
      return drawAcidBase(style, accent);
    case 'thermometer':
      return drawThermometer(style, accent);
    case 'oxygen':
      return drawOxygen(style, accent);
    case 'stress':
      return drawStress(style, accent);
    case 'ischemia':
      return drawIschemia(style, accent);
    case 'circulation':
      return drawCirculation(style, accent);
    case 'coag':
      return drawCoag(style, accent);
    case 'network':
      return drawNetwork(style, accent);
    case 'microscope':
      return drawMicroscope(style, accent);
    case 'balance':
      return drawBalance(style, accent);
    case 'gear':
      return drawGear(style, accent);
    case 'match':
      return drawMatch(style, accent);
    case 'warning':
      return drawWarning(style, accent);
    case 'fever':
      return drawFever(style, accent);
    case 'infection':
      return drawInfection(style, accent);
    default:
      return drawNetwork('shared', accent);
  }
}

function buildSvg(card, index) {
  const spec = SPECS[card.cardId];
  if (!spec) throw new Error(`missing art spec: ${card.cardId}`);
  const [motif, style, a, b] = spec;
  const accent = /^#[0-9a-f]{6}/i.test(card.accentColor) ? card.accentColor : C.blue;
  const subject = SUBJECT[card.subject] ?? card.subject;
  const chapter = CHAPTER_SHORT(card.chapter);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 340" role="img" aria-label="${esc(card.name)}图解">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.paper}"/>
      <stop offset="1" stop-color="${C.wash}"/>
    </linearGradient>
    <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="1.3" fill="${C.line}" opacity=".42"/>
    </pattern>
    <linearGradient id="organ" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.white}" stop-opacity=".35"/>
      <stop offset="1" stop-color="${C.salmon}" stop-opacity=".2"/>
    </linearGradient>
  </defs>

  <rect width="400" height="340" fill="url(#bg)"/>
  <circle cx="340" cy="53" r="88" fill="${hexAlpha(accent, 0.12)}"/>
  <circle cx="54" cy="300" r="98" fill="${C.mint}" opacity=".55"/>
  <rect width="400" height="340" fill="url(#dots)" opacity=".85"/>
  <rect x="14" y="14" width="372" height="312" rx="23" fill="${C.white}" stroke="${C.paleLine}" stroke-width="1.4"/>
  <rect x="25" y="25" width="350" height="290" rx="17" fill="${C.paper}" stroke="${hexAlpha(accent, 0.22)}" stroke-width="1"/>
  <rect x="25" y="25" width="350" height="290" rx="17" fill="url(#organ)"/>

  <g opacity=".55">
    <path d="M36 77 C72 54 96 74 122 56" fill="none" stroke="${hexAlpha(accent, 0.55)}" stroke-width="2"/>
    <circle cx="363" cy="92" r="5" fill="${C.gold}" opacity=".7"/>
    <circle cx="357" cy="277" r="4" fill="${C.teal}" opacity=".55"/>
  </g>

  <text x="38" y="50" font-size="11" font-weight="600" fill="${C.softInk}" letter-spacing="1.4">${esc(subject)}</text>
  <text x="362" y="50" font-size="10" fill="${C.softInk}" text-anchor="end">${esc(chapter)}</text>
  <text x="362" y="292" font-size="10" fill="${C.softInk}" text-anchor="end">NO.${String(index + 1).padStart(3, '0')}</text>

  ${drawMotif(motif, style, accent, card.cardId)}
  ${caption(a, b)}
</svg>
`;
}

/* ---------- 生成 / 校验 ---------- */

const missing = CARDS.filter((card) => !SPECS[card.cardId]).map((card) => card.cardId);
const extraSpecs = Object.keys(SPECS).filter((id) => !CARDS.some((card) => card.cardId === id));
if (missing.length || extraSpecs.length) {
  console.error('missing:', missing);
  console.error('extra:', extraSpecs);
  process.exit(1);
}

CARDS.forEach((card, index) => {
  const svg = buildSvg(card, index);
  fs.writeFileSync(path.join(OUT, `${card.cardId}.svg`), svg, 'utf8');
});

const atlasRows = CARDS.map(
  (card) => `
  <figure>
    <img src="src/assets/cards/${card.cardId}.svg" alt="${esc(card.name)}" />
    <figcaption><b>${esc(card.name)}</b><span>${esc(card.cardId)} · ${esc(card.chapter)}</span></figcaption>
  </figure>`,
).join('');

fs.writeFileSync(
  path.join(ROOT, 'card-art-atlas.html'),
  `<!doctype html><html lang="zh-CN"><meta charset="utf-8"/>
<title>小医小医 · 207 张知识卡图解</title>
<style>
  body{margin:0;padding:24px;background:#eef4fa;font-family:"Microsoft YaHei","PingFang SC",sans-serif;color:#15344f}
  h1{font-size:24px;margin:0 0 6px} p{margin:0 0 20px;color:#607b92;font-size:13px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}
  figure{margin:0;background:#fff;border:1px solid #dce8f3;border-radius:14px;padding:8px;box-shadow:0 4px 14px #31587812}
  img{display:block;width:100%;border-radius:9px}
  figcaption{padding:7px 2px 3px;font-size:12px}
  b{display:block} span{display:block;margin-top:2px;color:#7b91a5;font-size:10px}
</style>
<h1>小医小医 · 207 张知识卡图解</h1>
<p>每张卡按“器官 / 机制 + 该卡病理状态”生成，底部两条标签取自该卡知识点。</p>
<div class="grid">${atlasRows}</div></html>`,
  'utf8',
);

console.log(`generated ${CARDS.length} svg -> ${OUT}`);
console.log(`atlas -> ${path.join(ROOT, 'card-art-atlas.html')}`);

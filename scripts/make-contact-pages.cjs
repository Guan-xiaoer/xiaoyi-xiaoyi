const fs = require('fs');
const path = require('path');
const root = 'D:/Doubao/chats/2026-12-03/new-chat-1';
const cards = JSON.parse(fs.readFileSync(path.join(root, 'src/data/cards.json'), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

for (let page = 0; page < 4; page += 1) {
  const slice = cards.slice(page * 52, page * 52 + 52);
  const rows = slice.map((card) => `
    <figure>
      <img src="src/assets/cards/${card.cardId}.svg" alt="${esc(card.name)}" />
      <figcaption><b>${esc(card.name)}</b><span>${card.cardId}</span></figcaption>
    </figure>`).join('');
  fs.writeFileSync(path.join(root, `contact-${page + 1}.html`), `<!doctype html><html lang="zh-CN"><meta charset="utf-8"/>
<title>207卡图解 ${page + 1}/4</title>
<style>
body{margin:0;padding:16px;background:#edf3f9;font-family:"Microsoft YaHei",sans-serif;color:#15344f}
h1{font-size:18px;margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
figure{margin:0;background:#fff;border-radius:10px;padding:6px;box-shadow:0 3px 10px #31587814}
img{width:100%;display:block;border-radius:7px}
figcaption{font-size:10px;padding:5px 1px 1px}
b{display:block}
span{color:#8195a7;font-size:8px}
</style><h1>207 张知识卡图解 · 第 ${page + 1}/4 页</h1><div class="grid">${rows}</div></html>`, 'utf8');
}
console.log('done');

const fs = require('fs');
const acorn = require('acorn');
const src = fs.readFileSync('scripts/generate-card-art.mjs', 'utf8');
const t = acorn.tokenizer(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
let depth = 0;
const open = [];
for (const tok of t) {
  const lab = tok.type.label;
  if (lab === '{' || lab === '${') {
    depth += 1;
    open.push([tok.loc.start.line, lab]);
  } else if (lab === '}') {
    depth -= 1;
    if (open.length) open.pop();
  }
}
console.log('depth', depth);
console.log(open.slice(-10));

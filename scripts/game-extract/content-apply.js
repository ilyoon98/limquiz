#!/usr/bin/env node
'use strict';
/**
 * Applies a plan written by content-diff.js: converts the new images, updates the side files
 * and patches CharacterTable.xlsx (through apply_sheet_changes.py).
 *
 * Everything is checked once without writing; only when that passes is anything written.
 * The workflow is in README.md ("인격·E.G.O·기프트를 게임과 맞추기").
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const USAGE = `node scripts/game-extract/content-apply.js [options]

  --dry            check everything and show what would change, write nothing
  --plan <file>    plan file (default: .game-extract/content-plan.json)
  --export <dir>   export folder of limbus_extract.py (default: .game-extract/export)
  --root <dir>     repository to change (default: this one)
  --python <exe>   Python for the sheet patch (default: the tool's venv)`;

const REPO = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? path.resolve(argv[i + 1]) : fallback;
};
if (flag('--help') || flag('-h')) {
  console.log(USAGE);
  process.exit(0);
}
const ROOT = opt('--root', REPO);
const EXPORT = opt('--export', path.join(REPO, '.game-extract', 'export'));
const PLAN = opt('--plan', path.join(REPO, '.game-extract', 'content-plan.json'));
const DRY = flag('--dry');

function findPython() {
  const i = argv.indexOf('--python');
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  const venv = path.join(REPO, '.game-extract', 'venv');
  for (const exe of [path.join(venv, 'Scripts', 'python.exe'), path.join(venv, 'bin', 'python')]) if (fs.existsSync(exe)) return exe;
  return null;
}

if (!fs.existsSync(PLAN)) {
  console.error(`계획 파일이 없습니다: ${PLAN}\n먼저 node scripts/game-extract/content-diff.js 를 실행하세요.`);
  process.exit(1);
}
const plan = JSON.parse(fs.readFileSync(PLAN, 'utf8'));
const log = (line) => console.log(`  ${line}`);
// The check pass that precedes a real run stays quiet; only --dry lists what it would do.
const preview = (line) => { if (DRY) log(line); };

// ───────────────────────── images
async function images(write) {
  if (!(plan.images || []).length) return;
  const sharp = require('sharp');
  for (const im of plan.images) {
    const src = path.join(EXPORT, im.from), dest = path.join(ROOT, im.to);
    if (fs.existsSync(dest)) { if (!write) preview(`이미 있음, 건너뜀: ${im.to}`); continue; }
    if (!fs.existsSync(src)) throw new Error(`게임에서 꺼낸 이미지가 없습니다: ${src}`);
    const meta = await sharp(src).metadata();
    if (meta.width !== im.size[0] || meta.height !== im.size[1]) throw new Error(`${im.from}: ${meta.width}x${meta.height}, 예상 ${im.size.join('x')}`);
    if (!im.alpha) {
      const stats = await sharp(src).stats();
      if (stats.channels[3] && stats.channels[3].min < 255) throw new Error(`${im.from}: 투명한 부분이 있습니다 (불투명 그림으로 예상).`);
    }
    if (write) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const picture = im.alpha ? sharp(src) : sharp(src).removeAlpha();
      await picture.webp({ quality: 85 }).toFile(dest);
    }
    (write ? log : preview)(`${write ? '이미지' : '이미지(미리 보기)'}: ${im.to}  ←  ${im.from}`);
  }
}

// ───────────────────────── side files
function addIdentityLines(text, items, eol, name) {
  const all = text.split(eol);
  const open = all.findIndex((line) => /identities:\s*\{/.test(line));
  if (open < 0) throw new Error(`${name}: identities 블록을 찾지 못했습니다.`);
  const entry = /^(\s*)(\d+): (\[[^\]]*\])(,?)(.*)$/;
  const added = [];
  for (const item of items) {
    const rows = [];
    for (let i = open + 1; i < all.length && !/^\s*\},?\s*$/.test(all[i]); i++) {
      const m = all[i].match(entry);
      if (m) rows.push({ i, id: Number(m[2]), indent: m[1] });
    }
    if (!rows.length) throw new Error(`${name}: 인격 항목을 읽지 못했습니다.`);
    if (rows.some((r) => r.id === Number(item.id))) continue;
    const before = rows.filter((r) => r.id < Number(item.id)).pop();
    const isLast = !rows.some((r) => r.id > Number(item.id));
    const line = `${rows[0].indent}${item.id}: ${item.value}${isLast ? '' : ','}${item.comment ? ` // ${item.comment}` : ''}`;
    if (before && isLast) all[before.i] = all[before.i].replace(entry, (whole, indent, id, value, comma, rest) => `${indent}${id}: ${value},${rest}`);
    all.splice(before ? before.i + 1 : rows[0].i, 0, line);
    added.push(item.id);
  }
  return { text: all.join(eol), added };
}

function sideFiles(write) {
  for (const [relative, change] of Object.entries(plan.files || {})) {
    const file = path.join(ROOT, relative);
    if (!fs.existsSync(file)) throw new Error(`보조 파일이 없습니다: ${relative}`);
    const before = fs.readFileSync(file, 'utf8');
    const eol = before.includes('\r\n') ? '\r\n' : '\n';
    let after = before, summary = '';
    if (change.add) {
      const data = JSON.parse(before);
      const added = [];
      for (const [key, value] of Object.entries(change.add)) {
        if (value === '' || value === null) throw new Error(`${relative}: "${key}" 값이 비어 있습니다.`);
        if (key in data) {
          if (JSON.stringify(data[key]) !== JSON.stringify(value)) throw new Error(`${relative}: "${key}"가 이미 다른 값으로 있습니다.`);
          continue;
        }
        data[key] = value;
        added.push(key);
      }
      after = `${JSON.stringify(data, null, 2)}\n`.replace(/\n/g, eol);
      summary = `+${added.length}`;
    } else if (change.listAdd || change.listRemove) {
      const drop = new Set((change.listRemove || []).map(String));
      const list = [...new Set([...JSON.parse(before).map(String).filter((id) => !drop.has(id)), ...(change.listAdd || []).map(String)])].sort((a, b) => Number(a) - Number(b));
      after = `${JSON.stringify(list, null, 2)}\n`.replace(/\n/g, eol);
      summary = `+${(change.listAdd || []).length} -${(change.listRemove || []).length}`;
    } else if (change.append) {
      const end = before.lastIndexOf('};');
      if (end < 0 || before.slice(end).trim() !== '};') throw new Error(`${relative}: 파일 끝이 "};"가 아닙니다.`);
      const blocks = change.append.filter((block) => {
        const id = (block.match(/^\s*(\d+):/) || [])[1];
        if (!id) throw new Error(`${relative}: 항목의 ID를 읽지 못했습니다: ${block.slice(0, 40)}`);
        return !new RegExp(`^\\s*${id}:`, 'm').test(before);
      });
      after = before.slice(0, end) + blocks.map((block) => block.replace(/\n/g, eol) + eol).join('') + before.slice(end);
      summary = `+${blocks.length}`;
    } else if (change.identities) {
      const result = addIdentityLines(before, change.identities, eol, relative);
      after = result.text;
      summary = `+${result.added.length}`;
    } else {
      throw new Error(`${relative}: 알 수 없는 변경 형식입니다.`);
    }
    if (after === before) { if (!write) preview(`바꿀 것 없음: ${relative}`); continue; }
    if (write) fs.writeFileSync(file, after, 'utf8');
    (write ? log : preview)(`${write ? '보조 파일' : '보조 파일(미리 보기)'}: ${relative} ${summary}`);
  }
}

// ───────────────────────── sheets
function sheets(write) {
  const count = (part) => Object.values(plan[part] || {}).reduce((n, list) => n + list.length, 0);
  if (!count('set') && !count('rows')) return;
  const python = findPython();
  if (!python) throw new Error('시트를 고칠 Python을 찾지 못했습니다. README대로 .game-extract\\venv 를 만들거나 --python <실행 파일> 을 넘기세요.');
  const args = ['-I', path.join(__dirname, 'apply_sheet_changes.py'), PLAN, '--workbook', path.join(ROOT, 'CharacterTable.xlsx')];
  if (!write) args.push('--dry');
  const run = spawnSync(python, args, { stdio: write || DRY ? 'inherit' : ['ignore', 'ignore', 'inherit'] });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error('시트 반영에 실패했습니다.');
}

(async () => {
  if ((plan.todo || []).length) {
    console.log(`확인할 것이 ${plan.todo.length}개 남았습니다. 계획 파일을 고친 뒤 todo에서 지우세요.`);
    plan.todo.forEach((t) => console.log(`  - ${t}`));
    if (!DRY) process.exit(1);
    console.log('');
  }
  for (const write of DRY ? [false] : [false, true]) {
    console.log(write ? '적용' : DRY ? '미리 보기' : '점검 중…');
    await images(write);
    sideFiles(write);
    sheets(write);
  }
  if (DRY) console.log('\n미리 보기만 했습니다. 쓰지 않았습니다.');
  else console.log('\n다 됐습니다. 이어서 npm run build, 검사(npm run check:schemacraft 등), UpdateLog.xlsx 행과 APP_VERSION을 갱신하세요.');
})().catch((error) => {
  console.error(`\n중단: ${error.message}`);
  process.exit(1);
});

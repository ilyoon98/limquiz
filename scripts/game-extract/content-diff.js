#!/usr/bin/env node
'use strict';
/**
 * Compares the content sheets (CharacterTable.xlsx) and the hand-maintained side files with the
 * game client, prints what differs and writes the differences as a plan for content-apply.js.
 *
 * Reads the static data exported by limbus_extract.py and the Korean branch of
 * Limbus-Localization-Files (names and effect text are not in the client). Writes only the
 * plan file. The workflow is in README.md ("인격·E.G.O·기프트를 게임과 맞추기").
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const XLSX = require('xlsx');

const USAGE = `node scripts/game-extract/content-diff.js [options]

  --loc-ko <dir>   Korean branch of Limbus-Localization-Files (default: .game-extract/loc/Korean)
  --loc-en <dir>   English branch, used to suggest identity page slugs (default: .game-extract/loc/English)
  --export <dir>   export folder of limbus_extract.py (default: .game-extract/export)
  --plan <file>    plan file to write (default: .game-extract/content-plan.json)
  --root <dir>     repository to compare (default: this one)
  --full           list every item instead of the first few per group
  --selftest       also show how well the derivation rules reproduce the existing data`;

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
const STATIC = path.join(EXPORT, 'StaticData', 'static-data');
const KO = opt('--loc-ko', path.join(REPO, '.game-extract', 'loc', 'Korean'));
const EN = opt('--loc-en', path.join(REPO, '.game-extract', 'loc', 'English'));
const PLAN = opt('--plan', path.join(REPO, '.game-extract', 'content-plan.json'));
const TOOL = '.game-extract\\venv\\Scripts\\python scripts\\game-extract\\limbus_extract.py';
const LOC_URL = 'https://codeload.github.com/x1bViolet/Limbus-Localization-Files/tar.gz/refs/heads/Korean';

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ───────────────────────── loaders
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
function staticRows(dir, optional) {
  const folder = path.join(STATIC, dir);
  if (!fs.existsSync(folder)) {
    if (optional) return null;
    fail(`게임 데이터 폴더가 없습니다: ${folder}\n먼저 꺼내세요:\n  ${TOOL} export "StaticData/static-data/(personality|skill|ego|ego-gift|ego-gift-mirrordungeon|schema-craft-catalog)/" --kind text`);
  }
  return fs.readdirSync(folder).filter((f) => f.endsWith('.json')).sort()
    .flatMap((f) => (readJson(path.join(folder, f)).list || []).map((r) => ({ ...r, __file: f })));
}
function locRows(folder, pattern) {
  return fs.readdirSync(folder).filter((f) => f.endsWith('.json') && pattern.test(f)).sort()
    .flatMap((f) => readJson(path.join(folder, f)).dataList || []);
}
if (!fs.existsSync(KO)) {
  fail(`한글 현지화 폴더가 없습니다: ${KO}\n${LOC_URL} 을 내려받아 풀고 --loc-ko 로 넘기세요.`);
}
function firstById(rows) {
  const map = new Map();
  for (const r of rows) if (!map.has(Number(r.id))) map.set(Number(r.id), r);
  return map;
}
// Side files assign to window.X or globalThis.X; evaluate them in an empty context to read the value.
function loadScriptValue(relative, name) {
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) return null;
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), box, { filename: relative });
  return box.window[name] || box[name] || null;
}

const SIN = { CRIMSON: '분노', SCARLET: '색욕', AMBER: '나태', SHAMROCK: '탐식', AZURE: '우울', INDIGO: '오만', VIOLET: '질투' };
const ATK = { SLASH: '참격', PENETRATE: '관통', HIT: '타격' };
const SINNER = [null, '이상', '파우스트', '돈키호테', '료슈', '뫼르소', '홍루', '히스클리프', '이스마엘', '로쟈', '싱클레어', '오티스', '그레고르'];
const TERMS = ['화상', '출혈', '진동', '파열', '침잠', '호흡', '충전'];
const KEYWORD = { Combustion: '화상', Laceration: '출혈', Vibration: '진동', Burst: '파열', Sinking: '침잠', Breath: '호흡', Charge: '충전', Slash: '참격', Penetrate: '관통', Hit: '타격', None: '' };
// The archive names this pack after the 소속 it uses elsewhere.
const PACK_ALIAS = { 'L사': '로보토미 본사' };
const INVISIBLE = /[\u200B-\u200F\u2060-\u206F\uFE00-\uFE0F\uFEFF]|\uDB40[\uDC00-\uDDEF]/g;

// ───────────────────────── text
// Letters and digits only: tells a real difference from one of spacing, brackets or punctuation.
const norm = (s) => String(s || '').normalize('NFKC').replace(INVISIBLE, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Line by line with the ends trimmed: the comparison used for effect text.
const tidy = (s) => String(s || '').replace(/\r/g, '').split('\n').map((x) => x.trim()).filter(Boolean).join('\n');
const stripHanja = (s) => s.replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g, '');
const isoDate = (n) => (/^\d{8}$/.test(String(n || '')) ? `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6)}` : '');
const serialToIso = (n) => (typeof n === 'number' ? new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10) : String(n || ''));

const tagName = new Map();
for (const r of locRows(KO, /^BattleKeywords/)) if (r.name && !tagName.has(r.id)) tagName.set(r.id, r.name);
const timing = new Map(locRows(KO, /^SkillTag/).map((r) => [r.id, r.name]));
const unresolved = new Set();
// Game text → sheet text: rich-text markup removed, [Tag] placeholders replaced by their Korean names.
function resolve(text) {
  return String(text || '')
    .replace(/<\/?(style|color|noparse|link|u|b|i|size|sprite|mark)[^>]*>/gi, '')
    .replace(/\[([A-Za-z][A-Za-z0-9_]*)\]/g, (whole, id) => {
      if (timing.has(id)) return timing.get(id);
      if (tagName.has(id)) return tagName.get(id);
      unresolved.add(id);
      return whole;
    });
}
// One line per sentence, no blank lines. A line that is only {0} is a counter the game fills in at run time.
const lines = (text) => resolve(text).split(/\r?\n/).map((s) => s.replace(/\s+$/, ''))
  .filter((s) => s.trim() !== '' && !/^\{\d\}$/.test(s.trim()));
const lastLevel = (row) => {
  const list = (row && row.levelList) || [];
  return list[list.length - 1] || null;
};
// The sheets' effect text: the last level's description, then one "코인 N: …" line per coin effect.
function skillEffect(row) {
  const level = lastLevel(row);
  if (!level) return '';
  const out = lines(level.desc);
  (level.coinlist || []).forEach((coin, i) => {
    for (const d of coin.coindescs || []) for (const s of lines(d.desc)) out.push(`코인 ${i + 1}: ${s}`);
  });
  return out.join('\n');
}
// Archive gift text keeps the game's "changed by this enhancement" highlight as **…**.
function giftLevelText(desc) {
  const marked = String(desc || '').replace(/<style="upgradeHighlight">/g, '\u0001').replace(/<\/style>/g, '\u0002');
  return resolve(marked).replace(/[\u0001\u0002]/g, '**').replace(/\r/g, '').replace(/[ \t]+$/gm, '').trim();
}

// ───────────────────────── sheets
const bookPath = path.join(ROOT, 'CharacterTable.xlsx');
const book = XLSX.readFile(bookPath);
function sheet(name) {
  const ws = book.Sheets[name];
  if (!ws) fail(`${bookPath}에 ${name} 시트가 없습니다.`);
  const header = XLSX.utils.sheet_to_json(ws, { header: 1 })[0] || [];
  const cols = {};
  header.forEach((h, i) => { if (h) cols[h] = XLSX.utils.encode_col(i); });
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' }).map((r) => ({ ...r, ID: String(r.ID).trim() }));
  return { rows, cols };
}
const SHEETS = { CharacterData: sheet('CharacterData'), SkillData: sheet('SkillData'), EGOData: sheet('EGOData'), EGOGiftData: sheet('EGOGiftData') };

// ───────────────────────── plan and report
const plan = {
  todo: [],
  set: { CharacterData: [], SkillData: [], EGOData: [], EGOGiftData: [] },
  rows: { CharacterData: [], SkillData: [], EGOData: [], EGOGiftData: [] },
  images: [],
  files: {},
};
const str = (col, value) => ({ col, value: String(value), type: 'str' });
const num = (col, value) => ({ col, value: Number(value), type: 'n' });
function setCell(sheetName, id, header, value, type) {
  const col = SHEETS[sheetName].cols[header];
  if (!col) fail(`${sheetName} 시트에 ${header} 열이 없습니다.`);
  plan.set[sheetName].push({ id: String(id), col, header, value, type: type || 'str' });
}
const groups = [];
const notes = [];
function group(label) {
  const g = { label, items: [] };
  groups.push(g);
  return g.items;
}
function note(label) {
  const g = { label, items: [] };
  notes.push(g);
  return g.items;
}
const selftest = [];

// ───────────────────────── identities
const persons = staticRows('personality')
  .filter((r) => /^1\d{4}$/.test(String(r.id)) && r.characterId >= 1 && r.characterId <= 12)
  .sort((a, b) => a.id - b.id);
const personLoc = firstById(locRows(KO, /^Personalities/));
const skillStatic = firstById(staticRows('skill'));
const skillLoc = firstById(locRows(KO, /^Skills/));
const last = (list) => (list || [])[(list || []).length - 1];
// A skill's values at its last uptie level (later levels only list what changes).
function skillTop(id) {
  const merged = {};
  const levels = [...((skillStatic.get(Number(id)) || {}).skillData || [])].sort((a, b) => (a.gaksungLevel || 0) - (b.gaksungLevel || 0));
  for (const level of levels) {
    for (const [key, value] of Object.entries(level)) {
      if (value === undefined || value === null || (Array.isArray(value) && !value.length)) continue;
      merged[key] = value;
    }
  }
  return merged;
}
const skillName = (id) => ((lastLevel(skillLoc.get(Number(id))) || {}).name || '');
// [base power, power per coin, coin count], as archive-skill-coins.js stores it.
function skillCoins(id) {
  const top = skillTop(id);
  const coins = top.coinList || [];
  const scale = coins.length ? (coins[0].operatorType === 'SUB' ? -coins[0].scale : coins[0].scale) : null;
  return [top.defaultValue, scale, coins.length];
}
// The seven basic keywords named in the skill's text, as archive-skill-keywords.js stores them.
function skillTerms(id) {
  const text = skillEffect(skillLoc.get(Number(id)));
  return TERMS.filter((term) => text.includes(term));
}
function identityTitle(c) {
  const n = personLoc.get(c.id);
  if (!n) return '';
  return `${String(n.title || '').replace(/::\s*\n\s*/g, '::').replace(/\s*\n\s*/g, ' ').trim()} ${n.name}`.trim();
}
const identitySkills = (c) => (c.attributeList || []).slice(0, 3).map((a) => {
  const top = skillTop(a.skillId);
  return { id: a.skillId, name: skillName(a.skillId), sin: SIN[top.attributeType] || '', type: ATK[top.atkType] || '' };
});

const charRows = new Map(SHEETS.CharacterData.rows.map((r) => [r.ID, r]));
const skillRows = new Map(SHEETS.SkillData.rows.map((r) => [r.ID, r]));

// Association code → 소속 name, learned from the rows the sheet already has.
const assocName = (() => {
  const pair = new Map(), codeCount = new Map(), nameCount = new Map();
  const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const c of persons) {
    const row = charRows.get(String(c.id));
    if (!row) continue;
    const names = [row['소속1'], row['소속2'], row['소속3']].filter(Boolean);
    names.forEach((n) => bump(nameCount, n));
    for (const code of c.associationList || []) {
      bump(codeCount, code);
      names.forEach((n) => bump(pair, `${code}\t${n}`));
    }
  }
  const best = new Map();
  for (const code of codeCount.keys()) {
    let top = null;
    for (const name of nameCount.keys()) {
      const both = pair.get(`${code}\t${name}`) || 0;
      const score = (both / codeCount.get(code)) * (both / nameCount.get(name));
      if (both && (!top || score > top.score)) top = { name, score };
    }
    if (top && top.score >= 0.5) best.set(code, top.name);
  }
  return best;
})();
const derivedAssociations = (c) => [...new Set((c.associationList || []).map((code) => assocName.get(code)).filter(Boolean))];
const derivedKeywords = (c) => (c.skillKeywordList || []).map((k) => KEYWORD[k] ?? k).filter(Boolean);

const slugMapPath = 'scripts/slug-map.json';
const slugMap = fs.existsSync(path.join(ROOT, slugMapPath)) ? readJson(path.join(ROOT, slugMapPath)) : {};
const personEn = fs.existsSync(EN) ? firstById(locRows(EN, /^Personalities/)) : null;
const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/E\.G\.O/gi, 'ego').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
function derivedSlug(c) {
  const n = personEn && personEn.get(c.id);
  return n ? slugify(`${String(n.title || '').replace(/\n/g, ' ')} ${n.name}`) : '';
}

const archiveKeywords = loadScriptValue('archive-skill-keywords.js', 'ARCHIVE_SKILL_KEYWORDS');
const archiveCoins = loadScriptValue('archive-skill-coins.js', 'ARCHIVE_SKILL_COINS');
const schemaData = loadScriptValue('archive-schema-data.js', 'SCHEMACRAFT_DATA');
const catalog = (staticRows('schema-craft-catalog', true) || [])[0] || null;
const schemaPacks = catalog ? (catalog.packDefinitionList || []).filter((p) => p.labelKind !== 'SINNER') : [];
const schemaPerson = new Map(catalog ? (catalog.personalityList || []).map((p) => [String(p.personalityId), p]) : []);
function schemaEntry(id) {
  const p = schemaPerson.get(String(id));
  if (!p) return null;
  return [p.cost, ...schemaPacks.filter((pack) => (pack.personalityIds || []).includes(Number(id))).map((pack) => PACK_ALIAS[pack.desc] || pack.desc)];
}
const jsValue = (entry) => `[${entry.map((v) => (typeof v === 'string' ? `'${v}'` : v)).join(', ')}]`;

const gSkillType = group('스킬 공격 유형');
const gSkillSin = group('스킬 죄악 속성');
const gSkillName = group('스킬명');
const gIdentity = group('인격 수감자·성급·출시일·속도');
const gNewIdentity = group('새 인격');
const nSkillHanja = note('한자 병기만 빠진 스킬명 (스킬 퀴즈가 이름을 입력받아서 유지)');
const nSkillSpacing = note('띄어쓰기·부호만 다른 스킬명');
const nIdentityName = note('게임과 표기가 다른 인격명 (도감 주소·덱의 키라서 유지)');
const nIdentityOnly = note('시트에만 있거나 한글 이름이 아직 없는 인격');
const hanjaOnly = (have, want) => !/\[/.test(have) && norm(want.replace(/\[[^\]]*\]/g, '')) === norm(have);
const SKILL_HEADERS = [1, 2, 3].map((n) => ({ name: `스킬${n}명`, sin: `스킬${n}속성`, type: `스킬${n}유형`, icon: `스킬${n}아이콘` }));
const newIdentityIds = [];

for (const c of persons) {
  const id = String(c.id);
  const row = charRows.get(id);
  const skillRow = skillRows.get(id);
  const title = identityTitle(c);
  const skills = identitySkills(c);
  const lo = last(c.minSpeedList), hi = last(c.maxSpeedList);
  if (!title) {
    nIdentityOnly.push(`${id}: 게임에는 있지만 한글 이름이 없음 (현지화 파일을 새로 받으세요)`);
    continue;
  }
  if (!row && !skillRow) {
    newIdentityIds.push(id);
    const assoc = derivedAssociations(c), keywords = derivedKeywords(c);
    const unknown = (c.associationList || []).filter((code) => !assocName.has(code));
    const season = Number(c.season) || 0;
    const seasonCells = season >= 9100 ? [str('H', ''), str('I', '발푸르기스의 밤')] : season > 0 ? [num('H', season), str('I', '시즌')] : [str('H', ''), str('I', '상시')];
    const image = (kind) => `./images/identities/${id}_${kind}.webp`;
    const index = plan.rows.CharacterData.length;
    plan.rows.CharacterData.push({
      label: `${id} ${title}`,
      cells: [num('A', id), str('B', SINNER[c.characterId]), str('C', title), str('D', '★'.repeat(c.rank)),
        str('E', assoc[0] || ''), str('F', assoc[1] || ''), str('G', assoc[2] || ''), ...seasonCells,
        str('J', keywords[0] || ''), str('K', keywords[1] || ''), str('L', keywords[2] || ''), num('M', lo), num('N', hi),
        str('O', image('normal')), str('P', image('awaken')), { col: 'Q', value: isoDate(c.updatedDate), type: 'date' }],
    });
    const cols = [['B', 'C', 'D', 'E'], ['F', 'G', 'H', 'I'], ['J', 'K', 'L', 'M']];
    plan.rows.SkillData.push({
      label: `${id} ${title}`,
      cells: [num('A', id), ...skills.flatMap((s, i) => [str(cols[i][0], s.name), str(cols[i][1], s.sin), str(cols[i][2], s.type), str(cols[i][3], `./images/skills/${id}_skill${i + 1}.webp`)])],
    });
    plan.images.push({ from: `Sprite/Unit/CG/${id}_normal.png`, to: `images/identities/${id}_normal.webp`, size: [1920, 1080], alpha: false });
    plan.images.push({ from: `Sprite/Unit/CG/${id}_gacksung.png`, to: `images/identities/${id}_awaken.webp`, size: [1920, 1080], alpha: false });
    skills.forEach((s, i) => plan.images.push({ from: `Sprite/SkillIcon/${s.id}.png`, to: `images/skills/${id}_skill${i + 1}.webp`, size: [256, 256], alpha: false }));
    const slug = derivedSlug(c);
    ((plan.files[slugMapPath] ||= { add: {} }).add)[title] = slug;
    (plan.files['archive-skill-keywords.js'] ||= { append: [] }).append.push(`  ${id}: ${JSON.stringify(skills.map((s) => skillTerms(s.id)))},`);
    (plan.files['archive-skill-coins.js'] ||= { append: [] }).append.push(`  ${id}: ${JSON.stringify(skills.map((s) => skillCoins(s.id)))},`);
    const entry = schemaEntry(id);
    if (entry) (plan.files['archive-schema-data.js'] ||= { identities: [] }).identities.push({ id, value: jsValue(entry), comment: title });
    else plan.todo.push(`${id} ${title}: 도상구축 코스트를 찾지 못했습니다. schema-craft-catalog를 꺼낸 뒤 다시 실행하거나 archive-schema-data.js에 직접 등록하세요. (${TOOL} export "StaticData/static-data/schema-craft-catalog/" --kind text)`);
    plan.todo.push(`rows.CharacterData[${index}] ${title}: 키워드(J~L열)의 구성과 순서를 Limbus Deck 표기와 맞추세요. 게임 값: ${keywords.join(', ') || '없음'}`);
    if (unknown.length || !assoc.length) plan.todo.push(`rows.CharacterData[${index}] ${title}: 소속(E~G열)을 입력하세요. 처음 보는 게임 코드: ${unknown.join(', ') || (c.associationList || []).join(', ')}`);
    plan.todo.push(`files["${slugMapPath}"].add ${title}: 도감 주소를 확인하세요. https://limbusdeck.com/ko/database/identities/${slug || '<slug>'}`);
    gNewIdentity.push(`${id} ${title} · ${SINNER[c.characterId]} ${'★'.repeat(c.rank)} · 소속 ${assoc.join('/') || '?'} · 키워드 ${keywords.join('/') || '-'} · 속도 ${lo}-${hi} · ${isoDate(c.updatedDate)} · ${skills.map((s) => `${s.name}(${s.sin}/${s.type})`).join(', ')}`);
    continue;
  }
  if (!row || !skillRow) {
    nIdentityOnly.push(`${id} ${title}: CharacterData와 SkillData 중 한쪽에만 있음`);
    continue;
  }
  if (title !== row['인격명']) nIdentityName.push(`${id}: ${row['인격명']} (게임: ${title})`);
  if (row['수감자'] !== SINNER[c.characterId]) { setCell('CharacterData', id, '수감자', SINNER[c.characterId]); gIdentity.push(`${id} ${row['인격명']} 수감자 ${row['수감자']} → ${SINNER[c.characterId]}`); }
  if (row['성급'] !== '★'.repeat(c.rank)) { setCell('CharacterData', id, '성급', '★'.repeat(c.rank)); gIdentity.push(`${id} ${row['인격명']} 성급 ${row['성급']} → ${'★'.repeat(c.rank)}`); }
  const released = isoDate(c.updatedDate);
  if (released && serialToIso(row['출시일']) !== released) { setCell('CharacterData', id, '출시일', released, 'date'); gIdentity.push(`${id} ${row['인격명']} 출시일 ${serialToIso(row['출시일']) || '(빈칸)'} → ${released}`); }
  if (String(row['속도(최소)']) !== String(lo)) { setCell('CharacterData', id, '속도(최소)', Number(lo), 'n'); gIdentity.push(`${id} ${row['인격명']} 속도 최소 ${row['속도(최소)']} → ${lo}`); }
  if (String(row['속도(최대)']) !== String(hi)) { setCell('CharacterData', id, '속도(최대)', Number(hi), 'n'); gIdentity.push(`${id} ${row['인격명']} 속도 최대 ${row['속도(최대)']} → ${hi}`); }
  skills.forEach((s, i) => {
    const h = SKILL_HEADERS[i];
    const have = { name: String(skillRow[h.name]), sin: skillRow[h.sin], type: skillRow[h.type] };
    if (s.type && have.type !== s.type) { setCell('SkillData', id, h.type, s.type); gSkillType.push(`${id} ${row['인격명']} 스킬${i + 1} ${have.name}: ${have.type || '(빈칸)'} → ${s.type}`); }
    if (s.sin && have.sin !== s.sin) { setCell('SkillData', id, h.sin, s.sin); gSkillSin.push(`${id} ${row['인격명']} 스킬${i + 1} ${have.name}: ${have.sin || '(빈칸)'} → ${s.sin}`); }
    if (!s.name || have.name === s.name) return;
    if (norm(have.name) === norm(s.name)) nSkillSpacing.push(`${id} 스킬${i + 1}: ${have.name} (게임: ${s.name})`);
    else if (hanjaOnly(have.name, s.name)) nSkillHanja.push(`${id} 스킬${i + 1}: ${have.name} (게임: ${s.name})`);
    else { setCell('SkillData', id, h.name, s.name); gSkillName.push(`${id} ${row['인격명']} 스킬${i + 1}: ${have.name} → ${s.name}`); }
  });
}
const clientIds = new Set(persons.map((c) => String(c.id)));
for (const id of charRows.keys()) if (!clientIds.has(id)) nIdentityOnly.push(`${id} ${charRows.get(id)['인격명']}: 시트에만 있음`);

// Side files that list every identity by hand.
const gSideIdentity = group('도감 보조 파일에 없는 기존 인격');
const nKeywordDiff = note('archive-skill-keywords.js가 규칙과 다른 인격 (손으로 고른 예외일 수 있음)');
const nCoinDiff = note('archive-skill-coins.js가 게임 값과 다른 인격');
const nSchemaDiff = note('archive-schema-data.js가 게임 목록과 다른 인격');
const nSlugMissing = note('도감 주소(slug)가 없는 인격');
for (const c of persons) {
  const id = String(c.id);
  if (!charRows.has(id) || newIdentityIds.includes(id)) continue;
  const title = charRows.get(id)['인격명'];
  const skillIds = (c.attributeList || []).slice(0, 3).map((a) => a.skillId);
  if (archiveKeywords) {
    const want = skillIds.map(skillTerms);
    if (!archiveKeywords[id]) { (plan.files['archive-skill-keywords.js'] ||= { append: [] }).append.push(`  ${id}: ${JSON.stringify(want)},`); gSideIdentity.push(`${id} ${title}: archive-skill-keywords.js`); }
    else if (JSON.stringify(archiveKeywords[id]) !== JSON.stringify(want)) nKeywordDiff.push(`${id} ${title}: ${JSON.stringify(archiveKeywords[id])} (규칙: ${JSON.stringify(want)})`);
  }
  if (archiveCoins) {
    const want = skillIds.map(skillCoins);
    if (!archiveCoins[id]) { (plan.files['archive-skill-coins.js'] ||= { append: [] }).append.push(`  ${id}: ${JSON.stringify(want)},`); gSideIdentity.push(`${id} ${title}: archive-skill-coins.js`); }
    else if (JSON.stringify(archiveCoins[id]) !== JSON.stringify(want)) nCoinDiff.push(`${id} ${title}: ${JSON.stringify(archiveCoins[id])} (게임: ${JSON.stringify(want)})`);
  }
  if (schemaData && catalog) {
    const want = schemaEntry(id), have = schemaData.identities[id];
    if (want && !have) { (plan.files['archive-schema-data.js'] ||= { identities: [] }).identities.push({ id, value: jsValue(want), comment: title }); gSideIdentity.push(`${id} ${title}: archive-schema-data.js`); }
    else if (want && JSON.stringify(have) !== JSON.stringify(want)) nSchemaDiff.push(`${id} ${title}: ${JSON.stringify(have)} (게임: ${JSON.stringify(want)})`);
  }
  if (!slugMap[title]) nSlugMissing.push(`${id} ${title}${derivedSlug(c) ? ` (추정: ${derivedSlug(c)})` : ''}`);
}
if (schemaData && catalog && plan.files['archive-schema-data.js']) {
  const cost = new Map(Object.entries(schemaData.identities).map(([id, v]) => [id, v[0]]));
  for (const item of plan.files['archive-schema-data.js'].identities) cost.set(item.id, schemaEntry(item.id)[0]);
  const spread = Array.from({ length: 7 }, (_, n) => [...cost.values()].filter((v) => v === n).length);
  plan.todo.push(`scripts/check-schemacraft.js의 코스트별 인원 기대값을 [${spread.join(', ')}] 로 고치세요 (적용 후 npm run check:schemacraft 로 확인).`);
}

if (flag('--selftest')) {
  const both = persons.filter((c) => charRows.has(String(c.id)));
  const rate = (label, same) => selftest.push(`${label}: ${both.filter(same).length} / ${both.length}`);
  rate('인격명 조합', (c) => identityTitle(c) === charRows.get(String(c.id))['인격명']);
  rate('소속 유도', (c) => { const r = charRows.get(String(c.id)); return derivedAssociations(c).join() === [r['소속1'], r['소속2'], r['소속3']].filter(Boolean).join(); });
  rate('키워드(게임 순서 그대로)', (c) => { const r = charRows.get(String(c.id)); return derivedKeywords(c).join() === [r['키워드1'], r['키워드2'], r['키워드3']].filter(Boolean).join(); });
  if (personEn) rate('도감 주소(slug) 규칙', (c) => derivedSlug(c) === slugMap[charRows.get(String(c.id))['인격명']]);
  if (archiveKeywords) rate('도감 스킬 키워드 규칙', (c) => JSON.stringify(archiveKeywords[c.id]) === JSON.stringify(c.attributeList.slice(0, 3).map((a) => skillTerms(a.skillId))));
  if (archiveCoins) rate('스킬 위력·코인', (c) => JSON.stringify(archiveCoins[c.id]) === JSON.stringify(c.attributeList.slice(0, 3).map((a) => skillCoins(a.skillId))));
  if (schemaData && catalog) rate('도상구축 코스트·팩', (c) => JSON.stringify(schemaData.identities[c.id]) === JSON.stringify(schemaEntry(c.id)));
}

// ───────────────────────── E.G.O
const egoRows = SHEETS.EGOData.rows;
const egoLoc = firstById(locRows(KO, /^Egos/));
const egoCost = (list) => (list || []).filter((x) => x.num > 0).map((x) => `${SIN[x.attributeType]} x${x.num}`);
const egoClient = staticRows('ego')
  .filter((r) => !r.hidden && r.characterId >= 1 && r.characterId <= 12)
  .sort((a, b) => a.id - b.id)
  .map((c) => ({ c, name: (egoLoc.get(c.id) || {}).name || '', sinner: SINNER[c.characterId] }));
// Pass 1: same sinner and same name with its hanja ("적안" and "적안(開)" are different E.G.O).
// Pass 2: what is left, by the name without hanja ("착영휘도" = "착영휘도[着影揮刀]").
const egoLeft = new Set(egoRows.map((r) => r.ID));
const egoMatch = new Map();
for (const key of [(n) => norm(n), (n) => stripHanja(norm(n))]) {
  for (const e of egoClient) {
    if (!e.name || egoMatch.has(e.c.id)) continue;
    const hits = egoRows.filter((r) => egoLeft.has(r.ID) && r['수감자'] === e.sinner && key(r['이름']) === key(e.name));
    if (hits.length > 1) fail(`E.G.O 이름이 겹칩니다: ${e.sinner} ${e.name}`);
    if (hits.length) { egoMatch.set(e.c.id, hits[0]); egoLeft.delete(hits[0].ID); }
  }
}
const gEgoBasic = group('E.G.O 등급·속성·자원');
const gEgoEffect = group('E.G.O 효과 문구');
const gNewEgo = group('새 E.G.O');
const nEgoName = note('게임과 표기가 다른 E.G.O 이름 (정답 문자열이라 유지)');
const nEgoOnly = note('시트에만 있거나 한글 이름이 아직 없는 E.G.O');
let nextEgoId = Math.max(0, ...egoRows.map((r) => Number(r.ID) || 0));
for (const { c, name, sinner } of egoClient) {
  if (!name) { nEgoOnly.push(`${c.id}: 게임에는 있지만 한글 이름이 없음`); continue; }
  const top = skillTop(c.awakeningSkillId);
  const sin = SIN[top.attributeType] || '', cost = egoCost(c.requirementList);
  const effect = skillEffect(skillLoc.get(Number(c.awakeningSkillId)));
  const row = egoMatch.get(c.id);
  if (!row) {
    nextEgoId += 1;
    const index = plan.rows.EGOData.length;
    plan.rows.EGOData.push({
      label: `${nextEgoId} ${sinner} ${name} (게임 ${c.id})`,
      cells: [str('A', nextEgoId), str('B', name), str('C', sinner), str('D', c.egoType), str('E', sin), str('F', cost.join(', ')), str('G', ''), str('H', effect), str('I', `./images/ego/${nextEgoId}.webp`)],
    });
    plan.images.push({ from: `Sprite/Unit/EgoCG/${c.id}_cg.png`, to: `images/ego/${nextEgoId}.webp`, size: [1024, 1024], alpha: true });
    plan.todo.push(`rows.EGOData[${index}] ${sinner} ${name}: 키워드(G열)를 입력하세요. Limbus Deck E.G.O 페이지의 배지 표기를 따릅니다 (예: 진동 (부여), 호흡 (강화)).`);
    gNewEgo.push(`${nextEgoId} ${sinner} ${name} · ${c.egoType} ${sin} · ${cost.join(', ')} · ${isoDate(c.updatedDate)}`);
    continue;
  }
  if (name !== row['이름']) nEgoName.push(`${row.ID}: ${row['이름']} (게임: ${name})`);
  if (c.egoType && row['등급'] !== c.egoType) { setCell('EGOData', row.ID, '등급', c.egoType); gEgoBasic.push(`${row.ID} ${row['이름']} 등급 ${row['등급']} → ${c.egoType}`); }
  if (sin && row['속성'] !== sin) { setCell('EGOData', row.ID, '속성', sin); gEgoBasic.push(`${row.ID} ${row['이름']} 속성 ${row['속성']} → ${sin}`); }
  const haveCost = String(row['자원']).split(',').map((s) => s.trim()).filter(Boolean);
  if (cost.length && [...haveCost].sort().join() !== [...cost].sort().join()) { setCell('EGOData', row.ID, '자원', cost.join(', ')); gEgoBasic.push(`${row.ID} ${row['이름']} 자원 ${row['자원']} → ${cost.join(', ')}`); }
  if (effect && tidy(effect) !== tidy(row['효과'])) { setCell('EGOData', row.ID, '효과', effect); gEgoEffect.push(`${row.ID} ${row['수감자']} ${row['이름']}`); }
}
for (const id of egoLeft) { const r = egoRows.find((x) => x.ID === id); nEgoOnly.push(`${id} ${r['수감자']} ${r['이름']}: 시트에만 있음`); }

// ───────────────────────── gifts
const giftSheet = SHEETS.EGOGiftData.rows;
const giftLoc = firstById(locRows(KO, /^EGOgift/));
const giftClient = [...staticRows('ego-gift-mirrordungeon').map((r) => ({ ...r, md: true })), ...staticRows('ego-gift').map((r) => ({ ...r, md: false }))];
const tierOf = (r) => {
  const tags = r.tag || [];
  if (tags.includes('TIER_EX')) return 'EX';
  return { TIER_1: 'Ⅰ', TIER_2: 'Ⅱ', TIER_3: 'Ⅲ', TIER_4: 'Ⅳ', TIER_5: 'Ⅴ' }[tags.find((t) => /^TIER_\d$/.test(t))] || '';
};
const byGiftName = new Map();
for (const c of giftClient) {
  const n = giftLoc.get(c.id);
  if (!n || !n.name) continue;
  const key = norm(n.name);
  if (!byGiftName.has(key)) byGiftName.set(key, []);
  byGiftName.get(key).push(c);
}
// Several client gifts can share a name. Prefer the Mirror Dungeon one (ids 9000–9999), then the one with enhancement levels.
const giftRank = (c) => [c.id >= 9000 && c.id <= 9999 ? 1 : 0, c.md ? 1 : 0, (c.upgradeDataList || []).length];
const pickGift = (list) => [...list].sort((a, b) => {
  const x = giftRank(a), y = giftRank(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i];
  return a.id - b.id;
})[0];
const giftLevels = (c) => {
  const upgrades = c.upgradeDataList || [];
  return (upgrades.length ? upgrades.map((u) => giftLoc.get(u.localizeID)) : [giftLoc.get(c.id)]).filter(Boolean);
};
const giftEffect = (c) => { const levels = giftLevels(c); return levels.length ? lines(levels[levels.length - 1].desc).join('\n') : ''; };
const canEnhance = (list) => list.some((c) => (c.upgradeDataList || []).length > 1);
const enhPath = 'egoGiftEnhanceable.json', packPath = 'egoGiftLimitedPacks.json', giftFxPath = 'archive-gift-effects.js';
const enhanceable = new Set((fs.existsSync(path.join(ROOT, enhPath)) ? readJson(path.join(ROOT, enhPath)) : []).map(String));
const giftFx = loadScriptValue(giftFxPath, 'ARCHIVE_GIFT_EFFECTS');
const fxBlock = (id, name, c) => `  ${id}: [ // ${name} (${c.id})\n${giftLevels(c).map((l) => `    ${JSON.stringify(giftLevelText(l.desc))}`).join(',\n')}\n  ],`;
const loose = (s) => String(s).replaceAll('**', '').replace(/[\s.]/g, '');

const gGiftBasic = group('기프트 등급·속성·키워드');
const gGiftEffect = group('기프트 효과 문구');
const gGiftEnhance = group('기프트 강화 가능 표시');
const gGiftFx = group('도감 강화 단계별 설명에 없는 강화 가능 기프트');
const gNewGift = group('새 기프트');
const nGiftName = note('게임과 표기가 다른 기프트 이름 (정답 문자열이라 유지)');
const nGiftOnly = note('게임에서 찾지 못한 기프트');
const nGiftFxStale = note('도감 강화 단계별 설명(archive-gift-effects.js)이 현재 문구와 다른 기프트');
const usedGiftIds = new Set();
const enhAdd = [], enhRemove = [];
for (const r of giftSheet) {
  const list = byGiftName.get(norm(r['이름']));
  if (!list) { nGiftOnly.push(`${r.ID} ${r['이름']}`); continue; }
  list.forEach((c) => usedGiftIds.add(c.id));
  const c = pickGift(list);
  const gameName = giftLoc.get(c.id).name;
  const label = `${r.ID} ${r['이름'].replace(INVISIBLE, '')}`;
  if (gameName !== r['이름'].replace(INVISIBLE, '')) nGiftName.push(`${r.ID}: ${r['이름'].replace(INVISIBLE, '')} (게임: ${gameName})`);
  const effect = giftEffect(c), sin = SIN[c.attributeType] || '', tier = tierOf(c);
  const keyword = c.keyword === undefined ? null : (KEYWORD[c.keyword] ?? c.keyword);
  if (effect && tidy(effect) !== tidy(r['효과'])) { setCell('EGOGiftData', r.ID, '효과', effect); gGiftEffect.push(label); }
  if (sin && sin !== r['속성']) { setCell('EGOGiftData', r.ID, '속성', sin); gGiftBasic.push(`${label} 속성 ${r['속성'] || '(빈칸)'} → ${sin}`); }
  if (keyword !== null && keyword !== (r['키워드'] || '')) { setCell('EGOGiftData', r.ID, '키워드', keyword); gGiftBasic.push(`${label} 키워드 ${r['키워드'] || '(빈칸)'} → ${keyword || '(빈칸)'}`); }
  if (tier && tier !== r['등급']) { setCell('EGOGiftData', r.ID, '등급', tier); gGiftBasic.push(`${label} 등급 ${r['등급']} → ${tier}`); }
  const enhance = canEnhance(list);
  if (enhance && !enhanceable.has(r.ID)) { enhAdd.push(r.ID); gGiftEnhance.push(`${label}: 강화 가능으로`); }
  if (!enhance && enhanceable.has(r.ID)) { enhRemove.push(r.ID); gGiftEnhance.push(`${label}: 강화 불가로`); }
  if (giftFx) {
    const best = [...list].sort((a, b) => (b.upgradeDataList || []).length - (a.upgradeDataList || []).length)[0];
    if (enhance && !giftFx[r.ID]) { (plan.files[giftFxPath] ||= { append: [] }).append.push(fxBlock(r.ID, r['이름'].replace(INVISIBLE, ''), best)); gGiftFx.push(label); }
    else if (giftFx[r.ID]) {
      const want = giftLevels(giftFx[r.ID].length > 1 ? best : c).map((l) => giftLevelText(l.desc));
      const have = giftFx[r.ID];
      if (have.length !== (have.length > 1 ? want.length : 1) || have.some((text, i) => loose(text) !== loose(want[i] || ''))) nGiftFxStale.push(label);
    }
  }
}
// New gifts: everything in the Mirror Dungeon gift files with a Korean name and no sheet row.
let nextGiftId = Math.max(0, ...giftSheet.map((r) => Number(r.ID) || 0));
const seenNew = new Set();
for (const c of giftClient.filter((x) => x.md).sort((a, b) => a.id - b.id)) {
  const n = giftLoc.get(c.id);
  if (!n || !n.name || usedGiftIds.has(c.id) || seenNew.has(norm(n.name))) continue;
  seenNew.add(norm(n.name));
  const list = byGiftName.get(norm(n.name));
  const pick = pickGift(list);
  nextGiftId += 1;
  const id = String(nextGiftId), enhance = canEnhance(list);
  plan.rows.EGOGiftData.push({
    label: `${id} ${n.name} (게임 ${pick.id}, ${pick.__file})`,
    cells: [num('A', id), str('B', n.name), str('C', tierOf(pick)), str('D', SIN[pick.attributeType] || ''), str('E', KEYWORD[pick.keyword] ?? ''), str('F', giftEffect(pick)), str('G', `./images/ego-gifts/${id}.webp`)],
  });
  plan.images.push({ from: `Sprite/EgoGiftIcon/${pick.id}.tex.png`, to: `images/ego-gifts/${id}.webp`, size: [256, 256], alpha: true });
  ((plan.files[packPath] ||= { add: {} }).add)[id] = [];
  if (enhance) {
    enhAdd.push(id);
    const best = [...list].sort((a, b) => (b.upgradeDataList || []).length - (a.upgradeDataList || []).length)[0];
    if (giftFx) (plan.files[giftFxPath] ||= { append: [] }).append.push(fxBlock(id, n.name, best));
  }
  gNewGift.push(`${id} ${n.name} · ${tierOf(pick)} ${SIN[pick.attributeType] || '-'} ${KEYWORD[pick.keyword] || '-'} · ${enhance ? '강화 가능' : '강화 불가'} · ${pick.__file}`);
}
if (plan.rows.EGOGiftData.length) plan.todo.push(`새 기프트 ${plan.rows.EGOGiftData.length}종의 전용 팩을 확인하세요. files["${packPath}"].add 에 빈 목록으로 들어 있습니다 (어느 팩에서나 나오면 그대로 둡니다).`);
if (enhAdd.length || enhRemove.length) plan.files[enhPath] = { listAdd: enhAdd, listRemove: enhRemove };

// ───────────────────────── every sheet: invisible characters
const gInvisible = group('보이지 않는 문자가 섞인 셀');
for (const [name, { rows, cols }] of Object.entries(SHEETS)) {
  for (const r of rows) {
    for (const [header, value] of Object.entries(r)) {
      if (header === 'ID' || typeof value !== 'string' || !cols[header] || value.replace(INVISIBLE, '') === value) continue;
      if (plan.set[name].some((s) => s.id === r.ID && s.header === header)) continue;
      setCell(name, r.ID, header, value.replace(INVISIBLE, ''));
      gInvisible.push(`${name} ${r.ID} ${header}`);
    }
  }
}

// ───────────────────────── images still to export
const missingImages = plan.images.filter((im) => !fs.existsSync(path.join(EXPORT, im.from)));
if (missingImages.length) {
  const pattern = missingImages.map((im) => im.from.replace(/\.tex\.png$|\.png$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  plan.todo.push(`새 이미지 ${missingImages.length}장을 게임에서 먼저 꺼내세요: ${TOOL} export "(${pattern})\\."`);
}
const markup = JSON.stringify([plan.set, plan.rows]).match(/<\/?(style|color|noparse|link|size|sprite)[^>]{0,30}>|\{\d\}/g);
if (markup) plan.todo.push(`문구에 게임 마크업이 남았습니다: ${[...new Set(markup)].join(' ')}`);
if (unresolved.size) plan.todo.push(`한글 이름을 찾지 못한 태그가 있습니다 (현지화 파일을 새로 받으세요): ${[...unresolved].map((t) => `[${t}]`).join(' ')}`);

// ───────────────────────── output
for (const key of Object.keys(plan.files)) {
  const f = plan.files[key];
  if ((f.append && !f.append.length) || (f.identities && !f.identities.length)) delete plan.files[key];
}
const cells = Object.values(plan.set).reduce((n, list) => n + list.length, 0);
const newRows = Object.values(plan.rows).reduce((n, list) => n + list.length, 0);
const LIMIT = flag('--full') ? Infinity : 8;
const show = (items) => {
  for (const item of items.slice(0, LIMIT)) console.log(`    ${item}`);
  if (items.length > LIMIT) console.log(`    … 외 ${items.length - LIMIT}건 (--full)`);
};
console.log(`게임: 인격 ${persons.length} · E.G.O ${egoClient.length} / 시트: 인격 ${charRows.size} · E.G.O ${egoRows.length} · 기프트 ${giftSheet.length}`);
const changed = groups.filter((g) => g.items.length);
if (!changed.length) console.log('\n게임과 다른 것이 없습니다.');
for (const g of changed) {
  console.log(`\n■ ${g.label} ${g.items.length}`);
  show(g.items);
}
const kept = notes.filter((g) => g.items.length);
if (kept.length) {
  console.log('\n그대로 두는 것 (자동으로 바꾸지 않음)');
  for (const g of kept) {
    console.log(`  · ${g.label} ${g.items.length}`);
    if (flag('--full')) show(g.items);
  }
}
if (selftest.length) console.log(`\n유도 규칙이 기존 데이터를 재현하는 정도\n${selftest.map((s) => `  · ${s}`).join('\n')}`);
if (plan.todo.length) {
  console.log(`\n적용 전에 확인할 것 ${plan.todo.length} (계획 파일을 고친 뒤 todo에서 지우세요)`);
  plan.todo.forEach((t) => console.log(`  - ${t}`));
}
fs.mkdirSync(path.dirname(PLAN), { recursive: true });
fs.writeFileSync(PLAN, `${JSON.stringify(plan, null, 1)}\n`, 'utf8');
console.log(`\n바꿀 셀 ${cells} · 새 행 ${newRows} · 새 이미지 ${plan.images.length} · 보조 파일 ${Object.keys(plan.files).length}`);
console.log(`계획 파일: ${path.relative(process.cwd(), PLAN) || PLAN}`);
if (cells || newRows || plan.images.length || Object.keys(plan.files).length) console.log('적용: node scripts/game-extract/content-apply.js   (미리 보기: --dry)');

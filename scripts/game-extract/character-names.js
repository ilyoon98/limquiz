#!/usr/bin/env node
'use strict';
/**
 * Compares the character quiz names (visualQuizCharacterReview.json) with the names the game
 * shows in story dialogue and prints the rows whose game name is not an accepted answer.
 * Changes nothing.
 *
 * A portrait is tied to its name through the game's story model table: portrait file ->
 * model code (scenario-asset, exported by limbus_extract.py) -> the name shown on the dialogue
 * lines that use that model (StoryData in the Korean branch of Limbus-Localization-Files).
 * The workflow is in README.md ("인물 퀴즈 이름을 게임과 맞추기").
 */
const fs = require('fs');
const path = require('path');

const USAGE = `node scripts/game-extract/character-names.js [options]

  --loc-ko <dir>   Korean branch of Limbus-Localization-Files (default: .game-extract/loc/Korean)
  --export <dir>   export folder of limbus_extract.py (default: .game-extract/export)
  --root <dir>     repository to compare (default: this one)
  --all            also list the rows the game data cannot confirm`;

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
const KO = opt('--loc-ko', path.join(REPO, '.game-extract', 'loc', 'Korean'));
const MODELS = path.join(EXPORT, 'StaticData', 'static-data', 'scenario-asset', 'ScenarioModelCodeAddressable.json');
const STORY = path.join(KO, 'StoryData');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
for (const [what, target] of [['model table', MODELS], ['story text', STORY]]) {
  if (!fs.existsSync(target)) {
    console.error(`${what} not found: ${target}\n\n${USAGE}`);
    process.exit(1);
  }
}

// Same comparison as the quiz: letters and digits only, case ignored.
const key = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const base = (text) => String(text || '').replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').trim();
const unknown = (text) => /^[?？■\s]+$/.test(text);

const models = readJson(MODELS).assetData;
const modelNames = new Map(readJson(path.join(KO, 'ScenarioModelCodes-AutoCreated.json')).dataList.map((row) => [row.id, row.name]));

// model code -> names shown on its dialogue lines, with line counts
const shownBy = new Map();
for (const file of fs.readdirSync(STORY)) {
  if (!file.endsWith('.json')) continue;
  let lines;
  try {
    lines = readJson(path.join(STORY, file)).dataList || [];
  } catch {
    continue;
  }
  for (const line of lines) {
    if (!line.model) continue;
    // A line without its own name tag shows the model's default name.
    const name = line.teller || modelNames.get(line.model) || line.model;
    if (!shownBy.has(line.model)) shownBy.set(line.model, new Map());
    const names = shownBy.get(line.model);
    names.set(name, (names.get(name) || 0) + 1);
  }
}

const index = (field) => {
  const map = new Map();
  for (const model of models) {
    const value = String(model[field] || '').toLowerCase();
    if (!value) continue;
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(model);
  }
  return map;
};
const byPortrait = index('portraitSpritePath');
const byFile = index('fileName');

const modelsOf = (file) => {
  const stem = file.replace(/\.png$/i, '').toLowerCase();
  // Wiki downloads are named "<English name> StoryLog.png".
  const wiki = / storylog$/.test(stem) ? stem.replace(/ storylog$/, '').replace(/^the /, '') : '';
  return byPortrait.get(stem) || byFile.get(stem) || byFile.get(stem.replace(/^storylog_/, ''))
    || (wiki && (byPortrait.get(`storylog_${wiki.replace(/ /g, '_')}`) || byFile.get(wiki.replace(/ /g, '')))) || [];
};

const groups = { differ: [], same: [], unnamed: [], unlinked: [] };
for (const row of readJson(path.join(ROOT, 'visualQuizCharacterReview.json'))) {
  if (row.excluded) continue;
  const linked = modelsOf(row.file);
  const shown = new Map();
  for (const model of linked) for (const [name, count] of shownBy.get(model.name) || []) shown.set(name, (shown.get(name) || 0) + count);
  const names = [...shown].filter(([name]) => !unknown(name)).sort((a, b) => b[1] - a[1]);
  const entry = { row, names, defaults: [...new Set(linked.map((model) => model.krname).filter(Boolean))] };
  if (!linked.length) groups.unlinked.push(entry);
  else if (!names.length) groups.unnamed.push(entry);
  else if ([row.name, base(row.name), ...(row.aliases || [])].some((name) => key(name) === key(names[0][0]))) groups.same.push(entry);
  else groups.differ.push(entry);
}

const describe = ({ row, names, defaults }) => {
  const answers = row.aliases && row.aliases.length ? ` [${row.aliases.join(', ')}]` : '';
  const game = names.length ? names.slice(0, 4).map(([name, count]) => `${name}×${count}`).join(', ') : defaults.length ? `(대사 이름표 없음) 모델 이름: ${defaults.join(', ')}` : '(게임 자료 없음)';
  return `  ${row.file} | 퀴즈: ${row.name}${answers} | 게임: ${game}`;
};

console.log(`인물 ${groups.differ.length + groups.same.length + groups.unnamed.length + groups.unlinked.length}명 · 게임 이름을 정답으로 받음 ${groups.same.length} · 받지 않음 ${groups.differ.length} · 이름표 없음 ${groups.unnamed.length} · 연결 안 됨 ${groups.unlinked.length}`);
console.log('\n게임에서 가장 많이 표시되는 이름을 정답으로 받지 않는 행');
for (const entry of groups.differ) console.log(describe(entry));
if (flag('--all')) {
  console.log('\n대사에 이름표가 없는 행');
  for (const entry of groups.unnamed) console.log(describe(entry));
  console.log('\n게임 모델 표와 연결되지 않는 행');
  for (const entry of groups.unlinked) console.log(describe(entry));
} else {
  console.log(`\n확인할 수 없는 행 ${groups.unnamed.length + groups.unlinked.length}개는 --all 로 볼 수 있습니다.`);
}

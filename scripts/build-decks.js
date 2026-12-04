const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const workbook = XLSX.readFile(path.join(root, 'CharacterTable.xlsx'));
const slotCount = 12;
const keywordCols = ['Keyword1', 'Keyword2', 'Keyword3', 'Keyword4'];

function readRows(name) {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`시트 "${name}"를 찾을 수 없습니다.`);
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

function clean(value) {
  return String(value ?? '').trim();
}

function readUrl(value, label) {
  const text = clean(value);
  if (!text) return undefined;
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`${label}: 올바른 HTTPS 주소를 입력해 주세요.`);
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error(`${label}: 올바른 HTTPS 주소를 입력해 주세요.`);
  }
  return url;
}

function readYouTubeUrl(value, label) {
  const url = readUrl(value, label);
  if (!url) return undefined;
  const videoHosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'];
  let videoId;
  if (url.hostname === 'youtu.be') {
    videoId = url.pathname.slice(1);
  } else if (videoHosts.includes(url.hostname)) {
    videoId = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)$/)?.[1];
  }
  if (!/^[\w-]{11}$/.test(videoId ?? '')) throw new Error(`${label}: YouTube 영상 주소를 입력해 주세요.`);
  return `https://www.youtube.com/watch?v=${videoId}`;
}

const charRows = readRows('CharacterData').filter(row => clean(row.ID));
const charById = new Map(charRows.map(row => [Number(row.ID), row]));
const sinnerNames = new Set(charRows.map(row => clean(row['수감자'])));

const infoById = new Map();
for (const row of readRows('DeckInfo')) {
  if (!clean(row.ID)) continue;
  const id = Number(row.ID);
  if (!Number.isSafeInteger(id) || id < 1 || infoById.has(id)) {
    throw new Error(`DeckInfo ID ${row.ID}: 양의 정수를 중복 없이 사용해 주세요.`);
  }
  const deckName = clean(row.Name);
  if (!deckName) throw new Error(`DeckInfo ID ${id}: 덱 이름이 비어 있습니다.`);
  const sourceUrl = readUrl(row.SourceURL, `DeckInfo ID ${id} SourceURL`)?.href;
  const youtubeUrl = readYouTubeUrl(row.YouTubeURL, `DeckInfo ID ${id} YouTubeURL`);
  const keywords = keywordCols.map(col => clean(row[col])).filter(Boolean);
  infoById.set(id, { deckName, sourceUrl, youtubeUrl, keywords });
}

const slotsById = new Map();
for (const row of readRows('DeckData')) {
  if (!clean(row.ID)) continue;
  const id = Number(row.ID);
  if (!infoById.has(id)) throw new Error(`DeckData ID ${row.ID}: 연결할 DeckInfo 행이 없습니다.`);

  const 수감자 = clean(row['수감자']);
  const type = clean(row.Type);
  const order = Number(row['순서']);
  const charId = Number(row['인격명']);
  const identity = charById.get(charId);
  const label = `DeckData ID ${id} (${수감자})`;

  if (!sinnerNames.has(수감자)) throw new Error(`${label}: 알 수 없는 수감자입니다.`);
  if (!['Main', 'Sub', 'Null'].includes(type)) throw new Error(`${label}: 알 수 없는 Type입니다.`);
  if (type === 'Null' ? charId !== 0 : clean(identity?.['수감자']) !== 수감자 || !clean(identity?.['인격명'])) {
    throw new Error(`${label}: 인격 ID ${row['인격명']}을 확인해 주세요.`);
  }
  if (type !== 'Main' && order !== 0) throw new Error(`${label}: Sub와 Null의 순서는 0이어야 합니다.`);

  const 인격명 = type === 'Null' ? null : clean(identity['인격명']);
  if (!slotsById.has(id)) slotsById.set(id, []);
  slotsById.get(id).push({ 수감자, 인격명, type, order });
}

const decks = [];
const deckKeywords = {};
for (const [id, { deckName, sourceUrl, youtubeUrl, keywords }] of infoById) {
  const slots = slotsById.get(id) ?? [];
  if (slots.length !== slotCount || new Set(slots.map(slot => slot.수감자)).size !== slotCount) {
    throw new Error(`DeckData ID ${id} (${deckName}): 수감자 12명의 행을 각각 하나씩 입력해 주세요.`);
  }

  const activeCount = slots.filter(slot => slot.type !== 'Null').length;
  const orders = slots.filter(slot => slot.type === 'Main').map(slot => slot.order);
  if (orders.some(order => !Number.isInteger(order) || order < 1 || order > activeCount) || new Set(orders).size !== orders.length) {
    throw new Error(`DeckData ID ${id} (${deckName}): Main 순서는 1~${activeCount} 사이에서 중복 없이 입력해 주세요.`);
  }

  decks.push({ id, deckName, slots, sourceUrl, youtubeUrl });
  deckKeywords[id] = { 덱이름: deckName, keywords };
}

fs.writeFileSync(path.join(root, 'decks.json'), JSON.stringify(decks), 'utf8');
console.log(`✓ decks.json 생성 완료: ${decks.length}개 덱`);
fs.writeFileSync(path.join(root, 'deckKeywords.json'), JSON.stringify(deckKeywords), 'utf8');
console.log(`✓ deckKeywords.json 생성 완료: ${Object.keys(deckKeywords).length}개 덱`);

const fs = require('fs');
const vm = require('vm');
const assert = require('node:assert/strict');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
function extract(name) {
  const start = source.lastIndexOf(`    function ${name}(`);
  assert(start >= 0, `Missing ${name}`);
  const lineEnd = source.indexOf('\n', start);
  const end = source.slice(start, lineEnd).trimEnd().endsWith('}') ? lineEnd : source.indexOf('\n    }', start) + 6;
  return source.slice(start, end);
}
function extractConstant(name) {
  const declaration = source.split('\n').find(line => line.startsWith(`    const ${name} = `));
  assert(declaration, `Missing ${name}`);
  return declaration;
}
const names = ['gqGiftMetrics', 'gqHintDefs', 'gqGuessInfo', 'gqGuessRowHTML', 'gqEffectDiscoveries', 'gqEffectClueChunks', 'gqPickGift', 'gqSaveDailyState', 'gqTotalHints'];
const defsStart = source.indexOf('    const GQ_HINT_DEFS');
const defsEnd = source.indexOf('    function gqIsRandomMode', defsStart);
vm.runInNewContext(`
${source.slice(defsStart, defsEnd)}
const GQ_MAX_EFFECT_CLUES=6, GQ_DAILY_STORAGE_KEY='test';
${extractConstant('DIRECTIVE_BALANCE_VERSION')}
const ENKEPHALIN_ALLOCATION={egogift:15};
let gqMode='daily',gqGift={ID:1,'이름':'기프트','등급':'IV','키워드':'출혈','조건속성':['분노'],'아이콘':'images/test.webp','효과':'출혈 효과.','전용팩':['한정 팩']};
const EGO_GIFTS=[gqGift];
let gqOpenedHints=new Set(),gqEffectRevealCount=0,gqGuessHistory=[{gift:gqGift}],gqNameDone=false,gqNameGaveUp=false,gqSubmitCount=0,gqHintsUsed=0,gqLastRecord=null,gqResultSaved=false,gqWrongGuesses=new Set();
let saved;const localStorage={setItem:(k,v)=>saved=JSON.parse(v)};
const getDailyDateKey=()=> '2026-10-01',getDailyAnswer=()=>EGO_GIFTS[0],gqLoadDailyState=()=>saved,gqFindTodayRecord=()=>null,sqNormName=s=>s,escapeHtml=s=>String(s);
${names.map(extract).join('\n')}
let dailyRow;
for (const mode of ['daily','random']) {
 gqMode=mode;
 assert.equal(gqHintDefs().map(x=>x.key).join(','),'grade,keyword,enhanceable,nameLength,affinities,packs,image');
 assert.equal(gqEffectClueChunks(gqGift['효과'],gqGift).join(''),'출혈 효과.');
 assert.equal(gqEffectDiscoveries().keyword,false);
 assert.equal(gqEffectDiscoveries().affinities.size,0);
 const row=gqGuessRowHTML({gift:gqGift},0);
 assert(row.includes('<img') && row.includes('TRY 1'));
 assert(!/eq-judge-cell (hit|miss)|정확히|불일치|↑|↓/.test(row));
 assert.equal(gqGuessInfo(gqGift).map(x=>x.label).join(','),'등급,키워드,강화 가능,이름 길이,조건 속성');
 if(mode==='daily')dailyRow=row;else assert.equal(row,dailyRow);
}
gqMode='daily';gqOpenedHints=new Set(['packs','keyword','affinities']);gqSaveDailyState(false);gqPickGift();
assert(gqOpenedHints.has('packs'));assert.equal(gqTotalHints(),3);assert.equal(gqGuessHistory.length,1);
assert.equal(gqGuessRowHTML(gqGuessHistory[0],0),dailyRow);
assert(gqEffectDiscoveries().keyword);assert(gqEffectDiscoveries().affinities.has('분노'));
EGO_GIFTS.unshift({ ID:2, '이름':'새 기프트' });
gqPickGift();
assert.equal(gqGift.ID,1);
assert.equal(gqGuessHistory.length,1);
`, {assert});
const giftCatalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'egoGiftData.json'), 'utf8'));
const parentheticalEffect = giftCatalog.find(gift => String(gift.ID) === '463')['효과'];
const effectChunks = vm.runInNewContext(`${extractConstant('GQ_MAX_EFFECT_CLUES')}\n${extract('gqEffectClueChunks')}\ngqEffectClueChunks`);
assert.equal(effectChunks(parentheticalEffect).join('|'), parentheticalEffect);
const nestedEffect = 'E.G.O 피해 3.5 증가 (조건 충족 시. (중첩 조건?)\n턴당 1회).';
assert.equal(effectChunks(`${nestedEffect} 다음 효과.\r\n별도 효과!`).join('|'), `${nestedEffect}|다음 효과.|별도 효과!`);
const longNote = `(조건 설명. ${'추가 조건 '.repeat(32).trim()})`;
assert(effectChunks(`${'효과 설명 '.repeat(30)}${longNote}`).some(chunk => chunk.includes(longNote)));
assert(!extract('gqRenderCard').includes('eq-wordle-legend'));
assert(!extract('gqRenderResult').includes('gqJudgeCode'));
assert(!extract('buildEgoGiftCardHTML').includes('deck-card-cell'));
vm.runInNewContext(`
let gqNameDone=false,gqNameGaveUp=false,gqMode='random',gqSubmitCount=6;
const ENKEPHALIN_ALLOCATION={egogift:15},gqTotalHints=()=>0;
const gqGift={ID:99},wrongGift={ID:7},gqWrongGuesses=new Set(),gqGuessHistory=Array.from({length:6},()=>({gift:{}}));
const input={value:'다른 기프트',focus:()=>{}},hint={style:{}};
const document={getElementById:id=>id==='gq-name-inp'?input:id==='gq-name-hint'?hint:{},querySelector:()=>null,querySelectorAll:()=>[]};
const sqNormName=s=>s,gqFindGiftByName=()=>wrongGift,gqGuessBoardHTML=()=>'',gqRenderHintPanel=()=>{},gqRenderEffectClue=()=>{},gqEffectClueVisibleCount=()=>0,updateGqCardState=()=>{},animSlideIn=()=>{};
${extract('gqCheckName')}
gqCheckName();assert.equal(gqSubmitCount,7);assert.equal(gqNameDone,false);
`,{assert});
vm.runInNewContext(`
let gqSubmitCount=7,gqNameDone=false,gqMode='random',gqHintsUsed=0;
const ENKEPHALIN_ALLOCATION={egogift:15},gqEffectClueVisibleCount=()=>0,gqRenderEffectClue=()=>{};
const gqOpenedHints=new Set(),gqTotalHints=()=>gqOpenedHints.size,gqHintDefs=()=>[{key:'image'}],managerGradeFor=cost=>cost>=9?'ZAYIN':'TETH',gqRenderHintPanel=()=>{},gqAnimateHintReveal=()=>{},document={querySelector:()=>null};
${extract('gqCanOpenImageHint')}
${extract('gqOpenHint')}
assert.equal(gqCanOpenImageHint(),false);gqOpenHint('image');assert.equal(gqOpenedHints.size,0);
gqSubmitCount=8;assert(gqCanOpenImageHint());gqOpenHint('image');assert(gqOpenedHints.has('image'));assert.equal(gqHintsUsed,1);
`,{assert});
const effectUI=extract('gqEffectClueHTML');
assert(effectUI.indexOf('{action}') < effectUI.indexOf('class="gq-clue-body"'));
assert(!effectUI.includes('아직 공개한 효과 기록'));
assert(!effectUI.includes('필요한 만큼 다음 기록'));
assert(!extract('gqRenderCard').includes('GIFT TRAINING'));
assert(!extract('gqRenderCard').includes('횟수 제한'));
assert(extract('gqCheckName').includes('ENKEPHALIN_ALLOCATION.egogift'));
assert(!extract('gqRenderCard').includes('남은 기회'));
assert(!extract('gqGuessBoardHTML').includes('남은 추측'));
assert(extract('gqHintValueHTML').includes('gq-hint-image'));
console.log('PASS: daily/random hint order, separate packs, neutral TRY images, explicit effect hints, daily save/reload, share cards, script syntax');

// The two modes must render the same hints/effect controls for the same game state.
vm.runInNewContext(`
let gqMode='daily',gqSubmitCount=8,gqOpenedHints=new Set(),gqEffectRevealCount=0;
const gqGift={'이름':'예시','아이콘':'test.webp','효과':'첫 효과. 다음 효과.','키워드':'출혈','조건속성':[],'전용팩':['새벽 뒤 꿰뚫어 오는 쐐기','워프특급 살인사건 BokGak']};
const GQ_MAX_EFFECT_CLUES=6;
const ENKEPHALIN_ALLOCATION={egogift:15};
${source.slice(defsStart, defsEnd)}
const managerGradeFor=c=>c>=9?'ZAYIN':'TETH',escapeHtml=s=>String(s),kwChip=s=>s,sinChipHTML=s=>s,quizCostLedgerHTML=(tries,hints)=>tries+':'+hints,gqMaskedEffectHTML=s=>s;
${['gqGiftMetrics','gqHintDefs','gqTotalHints','gqCanOpenImageHint','gqHintValueHTML','gqHintPanelHTML','gqEffectClueChunks','gqEffectClueVisibleCount','gqEffectClueHTML'].map(extract).join('\n')}
assert(!gqHintPanelHTML().includes('새벽 뒤 꿰뚫어 오는 쐐기'));
gqOpenedHints.add('packs');
const packPanel = gqHintPanelHTML();
const packButton = packPanel.slice(packPanel.indexOf('data-hint-key="packs"')).split('</button>')[0];
assert(packButton.includes('aria-describedby="gq-pack-hint-value"'));
assert(!packButton.includes('quiz-hint-value'));
assert(packPanel.slice(packPanel.indexOf('id="gq-pack-hint-value"')).includes('새벽 뒤 꿰뚫어 오는 쐐기'));
assert(packPanel.slice(packPanel.indexOf('id="gq-pack-hint-value"')).includes('워프특급 살인사건 BokGak'));
delete gqGift['전용팩'];
assert(gqHintPanelHTML().includes('공용 기프트'));
for(const opened of [[],['keyword','packs'],['image']]) {
 gqOpenedHints=new Set(opened);
 for(const count of [0,1,2]) {
  gqEffectRevealCount=count;gqMode='daily';const daily=gqHintPanelHTML()+gqEffectClueHTML();
  gqMode='random';assert.equal(gqHintPanelHTML()+gqEffectClueHTML(),daily);
 }
}
`,{assert});
assert(extract('gqCheckName').includes('animSlideIn'));
assert(!extract('gqCheckName').includes('animWordleGuess'));
assert(extract('gqRenderResult').includes('if (celebrate)'));
console.log('PASS: identical daily/random hint and effect markup across reveal states; neutral TRY animation; celebration guard');

for (const renderName of ['eqRenderResult', 'gqRenderResult']) {
  const renderSource = extract(renderName);
  const navigationIndex = renderSource.indexOf('dailyDirectiveNavigationHTML(');
  assert(navigationIndex >= 0 && navigationIndex < renderSource.indexOf('managerResultSummaryHTML'));
  assert(renderSource.includes('qz-result-image'));
  assert(renderSource.indexOf('managerResultSummaryHTML') < renderSource.indexOf('${resultImage}'));
  assert(renderSource.indexOf('${resultImage}') < renderSource.indexOf('<div class="qz-panel">${rows}</div>'));
}
console.log('PASS: EGO and gift result images appear below the grade table and above details');
vm.runInNewContext(`
const FIELDS = ['수감자','인격명','성급','소속1','소속2','소속3','키워드1','키워드2','키워드3'];
const EGO_LIST = [{ ID:17, '이름':'EGO 예시', '수감자':'이상', '아이콘':'./images/ego/17.webp' }];
const EGO_GIFTS = [{ ID:23, '이름':'기프트 예시', '아이콘':'./images/ego-gifts/23.webp' }];
const eqAnswerText = row => row['이름'] + ' (' + row['수감자'] + ')';
const escapeHtml = value => String(value).replaceAll('<', '&lt;');
const gqGiftMetrics = () => ({}), managerGradeFor = () => 'HE', directiveRecordGrade = () => 'ALEPH';
const managerGradeColor = () => '#fff', recordEnkephalin = () => 16, enkephalinEarned = () => 5;
const cardStatStrip = () => '';
${extract('identityAttemptHistoryHTML')}
${extract('buildClueQuizCardHTML')}
${extract('buildEgoCardHTML')}
${extract('buildEgoGiftCardHTML')}
const identity = identityAttemptHistoryHTML({ guessNames:['<첫 추측>', '둘째'], guesses:[
  {수감자:true, 인격명:false, 소속1:'moved'}, {수감자:'hit', 인격명:'hit'},
] });
assert(identity.includes('TRY 1') && identity.includes('TRY 2'));
assert(identity.includes('&lt;첫 추측>') && identity.includes('소속1 · 순서 다름'));
assert(identity.includes('인격명 · 불일치') && identity.includes('성급 · 기록 없음'));

const ego = buildEgoCardHTML({ egoId:'17', guessIds:['17'], success:true });
assert(ego.includes('./images/ego/17.webp') && ego.includes('EGO 예시 (이상)'));
assert(ego.includes('result-try-verdict correct'));
const gift = buildEgoGiftCardHTML({ giftId:23, guessIds:[999], success:false });
assert(gift.includes('./images/ego-gifts/23.webp') && gift.includes('기프트 예시'));
assert(gift.includes('제출 정보 없음') && !gift.includes('result-try-verdict correct'));
const legacy = buildEgoGiftCardHTML({ answerName:'구버전 기프트', img:'./images/ego-gifts/24.webp', judges:['gry'] });
assert(legacy.includes('./images/ego-gifts/24.webp') && legacy.includes('구버전 기프트'));
assert(legacy.includes('deck-card-cell g'));
`, {assert});
console.log('PASS: saved result artwork and legacy/modern per-attempt details');
vm.runInNewContext(`
const date = '2026-12-07';
const answer = { ID:1, '이름':'정답 기프트', '아이콘':'./images/ego-gifts/1.webp' };
const other = { ID:2, '이름':'다른 기프트', '아이콘':'./images/ego-gifts/2.webp' };
let saved = { answerId:'1', done:false }; let homeDirectiveArtDate = '';
const gif = { mode:'egogift', catalog:() => [answer,other], saved:() => saved,
  surface:{ replaceChildren() {} }, current:other['아이콘'] };
const homeDirectiveArtCards = [gif];
const todayKey = () => date, getDailyAnswer = catalog => catalog[0], syncHomeDirectiveRotation = () => {};
${extract('refreshHomeDirectiveArtwork')}
refreshHomeDirectiveArtwork([]);
assert.equal(gif.locked,false);
assert(!gif.pool.includes(answer['아이콘']));
refreshHomeDirectiveArtwork([{ mode:'egogift', date, daily:true, giftId:'1', gaveUp:true, success:false }]);
assert.equal(gif.locked,true);
assert.equal(gif.pinned,answer['아이콘']);
assert.equal(gif.current,'');
saved = { answerId:'1', done:true, gaveUp:true, success:false };
refreshHomeDirectiveArtwork([]);
assert.equal(gif.pinned,answer['아이콘']);
`,{assert});
console.log('PASS: completed daily gift artwork is pinned after giving up');
const managerSummary = extract('managerResultSummaryHTML');
assert(managerSummary.includes('managerAssessmentHTML'));
assert(managerSummary.includes('gqGradeTableHTML'));
console.log('PASS: recovery assessment and grade scale share one result card');

// Hint feedback works without anime.
vm.runInNewContext(`
let finished;
const classes=new Set();const button={offsetWidth:100,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},removeEventListener:()=>{},addEventListener:(event,callback)=>finished=callback};
const document={querySelector:()=>button};
${extract('gqAnimateHintReveal')}
gqAnimateHintReveal('grade');assert(classes.has('gq-hint-revealing'));
finished({target:button});assert.equal(classes.size,0);
`,{assert});
console.log('PASS: hint animation without external library and cleanup');

vm.runInNewContext(`
let gqGift={ID:1,'이름':'정답'};
const gqGuessInfo=()=>[],escapeHtml=s=>String(s);
${extract('gqGuessRowHTML')}
assert(gqGuessRowHTML({gift:{ID:'1','이름':'정답'}},0).includes('gq-try-correct-badge'));
assert(!gqGuessRowHTML({gift:{ID:2,'이름':'오답'}},1).includes('gq-try-correct'));
`,{assert});
console.log('PASS: correct TRY highlighted, incorrect TRY neutral, restored string IDs supported');

vm.runInNewContext(`
const ENKEPHALIN_ALLOCATION={daily:10,ego:25,egogift:15};
const DAILY_MANAGER_GRADE_STEPS=[{max:1,grade:'ALEPH'},{max:2,grade:'WAW'},{max:4,grade:'HE'},{max:6,grade:'TETH'},{max:Infinity,grade:'ZAYIN'}];
const MANAGER_GRADE_STEPS=[{max:2,grade:'ALEPH'},{max:4,grade:'WAW'},{max:6,grade:'HE'},{max:8,grade:'TETH'},{max:Infinity,grade:'ZAYIN'}];
const EQ_MANAGER_GRADE_STEPS=[{max:3,grade:'ALEPH'},{max:6,grade:'WAW'},{max:10,grade:'HE'},{max:14,grade:'TETH'},{max:Infinity,grade:'ZAYIN'}];
${['DIRECTIVE_BALANCE_VERSION','DIRECTIVE_REWARDS','DIRECTIVE_GRADE_COSTS','DAILY_TOTAL_GRADE_MINIMUMS','LEGACY_DAILY_TOTAL_GRADE_MINIMUMS'].map(extractConstant).join('\n')}
${extract('usesDirectiveBalance')}
${extract('enkephalinEarned')}
${extract('directiveRecordCost')}
${extract('recordEnkephalin')}
${extract('managerGradeSteps')}
${extract('managerGradeFor')}
${extract('dailyEnkephalinGrade')}
${extract('dailyActivityByDate')}
${extract('dailyActivityEarned')}
${extract('dailyActivityStreak')}
${extract('localDateKey')}
${extract('renderDailyActivityHome')}
${extract('renderDailyActivityDay')}
${extract('gqGradeTableHTML')}
${extract('quizCostLedgerHTML')}
assert.equal(enkephalinEarned('ego',10,true),15);
assert.equal(enkephalinEarned('egogift',5,true),10);
assert.equal(enkephalinEarned('daily',3,true),7);
assert.equal(enkephalinEarned('ego',10,false),0);
assert.equal(managerGradeFor(10,true,'ego'),'HE');
assert.equal(managerGradeFor(5,true,'egogift'),'HE');
assert.equal(managerGradeFor(1,true,'daily'),'ALEPH');
assert.equal(managerGradeFor(2,true,'daily'),'WAW');
assert.equal(managerGradeFor(3,true,'daily'),'HE');
assert.equal(managerGradeFor(5,true,'daily'),'TETH');
assert.equal(managerGradeFor(7,true,'daily'),'ZAYIN');
assert.equal(recordEnkephalin({mode:'ego',daily:true,success:true,cost:10}),15);
assert.equal(recordEnkephalin({mode:'egogift',daily:true,success:true,cost:5}),10);
assert.equal(recordEnkephalin({mode:'daily',success:true,tries:3}),7);
assert.equal(recordEnkephalin({mode:'ego',daily:false,success:true,cost:10}),0);
const expected = {daily:[2,3,4,6,7],ego:[3,4,5,6,25],egogift:[3,4,5,7,15]};
const grades = ['ALEPH','WAW','HE','TETH','ZAYIN'];
const rewards = [16,12,8,4,1];
for (const [mode, costs] of Object.entries(expected)) {
  costs.forEach((cost, index) => {
    assert.equal(managerGradeFor(cost,true,mode,true),grades[index]);
    assert.equal(enkephalinEarned(mode,cost,true,true),rewards[index]);
    if (index < grades.length - 1) assert.equal(managerGradeFor(cost+1,true,mode,true),grades[index+1]);
  });
  assert.equal(enkephalinEarned(mode,costs.at(-1),false,true),0);
}
const totals = [[0,'미획득'],[1,'ZAYIN'],[11,'ZAYIN'],[12,'TETH'],[23,'TETH'],[24,'HE'],
  [28,'HE'],[29,'WAW'],[35,'WAW'],[36,'ALEPH'],[48,'ALEPH']];
for (const [amount, grade] of totals) assert.equal(dailyEnkephalinGrade(amount), grade);
assert.equal(dailyEnkephalinGrade(36,false),'WAW');
assert.equal(dailyEnkephalinGrade(40,false),'ALEPH');
const balanced = { date:'new', daily:true, success:true, balanceVersion:DIRECTIVE_BALANCE_VERSION };
const activity = dailyActivityByDate([
  {...balanced,mode:'daily',tries:3},
  {...balanced,mode:'ego',cost:4},
  {...balanced,mode:'egogift',cost:4},
  {...balanced,mode:'ego',cost:6},
  {...balanced,mode:'ego',daily:false,cost:1},
  {date:'legacy',mode:'ego',daily:true,success:true,cost:1},
]);
assert.equal(activity.get('new').balanced,true);
assert.equal(dailyActivityEarned(activity.get('new')),36);
assert.equal(dailyEnkephalinGrade(dailyActivityEarned(activity.get('new')),activity.get('new').balanced),'ALEPH');
assert.equal(activity.get('legacy').balanced,false);
assert.equal(dailyActivityEarned(activity.get('legacy')),24);
assert.equal(recordEnkephalin({...balanced,mode:'egogift',cost:15,success:false}),0);

const today = new Date();
const yesterday = new Date(today);
yesterday.setDate(yesterday.getDate()-1);
const twoDaysAgo = new Date(today);
twoDaysAgo.setDate(twoDaysAgo.getDate()-2);
const records = [
  {...balanced,date:localDateKey(today),mode:'daily',tries:3},
  {...balanced,date:localDateKey(today),mode:'ego',cost:4},
  {...balanced,date:localDateKey(today),mode:'egogift',cost:4},
  {date:localDateKey(yesterday),mode:'ego',daily:true,success:true,cost:3},
  {date:localDateKey(yesterday),mode:'egogift',daily:true,success:true,cost:1},
  {...balanced,date:localDateKey(twoDaysAgo),mode:'egogift',success:false},
];
const elements = Object.fromEntries(['dailyActivityGrid','dailyActivityDay','dailyActivityWeek','dailyActivityTotals','dailyActivityCuts','dailyActivityOutcomes']
  .map(id => [id, {}]));
const columns = Array.from({length:7}, (_, index) => {
  const date = new Date(today);
  date.setDate(today.getDate() - (6 - index));
  return {
    dataset:{date:localDateKey(date)},
    setAttribute(name, value) { this[name] = value; },
    addEventListener(event, callback) { this[event] = callback; },
  };
});
elements.dailyActivityGrid.querySelector = () => null;
elements.dailyActivityGrid.querySelectorAll = () => columns;
const document = {getElementById: id => elements[id]};
const loadResultRecordsV2 = () => records;
const escapeHtml = value => String(value);
const managerGradeImageHTML = grade => grade;
const managerGradeColor = () => '';
renderDailyActivityHome();
assert.equal(elements.dailyActivityWeek.textContent,72);
assert(elements.dailyActivityDay.innerHTML.includes('>ALEPH</span>'));
assert(elements.dailyActivityGrid.innerHTML.includes('엔케팔린 36, 종합 등급 WAW'));
assert.match(elements.dailyActivityGrid.innerHTML, /activity-day-grade[^>]*>ALEPH</);
assert.match(elements.dailyActivityGrid.innerHTML, /activity-day-grade[^>]*>WAW</);
assert.match(elements.dailyActivityGrid.innerHTML, /activity-day-grade unrated[^>]*>미획득</);
// 미참여한 날은 회수량 자리에만 –를 표시하고 등급 칸은 비운다.
assert.match(elements.dailyActivityGrid.innerHTML, /activity-amount unrated[^>]*>–</);
assert.match(elements.dailyActivityGrid.innerHTML, /activity-day-grade unrated[^>]*></);
assert(elements.dailyActivityCuts.innerHTML.includes('<dt>ALEPH</dt><dd>36+</dd>'));
assert.equal(columns[6]['aria-pressed'],'true');
columns[5].click();
assert.equal(columns[6]['aria-pressed'],'false');
assert.equal(columns[5]['aria-pressed'],'true');
assert(elements.dailyActivityDay.innerHTML.includes('>WAW</span>'));
assert(elements.dailyActivityCuts.innerHTML.includes('<dt>ALEPH</dt><dd>40+</dd>'));
assert(quizCostLedgerHTML(1,2,'egogift',true).includes('다음 추측 정답 시 12 획득 · WAW'));
assert(quizCostLedgerHTML(1,2,'egogift').includes('다음 추측 정답 시 11 획득 · WAW'));
assert(gqGradeTableHTML('WAW','ego',true).includes('4 소모<br>획득 12'));
`,{assert});
console.log('PASS: enkephalin allocation, earned amounts, grade boundaries, daily-only activity');

vm.runInNewContext(`
const ENKEPHALIN_ALLOCATION={egogift:15};
let gqNameDone=false,gqNameGaveUp=false,gqMode='random',gqSubmitCount=14,gqGuessHistory=Array.from({length:14},()=>({gift:{}})),gqWrongGuesses=new Set(),rendered=false;
const wrongGift={ID:7},gqGift={ID:99},input={value:'오답'},hint={style:{}};
const document={getElementById:id=>id==='gq-name-inp'?input:hint};
const sqNormName=s=>s,gqFindGiftByName=()=>wrongGift,gqTotalHints=()=>0,gqRenderResult=()=>{rendered=true},setTimeout=fn=>fn();
${extract('gqCheckName')}
gqCheckName();
assert.equal(gqSubmitCount,15);assert.equal(gqNameDone,true);assert.equal(gqNameGaveUp,false);assert.equal(rendered,true);
`,{assert});
console.log('PASS: final wrong gift guess exhausts the allocation and ends the mission');

vm.runInNewContext(`
const ENKEPHALIN_ALLOCATION={ego:25};
let eqNameDone=false,eqNameGaveUp=false,eqMode='random',eqSubmitCount=24,eqGuessHistory=Array.from({length:24},()=>({ego:{}})),eqWrongGuesses=new Set(),rendered=false;
const wrongEgo={ID:7},eqEgo={ID:99},input={value:'오답'},hint={style:{}};
const document={getElementById:id=>id==='eq-name-inp'?input:hint};
const sqNormName=s=>s,eqFindEgoByName=()=>wrongEgo,eqTotalHints=()=>0,eqRenderResult=()=>{rendered=true},setTimeout=fn=>fn();
${extract('eqCheckName')}
eqCheckName();
assert.equal(eqSubmitCount,25);assert.equal(eqNameDone,true);assert.equal(eqNameGaveUp,false);assert.equal(rendered,true);
`,{assert});
console.log('PASS: final wrong EGO guess exhausts the allocation and ends the mission');

for (const [historyName, rowName, boardName] of [
  ['eqGuessHistory', 'eqGuessRowHTML', 'eqGuessBoardHTML'],
  ['gqGuessHistory', 'gqGuessRowHTML', 'gqGuessBoardHTML'],
]) {
  const context = { result: '' };
  vm.runInNewContext(`
    const ${historyName} = [{ value:1 }, { value:2 }, { value:3 }];
    const ${rowName} = (row, index) => \`<span>TRY \${index + 1}:\${row.value}</span>\`;
    ${extract(boardName)}
    result = ${boardName}(false);
  `, context);
  assert(context.result.indexOf('TRY 3:3') < context.result.indexOf('TRY 2:2'));
  assert(context.result.indexOf('TRY 2:2') < context.result.indexOf('TRY 1:1'));
}
console.log('PASS: EGO and gift boards show newest TRY first while preserving submit numbers');

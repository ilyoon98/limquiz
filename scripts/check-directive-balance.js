const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { judgeCell } = require('../identity-judge-core');

const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
let simulationDay;

class SimulationDate extends Date {
  constructor(...args) {
    super(...(args.length || !simulationDay ? args : [simulationDay]));
  }
}

function extract(name, declaration) {
  const start = source.lastIndexOf(`    ${declaration} ${name}${declaration === 'function' ? '(' : ' ='}`);
  assert(start >= 0, `Missing declaration for ${name}`);
  const lineEnd = source.indexOf('\n', start);
  if (declaration === 'function' && source.slice(start, lineEnd).trimEnd().endsWith('}')) {
    return source.slice(start, lineEnd);
  }
  const end = declaration === 'function'
    ? source.indexOf('\n    }', start) + 6
    : source.indexOf(';', start) + 1;
  assert(end > start, `Missing end of declaration for ${name}`);
  return source.slice(start, end);
}

// Reuse the same hint text, masking, effect chunks, and scoring rules as the page.
const constants = [
  'MAX_TRIES', 'FIELDS', 'ENKEPHALIN_ALLOCATION', 'DAILY_MANAGER_GRADE_STEPS',
  'EQ_MANAGER_GRADE_STEPS', 'MANAGER_GRADE_STEPS', 'EQ_MAX_EFFECT_CLUES',
  'GQ_MAX_EFFECT_CLUES', 'EQ_HINT_DEFS', 'GQ_HINT_DEFS', 'GQ_PACK_HINT_DEF',
  'SQ_SINS', 'KEYWORD_COLOR', 'EQ_GRADE_COLOR', 'SQ_SIN_COLOR', 'SIN_ICON',
  'STAT_TERM_COLOR', 'ATTACK_TYPE_HIGHLIGHT_COLOR', 'EFFECT_SECONDARY_HIGHLIGHT', 'SINNER_ICON',
  'SINNER_COLOR', 'EQ_SINNER_HINT_UNLOCK_TRIES', 'DIRECTIVE_GRADE_COSTS', 'DIRECTIVE_REWARDS',
  'DAILY_TOTAL_GRADE_MINIMUMS', 'LEGACY_DAILY_TOTAL_GRADE_MINIMUMS',
];
const functions = [
  'enkephalinEarned', 'managerGradeSteps', 'managerGradeFor', 'dailyEnkephalinGrade', 'escapeHtml', 'kwChip', 'sinChipHTML',
  'highlightEffectHTML', 'sqNormName', 'eqAnswerText', 'eqKeywordChipsHTML',
  'eqResourceMetrics', 'eqResourceAmount', 'eqHintValueHTML', 'eqEffectClueChunks',
  'eqMaskedEffectHTML', 'gqGiftMetrics', 'gqHintDefs', 'gqHintValueHTML',
  'gqEffectClueChunks', 'gqEffectDiscoveries', 'gqMaskedEffectHTML', 'sinnerDot',
  'getDailyAnswer', 'eqCanOpenImageHint', 'gqCanOpenImageHint',
];
const rules = vm.runInNewContext([
  ...constants.map(name => extract(name, 'const')),
  ...functions.map(name => extract(name, 'function')),
  `
  let eqEgo, gqGift, eqOpenedHints, gqOpenedHints;
  let simulatedSpend;
  const eqSubmitCount = 0, gqSubmitCount = 0;
  const eqTotalHints = () => simulatedSpend, gqTotalHints = () => simulatedSpend;
  ({
    fields: FIELDS,
    maxTries: MAX_TRIES,
    allocation: ENKEPHALIN_ALLOCATION,
    hintKeys: {
      ego: EQ_HINT_DEFS.map(hint => hint.key).filter(key => !['sinner', 'image'].includes(key)),
      egogift: gqHintDefs().map(hint => hint.key).filter(key => key !== 'image'),
    },
    sins: SQ_SINS,
    sinnerUnlock: EQ_SINNER_HINT_UNLOCK_TRIES,
    grade: managerGradeFor,
    earned: enkephalinEarned,
    totalGrade: dailyEnkephalinGrade,
    dailyAnswer: getDailyAnswer,
    imageAvailable(mode, spent) {
      simulatedSpend = spent;
      return mode === 'ego' ? eqCanOpenImageHint() : gqCanOpenImageHint();
    },
    effectChunks: { ego: eqEffectClueChunks, egogift: gqEffectClueChunks },
    answerName: { daily: row => row['인격명'], ego: row => sqNormName(eqAnswerText(row)), egogift: row => sqNormName(row['이름']) },
    hintText(mode, row, key) {
      eqEgo = gqGift = row;
      return mode === 'ego' ? eqHintValueHTML(key) : gqHintValueHTML(key);
    },
    resourceAmount(row, sin) {
      eqEgo = row;
      return eqResourceAmount(sin);
    },
    effectText(mode, row, chunks, hints, count) {
      eqEgo = gqGift = row;
      eqOpenedHints = gqOpenedHints = new Set(hints);
      const mask = mode === 'ego' ? eqMaskedEffectHTML : gqMaskedEffectHTML;
      return chunks.slice(0, count).map(mask);
    },
  })`,
].join('\n'), { Date: SimulationDate });

const pools = {
  daily: require('../data.json'),
  ego: require('../egoData.json'),
  egogift: require('../egoGiftData.json'),
};

function partition(candidates, observe) {
  const groups = new Map();
  for (const candidate of candidates) {
    const observation = observe(candidate);
    if (!groups.has(observation)) groups.set(observation, []);
    groups.get(observation).push(candidate);
  }
  return [...groups.values()];
}

function chooseSplit(splits) {
  let best;
  let fewest = Infinity;
  for (const split of splits) {
    // Sum of squared group sizes is proportional to expected remaining candidates.
    const remaining = split.groups.reduce((sum, group) => sum + group.length ** 2, 0);
    if (remaining < fewest) {
      best = split;
      fewest = remaining;
    }
  }
  return best;
}

function checkIdentities(rows, limit, adaptive) {
  const costByAnswer = new Map();
  const names = rows.map(rules.answerName.daily);
  const profiles = rows.map((guess, guessIndex) => rows.map((answer, answerIndex) => {
    if (names[guessIndex] === names[answerIndex]) return 'correct';
    return rules.fields.map(field => judgeCell(field, guess, answer).cls).join('/');
  }));

  function play(candidates, wrongGuesses) {
    const nextCost = wrongGuesses.length + 1;
    if (candidates.length === 1) {
      costByAnswer.set(candidates[0], nextCost);
      return;
    }
    if (nextCost >= limit) return;
    const choices = adaptive ? rows.keys() : candidates.slice(0, 1);
    const splits = [...choices].filter(guess => !wrongGuesses.includes(guess)).map(guess => ({
      guess,
      groups: partition(candidates, answer => profiles[guess][answer]),
    }));
    const best = chooseSplit(splits);
    for (const group of best.groups) {
      // A probe can happen to be right. It was still ambiguous before submission.
      if (profiles[best.guess][group[0]] !== 'correct') play(group, [...wrongGuesses, best.guess]);
    }
  }

  play([...rows.keys()], []);
  return costByAnswer;
}

function buildHintCatalog(mode, rows, hintKeys) {
  return rows.map((row, index) => ({
    row, index,
    chunks: rules.effectChunks[mode](row['효과']),
    hints: Object.fromEntries(hintKeys.map(key => [key, rules.hintText(mode, row, key)])),
    resources: mode === 'ego'
      ? Object.fromEntries(rules.sins.map(sin => [sin, rules.resourceAmount(row, sin)]))
      : {},
  }));
}

function checkHints(mode, rows, limit, useEffects) {
  const costByAnswer = new Map();
  const hintKeys = rules.hintKeys[mode];
  const catalog = buildHintCatalog(mode, rows, hintKeys);

  function play(candidates, state, spent) {
    if (candidates.length === 1) {
      costByAnswer.set(candidates[0].index, spent + 1);
      return;
    }
    if (spent + 1 >= limit) return;
    const actions = [];
    for (const key of hintKeys) {
      if (!state.hints.includes(key)) actions.push({ ...state, hints: [...state.hints, key] });
    }
    if (useEffects && state.effects < candidates[0].chunks.length) {
      actions.push({ ...state, effects: state.effects + 1 });
    }
    for (const sin of Object.keys(candidates[0].resources)) {
      const stage = state.resources[sin] ?? 0;
      // At stage 1 all candidates in this branch agree on whether the sin is used.
      if (stage === 0 || (stage === 1 && candidates[0].resources[sin] > 0)) {
        actions.push({ ...state, resources: { ...state.resources, [sin]: stage + 1 } });
      }
    }
    if (!actions.length) return;

    const best = chooseSplit(actions.map(action => ({
      action,
      groups: partition(candidates, ({row, hints, resources, chunks}) => JSON.stringify([
        action.hints.map(key => hints[key]),
        Object.entries(action.resources).map(([sin, stage]) => stage === 1 ? resources[sin] > 0 : resources[sin]),
        rules.effectText(mode, row, chunks, action.hints, action.effects),
      ])),
    })));
    for (const group of best.groups) play(group, best.action, spent + 1);
  }

  // The effect panel shows its total number of clues before the first reveal.
  for (const group of partition(catalog, candidate => candidate.chunks.length)) {
    play(group, { hints: [], effects: 0, resources: {} }, 0);
  }
  return costByAnswer;
}

function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function pick(candidates, random) {
  return candidates[Math.floor(random() * candidates.length)];
}

function identityPlayer(rows, useAffiliations) {
  const keywords = rows.map(row => rules.fields.filter(field => field.startsWith('키워드'))
    .map(field => String(row[field] || '').trim()).filter(Boolean));
  const stars = rows.map(row => String(row['성급']).length);
  const fields = rules.fields.filter(field => field === '수감자' || field === '성급'
    || field.startsWith('키워드') || (useAffiliations && field.startsWith('소속')));
  const feedback = rows.map(guess => rows.map(answer =>
    fields.map(field => judgeCell(field, guess, answer).cls).join('/')));

  return (answer, random) => {
    const explored = new Set();
    let candidates = [...rows.keys()];
    for (let cost = 1; cost <= rules.maxTries; cost++) {
      const star = Math.max(...candidates.map(candidate => stars[candidate]));
      const preferred = candidates.filter(candidate => stars[candidate] === star);
      const freshCount = candidate => keywords[candidate].filter(keyword => !explored.has(keyword)).length;
      const fresh = Math.max(...preferred.map(freshCount));
      const guess = pick(preferred.filter(candidate => freshCount(candidate) === fresh), random);
      if (guess === answer) return { cost, guesses: cost, candidates: candidates.length };
      keywords[guess].forEach(keyword => explored.add(keyword));
      candidates = candidates.filter(candidate => candidate !== guess && feedback[guess][candidate] === feedback[guess][answer]);
    }
    return null;
  };
}

function hintPlayer(mode, rows, imageUnlock, {
  recall, varyTiming = false, minInfoBeforeEffect = 1, alternateOrder = false,
  sinnerUnlock = rules.sinnerUnlock, seekSinner = false, useImage = true,
}) {
  const ego = mode === 'ego';
  const priorities = ego
    ? ['grade', 'sinner', 'sin', 'keyword', 'resourceTypes']
    : alternateOrder
      ? ['nameLength', 'keyword', 'packs', 'affinities', 'grade', 'enhanceable']
      : ['grade', 'keyword', 'nameLength', 'affinities', 'packs', 'enhanceable'];
  assert(priorities.every(key => key === 'sinner' || rules.hintKeys[mode].includes(key)));
  const catalog = buildHintCatalog(mode, rows, priorities);
  const firstEffect = new Map();
  const allocation = rules.allocation[mode];
  function effect(entry, opened) {
    const visible = ego ? ['sinner', 'sin'] : ['keyword', 'affinities'];
    const mask = visible.filter(key => opened.has(key));
    const cacheKey = JSON.stringify([entry.index, mask]);
    if (!firstEffect.has(cacheKey)) {
      firstEffect.set(cacheKey, rules.effectText(mode, entry.row, entry.chunks, mask, 1)[0]);
    }
    return firstEffect.get(cacheKey);
  }

  return (answerIndex, random) => {
    const answer = catalog[answerIndex];
    // Use a per-run familiarity draw so the same seeds compare recall scenarios.
    const remembersEffect = random() < recall;
    const preferredTiming = pick([1, 2, 3], random);
    const effectAfter = Math.max(minInfoBeforeEffect, varyTiming ? preferredTiming : 1);
    const opened = new Set();
    let candidates = catalog;
    let guesses = 0;
    let image = false;
    for (let spent = 0; spent < allocation; spent++) {
      if (candidates.length > 2 && spent < allocation - 1) {
        if (useImage && !image && spent >= imageUnlock && answer.row['아이콘']) {
          image = true;
          candidates = candidates.filter(entry => entry.row['아이콘'] === answer.row['아이콘']);
          continue;
        }
        const needsGuesses = ego && seekSinner && opened.has('grade') && guesses < sinnerUnlock;
        if (!needsGuesses && recall > 0 && opened.size >= effectAfter && !opened.has('effect') && answer.chunks.length) {
          opened.add('effect');
          if (remembersEffect) {
            const text = effect(answer, opened);
            const matches = candidates.filter(entry => effect(entry, opened) === text);
            if (matches.length === 1) candidates = matches;
          }
          continue;
        }
        const hint = priorities.find(key => !opened.has(key) && (key !== 'sinner' || guesses >= sinnerUnlock));
        if (!needsGuesses && hint) {
          opened.add(hint);
          candidates = candidates.filter(entry => entry.hints[hint] === answer.hints[hint]);
          continue;
        }
      }
      const guess = pick(candidates, random);
      guesses++;
      if (guess === answer) {
        return { cost: spent + 1, guesses, candidates: candidates.length, image, sinner: opened.has('sinner') };
      }
      candidates = candidates.filter(entry => entry !== guess);
    }
    return null;
  };
}

const gradeNames = ['ALEPH', 'WAW', 'HE', 'TETH', 'ZAYIN'];
const targetCumulative = [0.15, 0.40, 0.70, 0.90];

function simulate(player, size, trials) {
  const results = [];
  for (let trial = 0; trial < trials; trial++) {
    for (let answer = 0; answer < size; answer++) {
      const seed = Math.imul(trial + 1, 0x9e3779b1) ^ Math.imul(answer + 1, 0x85ebca6b);
      results.push(player(answer, randomFor(seed)));
    }
  }
  return results;
}

function summarizeGrades(results, gradeFor) {
  const counts = Object.fromEntries([...gradeNames, 'FAIL'].map(grade => [grade, 0]));
  for (const result of results) counts[result ? gradeFor(result.cost) : 'FAIL']++;
  return Object.fromEntries(Object.entries(counts)
    .map(([grade, count]) => [grade, Number((100 * count / results.length).toFixed(1))]));
}

function fitCuts(results, minimumAleph, maximumTeth) {
  const solved = results.filter(Boolean);
  assert(solved.length > 0, 'No completed puzzles to fit');
  const cumulative = Array.from({ length: maximumTeth + 1 }, (_, cost) =>
    solved.filter(result => result.cost <= cost).length / solved.length);
  let best = null;
  function search(cuts, loss) {
    const index = cuts.length;
    if (index === targetCumulative.length) {
      if (!best || loss < best.loss) best = { cuts, loss };
      return;
    }
    const first = index === 0 ? minimumAleph : cuts.at(-1) + 1;
    const last = maximumTeth - (targetCumulative.length - index - 1);
    for (let cost = first; cost <= last; cost++) {
      search([...cuts, cost], loss + (cumulative[cost] - targetCumulative[index]) ** 2);
    }
  }
  search([], 0);
  assert(best, 'No feasible grade cuts');
  return best.cuts;
}

function identityBreakdown(rows, results) {
  return Array.from(new Set(rows.map(row => row['성급']))).sort((a, b) => b.length - a.length).map(stars => {
    const matches = results.filter((_, index) => rows[index % rows.length]['성급'] === stars);
    const solved = matches.filter(Boolean);
    const row = { stars, answers: matches.length / (results.length / rows.length), rounds: matches.length };
    for (let cost = 2; cost <= rules.maxTries; cost++) {
      row[`≤ ${cost} %`] = Number((100 * solved.filter(result => result.cost <= cost).length / matches.length).toFixed(1));
    }
    return row;
  });
}

function egoGradeAndSinner(rows) {
  const groups = partition(rows, row => JSON.stringify([row['등급'], row['수감자']]));
  const sizes = groups.flatMap(group => Array(group.length).fill(group.length)).sort((a, b) => a - b);
  return {
    pool: rows.length, unique: sizes.filter(size => size === 1).length,
    median: sizes[Math.floor(sizes.length / 2)], largest: sizes.at(-1),
  };
}

function checkDailyGrades(references, trials) {
  const modes = Object.keys(pools);
  const indexes = Object.fromEntries(modes.map(mode => [mode, [...pools[mode].keys()]]));
  const current = [];
  const gradeRewards = [];
  let complete = 0;
  for (let day = 1; day <= 365; day++) {
    simulationDay = new Date(2026, 0, day);
    const answers = modes.map(mode => rules.dailyAnswer(indexes[mode]));
    for (let trial = 0; trial < trials; trial++) {
      let wins = 0;
      let earned = 0;
      let gradeEarned = 0;
      for (const [index, mode] of modes.entries()) {
        const results = references.get(mode);
        const result = results[trial * indexes[mode].length + answers[index]];
        if (!result) continue;
        wins++;
        earned += rules.earned(mode, result.cost, true);
        gradeEarned += rules.earned(mode, result.cost, true, true);
      }
      if (wins === modes.length) complete++;
      current.push(earned > 0 ? { cost: earned } : null);
      gradeRewards.push(gradeEarned > 0 ? { cost: gradeEarned } : null);
    }
  }
  simulationDay = undefined;
  console.log(`Daily reward comparison: ${current.length} simulated days (${complete} with all three wins).`);
  console.table([
    { rewards: 'legacy remaining budget', ...summarizeGrades(current, total => rules.totalGrade(total, false)) },
    { rewards: 'live grade rewards and total cuts', ...summarizeGrades(gradeRewards, rules.totalGrade) },
  ]);
}

function checkGradeDistributions(maxCosts, trials) {
  const runs = [];
  const cases = [];
  const references = new Map();
  for (const [mode, rows] of Object.entries(pools)) {
    const max = maxCosts[mode];
    const identity = mode === 'daily';
    const imageUnlock = identity ? null : Array.from({ length: max }, (_, n) => n)
      .find(spent => rules.imageAvailable(mode, spent));
    const policies = identity
      ? [
          ['stars + keywords', identityPlayer(rows, false)],
          ['+ affiliations', identityPlayer(rows, true)],
        ]
      : [
          ['information only', hintPlayer(mode, rows, imageUnlock, { recall: 0 })],
          ...[0.25, 0.5, 0.75, 1].map(recall =>
            [`effect familiarity ${recall * 100}%`, hintPlayer(mode, rows, imageUnlock, { recall, varyTiming: true })]),
          ['early effect, 50% familiarity', hintPlayer(mode, rows, imageUnlock, { recall: 0.5 })],
          ['effect after ≥2 info hints', hintPlayer(mode, rows, imageUnlock, {
            recall: 0.5, varyTiming: true, minInfoBeforeEffect: 2,
          })],
          ['no images, 50% effects', hintPlayer(mode, rows, imageUnlock, { recall: 0.5, varyTiming: true, useImage: false })],
          ...(mode === 'ego' ? [
            ['rush sinner after two guesses', hintPlayer(mode, rows, imageUnlock, { recall: 0, seekSinner: true })],
            ['sinner unlocked at start', hintPlayer(mode, rows, imageUnlock, { recall: 0, sinnerUnlock: 0 })],
          ] : [
            ['information, name length first', hintPlayer(mode, rows, imageUnlock, { recall: 0, alternateOrder: true })],
          ]),
        ];
    const completed = policies.map(([policy, player]) => ({
      policy, results: simulate(player, rows.length, trials),
    }));
    const referencePolicy = identity ? 'stars + keywords' : 'effect familiarity 50%';
    const reference = completed.find(run => run.policy === referencePolicy).results;
    if (identity) {
      console.log('Identity clear rates by rarity. All attempts are in the denominator.');
      console.table(identityBreakdown(rows, reference));
    }
    const cuts = fitCuts(reference, identity ? 2 : 3, identity ? max - 1 : imageUnlock + 1);
    cases.push({
      mode, reference: referencePolicy, 'image after cost': imageUnlock ?? '-',
      ALEPH: cuts[0], WAW: cuts[1], HE: cuts[2], TETH: cuts[3], ZAYIN: max,
    });
    const proposed = cost => gradeNames[cuts.findIndex(maxCost => cost <= maxCost)] || 'ZAYIN';
    if (!identity) assert.equal(proposed(imageUnlock + 2), 'ZAYIN');
    references.set(mode, reference);
    for (const { policy, results } of completed) {
      const solved = results.filter(Boolean);
      const current = summarizeGrades(results, cost => rules.grade(cost, true, mode));
      runs.push({
        mode, policy, trials: results.length,
        'mean cost on win': Number((solved.reduce((sum, result) => sum + result.cost, 0) / solved.length).toFixed(2)),
        'wins with image %': Number((100 * solved.filter(result => result.image).length / results.length).toFixed(1)),
        'wins after sinner %': Number((100 * solved.filter(result => result.sinner).length / results.length).toFixed(1)),
        'ALEPH by deduction %': Number((100 * solved.filter(result => result.candidates === 1
          && proposed(result.cost) === 'ALEPH').length / results.length).toFixed(1)),
        'current A/W/H/T/Z/F %': Object.values(current).join('/'),
        'proposed A/W/H/T/Z/F %': Object.values(summarizeGrades(results, proposed)).join('/'),
      });
    }
  }
  console.log('Grade fit target for wins only: ALEPH 15%, WAW 25%, HE 30%, TETH 20%, ZAYIN 10%.');
  console.log('Proposed inclusive cost ceilings. Image access uses the live unlock timing for both rules.');
  console.table(cases);
  console.log('Simulated grade shares include failures in the denominator. Familiarity rates are assumptions.');
  console.table(runs);
  console.log('EGO candidates when both the grade and sinner are known:');
  console.table([egoGradeAndSinner(pools.ego)]);
  checkDailyGrades(references, trials);
}

for (const [mode, rows] of Object.entries(pools)) {
  const names = rows.map(rules.answerName[mode]);
  assert(names.every(Boolean), `${mode} contains an empty searchable answer`);
  assert.equal(new Set(names).size, rows.length, `${mode} contains ambiguous searchable answers`);
}

const maxCosts = { ...rules.allocation, daily: rules.maxTries };
if (process.argv.includes('--simulate')) {
  const trialFlag = process.argv.find(arg => arg.startsWith('--trials='));
  const trials = trialFlag ? Number(trialFlag.split('=')[1]) : 32;
  assert(Number.isSafeInteger(trials) && trials > 0, 'Expected a positive integer for --trials');
  checkGradeDistributions(maxCosts, trials);
}
// Six paid actions plus the final guess, at most. Image hints are outside this window.
const limit = Math.min(7, ...Object.values(maxCosts));
for (const mode of ['ego', 'egogift']) {
  assert(!rules.imageAvailable(mode, limit - 2), 'Audit window now reaches the image hint');
}

console.log('All current answers, weighted equally. Cost includes the final correct submission.');
console.log('Deduction = one candidate remains before submission. Exact catalog knowledge is assumed.');
console.log('EGO/Gift models use zero wrong guesses; EGO sinner and image hints are unavailable.');
console.log('Percentages describe catalog coverage, with no human clear-rate estimate.');

const summary = [];
for (const [mode, rows] of Object.entries(pools)) {
  const aleph = Array.from({ length: maxCosts[mode] }, (_, i) => i + 1)
    .filter(cost => rules.grade(cost, true, mode, true) === 'ALEPH').at(-1);
  assert(aleph <= limit, `ALEPH threshold outside the audit window for ${mode}`);
  const policies = mode === 'daily'
    ? [['candidate order', checkIdentities(rows, limit, false)], ['adaptive probe', checkIdentities(rows, limit, true)]]
    : [['info hints', checkHints(mode, rows, limit, false)], ['info + effect hints', checkHints(mode, rows, limit, true)]];
  for (const [policy, costs] of policies) {
    const coverage = budget => [...costs.values()].filter(cost => cost <= budget).length;
    const result = {
      mode, policy, pool: rows.length, 'ALEPH cost': aleph,
      'blind 1 guess': `${(100 / rows.length).toFixed(2)}%`,
      'deduced at ALEPH': `${coverage(aleph)}/${rows.length}`,
    };
    for (let budget = 1; budget <= limit; budget++) result[`≤ ${budget}`] = coverage(budget);
    summary.push(result);
  }
}
console.table(summary);

console.log('Daily total when all three modes are solved at the same cost with live rewards:');
console.table(Array.from({ length: limit }, (_, index) => {
  const cost = index + 1;
  const earned = Object.keys(pools).reduce((sum, mode) => sum + rules.earned(mode, cost, true, true), 0);
  return { 'cost per mode': cost, 'total earned': earned, 'daily grade': rules.totalGrade(earned) };
}));

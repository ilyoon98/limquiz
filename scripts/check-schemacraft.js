const assert = require('node:assert/strict');
const rows = require('../data.json');
require('../archive-schema-data.js');
require('../archive-schema-core.js');

const data = globalThis.SCHEMACRAFT_DATA;
const terms = ['화상', '출혈', '진동', '파열', '침잠', '호흡', '충전'];
const model = globalThis.createSchemacraft(
  rows.map((row) => ({ row })),
  terms,
  data
);
const packs = [...terms, ...model.sinners, ...model.factions, model.randomPack];

assert.deepEqual(Object.keys(data.identities).sort(), rows.map((row) => String(row.ID)).sort(), '인격 ID 불일치');
assert.equal(new Set(packs).size, 51);
assert.deepEqual(
  Array.from({ length: 7 }, (_, cost) => model.people.filter((p) => p.cost === cost).length),
  [12, 19, 45, 41, 44, 24, 14]
);
for (const person of model.people) {
  assert.equal(new Set(person.packs).size, person.packs.length, person.name);
  assert.ok(!person.packs.includes(person.sinner) && !person.packs.includes(model.randomPack));
}
assert.ok(model.byId.get('10104').packKeywords.includes('진동'));

function checkRates(rates, size) {
  assert.equal(rates.length, size);
  assert.ok(rates.every((rate) => Number.isFinite(rate) && rate >= 0));
  assert.ok(Math.abs(100 - rates.reduce((sum, rate) => sum + rate, 0)) < 0.03);
}

for (let tier = 1; tier <= 6; tier++) {
  for (const cards of [2, 3, 5]) {
    const odds = model.odds(tier, cards);
    checkRates(odds.rates, 6);
    if ([4, 5].includes(tier)) assert.equal(odds.ego, null);
    else checkRates(odds.ego, 4);
    const comparisons = new Map(model.people.map((p) => [p, odds.compare(p)]));
    for (const pack of packs) {
      const candidates = odds.candidates(pack);
      const expected = model.people.filter(
        (p) => odds.rates[p.band] && (pack === model.randomPack || p.sinner === pack || p.packs.includes(pack))
      );
      assert.deepEqual(new Set(candidates.map((c) => c.person)), new Set(expected), pack);
      for (const { person, chance } of candidates) {
        assert.ok(chance > 0 && chance <= 100);
        assert.equal(comparisons.get(person).find((row) => row.pack === pack).chance, chance);
      }
    }
  }
}

const [best] = model.odds(3, 5).compare(model.byId.get('10905'));
assert.equal(best.pack, '장미스패너 공방');
assert.ok(Math.abs(best.chance - 81.34788) < 0.00001);
assert.ok(
  model
    .odds(6, 5)
    .compare(model.byId.get('10101'))
    .every((p) => p.chance === 0)
);

// 고정 위치 16가지에 대해 같은 입력과 난수열로 재현한다.
let seed = 12345;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let patterns = 0;
for (const total of model.totals) {
  const options = model.choices(total, new Set());
  patterns += options.length;
  for (const { key, costs } of options) {
    const hand = model.draw({ total, pattern: key, hand: model.people.slice(0, 4), locked: new Set() }, random);
    assert.deepEqual(
      hand.map((p) => p.cost),
      costs
    );
    for (let mask = 0; mask < 16; mask++) {
      const locked = new Set(hand.filter((_, i) => mask & (1 << i)).map((p) => p.id));
      for (const pattern of [key, '']) {
        const next = model.draw({ total, pattern, hand, locked }, random);
        assert.equal(new Set(next.map((p) => p.sinner)).size, 4, key);
        assert.equal(
          next.reduce((sum, p) => sum + p.cost, 0),
          total
        );
        if (pattern)
          assert.deepEqual(
            next.map((p) => p.cost),
            costs
          );
        hand.forEach((p, i) => {
          if (locked.has(p.id)) assert.equal(next[i], p);
        });
      }
    }
  }
}
assert.equal(patterns, 59);
console.log(`도상구축 검사 통과 · 인격 ${model.people.length}개 · 팩 ${packs.length}종 · 편성 조합 ${patterns}개`);

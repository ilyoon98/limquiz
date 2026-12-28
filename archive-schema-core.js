// 도상구축의 코스트와 팩 후보는 일반 인격 도감의 키워드와 독립적입니다.
globalThis.createSchemacraft = function createSchemacraft(identities, terms, data) {
  const randomPack = '무작위';
  const groups = ['0~1', '2', '3', '4', '5', '6'];
  const totals = [6, 10, 11, 12];
  const people = [];
  const pools = new Map([[randomPack, people]]);
  const factions = new Set();
  const byId = new Map();

  for (const item of identities) {
    const id = String(item.row.ID);
    const record = data.identities[id];
    // 업데이트 직후 코스트를 모르는 신규 인격은 0코스트로 잡지 않는다.
    if (!record) continue;
    const [cost, ...packs] = record;
    const sinner = item.row.수감자;
    const packKeywords = packs.filter((name) => terms.includes(name));
    const person = {
      ...item,
      id,
      sinner,
      packs,
      packKeywords,
      cost,
      band: Math.max(0, cost - 1)
    };
    people.push(person);
    byId.set(id, person);
    for (const name of packs) if (!terms.includes(name)) factions.add(name);
    for (const name of [sinner, ...packs]) {
      if (!pools.has(name)) pools.set(name, []);
      pools.get(name).push(person);
    }
  }

  const sinners = [...new Set(people.map((p) => p.sinner))];
  const frequencies = new Map();
  for (const [pack, members] of pools) {
    const counts = groups.map(() => 0);
    for (const person of members) counts[person.band]++;
    frequencies.set(pack, counts);
  }

  function guaranteed(pack, cards) {
    if (pack === randomPack) return 0;
    if (terms.includes(pack)) return cards === 5 ? 3 : 2;
    return sinners.includes(pack) ? Math.min(3, cards) : 1;
  }

  function odds(tier, cards) {
    const rates = data.costRates[tier - 1];
    // 후보가 있는 구간에만 가중치를 배분하고 구간 내에서는 균등 추첨으로 가정.
    function slot(pack, person) {
      if (pack !== randomPack && person.sinner !== pack && !person.packs.includes(pack)) return 0;
      const counts = frequencies.get(pack);
      const weight = rates.reduce((sum, rate, i) => sum + (counts[i] ? rate : 0), 0);
      return weight ? rates[person.band] / weight / counts[person.band] : 0;
    }
    // 조건 일치 칸과 일반 칸을 독립 추첨했을 때, 처음 제시된 카드에 한 번 이상 포함될 추정치(%).
    function estimate(pack, person) {
      const matched = guaranteed(pack, cards);
      const miss = (1 - slot(pack, person)) ** matched * (1 - slot(randomPack, person)) ** (cards - matched);
      return (1 - miss) * 100;
    }
    function candidates(pack) {
      return pools
        .get(pack)
        .filter((person) => rates[person.band] > 0)
        .map((person) => ({ person, chance: estimate(pack, person) }))
        .sort((a, b) => b.chance - a.chance);
    }
    function compare(person) {
      return [...person.packs, person.sinner, randomPack]
        .map((pack) => ({
          pack,
          chance: estimate(pack, person),
          count: frequencies.get(pack)[person.band]
        }))
        .sort((a, b) => b.chance - a.chance);
    }
    return { rates, ego: data.egoRates[tier - 1], candidates, compare };
  }

  // 순서만 다른 조합은 한 번만 저장한다.
  const patterns = [];
  function buildPattern(costs, ceiling) {
    if (costs.length === 4) {
      const total = costs.reduce((sum, n) => sum + n, 0);
      if (totals.includes(total)) patterns.push({ costs, total, key: costs.join('-') });
      return;
    }
    for (let cost = ceiling; cost >= 0; cost--) buildPattern([...costs, cost], cost);
  }
  buildPattern([], 6);

  function choices(total, locked) {
    const options = [];
    for (const pattern of patterns) {
      if (pattern.total !== total) continue;
      const remaining = pattern.costs.slice();
      for (const id of locked) {
        const index = remaining.indexOf(byId.get(id).cost);
        if (index < 0) break;
        remaining.splice(index, 1);
      }
      if (remaining.length + locked.size === 4) options.push({ ...pattern, remaining });
    }
    return options;
  }

  const piles = Array.from({ length: 7 }, (_, i) => people.filter((p) => p.cost === i));
  function draw({ total, pattern, hand, locked }, random = Math.random) {
    if (locked.size === 4) return hand;
    const pick = (items) => items[Math.floor(random() * items.length)];
    const options = choices(total, locked);
    if (!options.length) return hand;
    const { remaining } = options.find((p) => p.key === pattern) || pick(options);
    let next;
    // 고정한 인격의 자리를 유지하고, 수감자가 중복되지 않게 뽑는다.
    for (let attempt = 0; attempt < 8; attempt++) {
      const used = new Set([...locked].map((id) => byId.get(id).sinner));
      let slot = 0;
      next = hand.map((person) => {
        if (locked.has(person.id)) return person;
        const pool = piles[remaining[slot++]].filter((p) => !used.has(p.sinner));
        const chosen = pick(pool);
        used.add(chosen.sinner);
        return chosen;
      });
      if (next.some((p) => !hand.includes(p))) break;
    }
    return next;
  }

  return {
    people,
    byId,
    groups,
    sinners,
    randomPack,
    totals,
    odds,
    choices,
    draw,
    factions: [...factions].sort((a, b) => a.localeCompare(b, 'ko'))
  };
};

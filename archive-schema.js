window.initSchemacraft = function initSchemacraft({
  identities,
  terms,
  icon,
  art,
  escape,
  normalize,
  setupTabs,
  updateCards,
  groupAffiliations,
  effectText,
  gradeBadge,
  chevron,
  openIdentity
}) {
  const data = window.SCHEMACRAFT_DATA;
  const model = window.createSchemacraft(identities, terms, data);
  const { people, byId, groups, sinners, factions, randomPack, totals } = model;
  const root = document.getElementById('sc-archive');
  const get = (id) => document.getElementById('sa-' + id);
  const levels = [1, 2, 3, 4, 5, 6];
  const risk = ['ZAYIN', 'TETH', 'HE', 'WAW'];
  const filters = { sinners: new Set(), keys: new Set(), costs: new Set() };
  const draw = {
    total: 10,
    pattern: '',
    hand: ['11013', '10808', '10908', '10407'].map((id) => byId.get(id)),
    locked: new Set(),
    count: 0
  };
  const pack = {
    name: '출혈',
    tier: 6,
    cards: 5,
    view: 'packs',
    target: byId.get('10915') || people[0],
    browse: '',
    finding: false,
    distribution: false,
    stage: 1,
    battle: '일반',
    recording: false
  };
  const page = { catalog: 0, candidates: 0, search: 0 };
  let tab = 'deck',
    eventIndex = 3,
    bossIndex = 4;
  let catalog = [];

  function button(action, value, label, pressed, cls = '', attrs = '') {
    const aria = typeof pressed === 'boolean' ? `aria-pressed="${pressed}"` : '';
    return `<button type="button" class="${cls}" data-${action}="${escape(
      value
    )}" ${aria} ${attrs}>${label}</button>`;
  }
  function symbol(name) {
    const image = icon(name);
    return image ? `<span class="sym">${image}</span>` : '';
  }
  const picture = (person) => `<img class="picture" loading="lazy" src="${escape(art(person.row, true))}" alt="">`;
  const badge = (name) => `<span class="tag">${symbol(name)}${escape(name)}</span>`;
  const bar = (percent) => `<span class="track"><i style="width:${percent}%"></i></span>`;
  const format = (n) => (n === 0 ? '0%' : n < 0.1 ? '&lt;0.1%' : n > 99.9 ? '&gt;99.9%' : n.toFixed(1) + '%');
  function choices(action, values, current, label = escape) {
    return `<div class="types">${values.map((v) => button(action, v, label(v), current === v)).join('')}</div>`;
  }
  function paginate(key, items, size, render) {
    const count = Math.ceil(items.length / size);
    const index = (page[key] = Math.max(0, Math.min(page[key], count - 1)));
    const slice = items.slice(index * size, index * size + size);
    const nav =
      count < 2
        ? ''
        : `<div class="pages">
      ${button(key, index - 1, chevron.previous, null, '', 'aria-label="이전 페이지" ' + (!index ? 'disabled' : ''))}
      <small>${index + 1} / ${count}</small>
      ${button(
        key,
        index + 1,
        chevron.next,
        null,
        '',
        'aria-label="다음 페이지" ' + (index === count - 1 ? 'disabled' : '')
      )}
    </div>`;
    return { slice, content: render ? slice.map(render).join('') : '', nav };
  }
  function detailButton(p, body, cls) {
    return button(
      'id',
      p.id,
      body,
      null,
      cls,
      `aria-haspopup="dialog" aria-label="${escape(p.name)} ${p.cost}코스트 상세"`
    );
  }
  function cardArt(p, large = false) {
    return `<span class="pic">${picture(p)}
      <span class="badge">${p.cost}${large ? '<small>COST</small>' : ''}</span>
      <span class="icons">${p.keywords.map(symbol).join('')}</span></span>`;
  }
  function setupCatalog() {
    const allIcon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>';
    for (const [name, options] of Object.entries({ sinners, keys: terms, costs: [0, 1, 2, 3, 4, 5, 6] })) {
      get(name).innerHTML =
        (name === 'sinners' ? button(name, 'all', allIcon + '전체', true) : '') +
        options
          .map((value) => button(name, value, icon(value) + escape(value), false, name === 'keys' ? value : ''))
          .join('');
    }
    get('aff').innerHTML =
      '<option value="">전체</option>' +
      groupAffiliations(people)
        .map(
          ({ title, items }) =>
            `<optgroup label="${title}">${items
              .map(({ name, count }) => `<option value="${escape(name)}">${escape(name)} (${count})</option>`)
              .join('')}</optgroup>`
        )
        .join('');
  }
  function renderCatalog(rearrange = false) {
    for (const [name, values] of Object.entries(filters)) {
      for (const b of get(name).children) {
        const value = b.dataset[name];
        b.setAttribute('aria-pressed', value === 'all' ? !values.size : values.has(value));
      }
    }
    const query = get('search').value.trim().split(/\s+/).map(normalize);
    const accept = (set, value) => !set.size || set.has(value);
    const order = get('sort').value,
      affiliation = get('aff').value;
    catalog = people
      .filter(
        (p) =>
          accept(filters.sinners, p.sinner) &&
          accept(filters.costs, String(p.cost)) &&
          (!filters.keys.size || p.keywords.some((k) => filters.keys.has(k))) &&
          (!affiliation || p.affiliations.includes(affiliation)) &&
          query.every((word) => p.search.includes(word))
      )
      .sort(
        (a, b) =>
          (order === 'new' ? 0 : order === 'asc' ? a.cost - b.cost : b.cost - a.cost) ||
          b.row.출시일.localeCompare(a.row.출시일) ||
          a.id - b.id
      );
    const { slice, nav } = paginate('catalog', catalog, 10);
    get('count').textContent = `인격 ${catalog.length} / ${people.length}`;
    updateCards(get('ids'), slice, (p) => {
      const body =
        cardArt(p) +
        `<span class="card-info"><b>${escape(p.name)}</b>
        <small>${escape(p.affiliations.join(' · '))}</small></span>`;
      return `<div class="idcard">${detailButton(p, body, 'info')}</div>`;
    }, rearrange);
    if (!slice.length) {
      get('ids').insertAdjacentHTML('beforeend',
        `<div class="empty">조건에 맞는 인격이 없습니다. ${button('clear', 'filters', '필터 초기화')}</div>`);
    }
    get('pager').innerHTML = nav;
  }

  function drawCard(p, index, animate) {
    const held = draw.locked.has(p.id);
    const lockIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0${
      held ? 'v3' : ''
    }M12 14v3"/></svg>`;
    const title = p.name.endsWith(' ' + p.sinner) ? p.name.slice(0, -p.sinner.length).trim() : p.name;
    const body =
      cardArt(p, true) +
      `<span class="card-info">
      <span class="stamp">${symbol(p.sinner)}${escape(p.sinner)}<em>${gradeBadge(p.grade)}</em></span>
      <b>${escape(title)}</b><small>${escape(p.affiliations.join(' · '))}</small></span>`;
    return `<div class="pull ${held ? 'held' : animate ? 'reveal' : ''}" style="animation-delay:${index * 45}ms">
      ${detailButton(p, body, 'draw-face')}
      ${button(
        'hold',
        p.id,
        lockIcon + (held ? '고정 해제' : '고정'),
        held,
        'hold',
        `aria-label="${escape(p.name)} 고정"`
      )}
    </div>`;
  }
  function renderDraw(animate = false) {
    const { locked, hand, total, count } = draw;
    const options = model.choices(total, locked);
    const budgets = totals
      .map((n) => button('total', n, n, total === n, '', model.choices(n, locked).length ? '' : 'disabled'))
      .join('');
    const patterns = options
      .map(
        (p) =>
          `<option value="${p.key}" ${p.key === draw.pattern ? 'selected' : ''}>${p.costs.join(' + ')}</option>`
      )
      .join('');
    const keywords = terms
      .map((t) => [t, hand.filter((p) => p.keywords.includes(t)).length])
      .filter(([, n]) => n)
      .sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `<span class="tag">${symbol(t)}${t} × ${n}</span>`)
      .join('');
    const dice =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" transform="rotate(12 12 12)"/><path d="M9 7h.1M17 9h.1M7 15h.1M15 17h.1M12 12h.1" style="stroke-width:2.7"/></svg>';
    const title =
      locked.size === 4
        ? '모두 고정 해제'
        : locked.size
        ? `나머지 ${4 - locked.size}명 뽑기`
        : count
        ? '다시 뽑기'
        : '랜덤 뽑기';
    get('draw').innerHTML = `<div class="drawbox">
      <div class="row between"><h2>랜덤 시작 편성</h2><span class="tag">${
        count ? `뽑기 ${count}회` : '예시 편성'
      }</span></div>
      <div class="row between" style="margin-top:15px">
        <div class="row"><b>총 코스트</b><div class="types">${budgets}</div></div>
        <label class="row"><b>코스트 조합</b><select id="sa-pattern"><option value="">조합도 랜덤</option>${patterns}</select></label>
      </div>
      <div class="hands">${hand.map((p, i) => drawCard(p, i, animate)).join('')}</div>
      <div class="row between drawbar">
        <div class="drawresult" aria-live="polite"><strong>${hand
          .map((p) => p.cost)
          .join(' + ')} = ${total} 코스트</strong><div class="row">${keywords}</div></div>
        ${button(locked.size === 4 ? 'unlock' : 'roll', 1, dice + title, null, 'primary spin')}
      </div>
    </div>
    <div class="row between" style="margin-top:10px"><small>인격을 고정하면 나머지만 다시 뽑아요. 실제 게임 확률과는 달라요.</small>
      ${locked.size && locked.size < 4 ? button('unlock', 1, '고정 모두 풀기') : ''}
    </div>`;
  }
  function roll() {
    draw.hand = model.draw(draw);
    draw.count++;
    renderDraw(true);
  }

  // 기록은 팩 등급과 관계없이 도상, 전투 종류, 팩 이름별로 분리한다.
  const memory = new Map();
  function recordKey() {
    return `limquiz_schema_v1_${pack.stage}_${pack.battle}_${pack.name}`;
  }
  function readRecord() {
    const key = recordKey();
    if (memory.has(key)) return memory.get(key);
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (
        Array.isArray(saved) &&
        saved.length === 2 &&
        saved.every((n) => typeof n === 'string' && /^\d{0,5}$/.test(n))
      )
        return saved;
    } catch {
      /* 저장소 접근이 차단된 경우에도 탭 안의 기록은 사용할 수 있다. */
    }
    return ['', ''];
  }
  function frequency(save) {
    const total = get('total').value,
      seen = get('seen').value;
    const output = get('freq');
    const valid =
      [total, seen].every((n) => /^\d{0,5}$/.test(n)) &&
      (!total || (Number(total) > 0 && Number(seen) <= Number(total)));
    output.textContent = !valid
      ? '횟수를 확인해 주세요'
      : !total || !seen
      ? '관측 기록 없음'
      : `${((Number(seen) / Number(total)) * 100).toFixed(1)}% · ${seen}/${total}전`;
    if (!save || !valid) return;
    const key = recordKey();
    memory.set(key, [total, seen]);
    try {
      if (!total && !seen) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify([total, seen]));
    } catch {
      output.textContent += ' · 현재 탭에서만 유지';
    }
  }
  function recordPanel() {
    const [total, seen] = readRecord();
    return `<details id="sa-notes" class="olog" ${pack.recording ? 'open' : ''}>
      <summary>${pack.name} 팩 자체가 뜬 비율 · 내 기록</summary>
      <div class="stack">
        <small>공개 출현율은 확인되지 않았어요. 같은 도상과 전투 종류에서 첫 보상 목록에 이 팩이 한 번이라도 뜬 전투를 세어 입력하세요. 팩 등급은 모두 합칩니다.</small>
        <div class="orow">${choices('stage', levels, pack.stage, (i) => i + '도상')}${choices(
      'battle',
      ['일반', '정예', '보스'],
      pack.battle
    )}</div>
        <div class="record">
          <label>전체 전투<input type="number" id="sa-total" min="1" max="99999" placeholder="회" value="${total}"></label>
          <label>${
            pack.name
          } 팩 등장<input type="number" id="sa-seen" min="0" max="99999" placeholder="회" value="${seen}"></label>
          <b id="sa-freq" class="gold" aria-live="polite"></b>
        </div>
      </div>
    </details>`;
  }
  function distribution(labels, values) {
    if (!values) return '<div class="estimate">이 등급의 E.G.O 확률은 아직 확인되지 않았어요.</div>';
    return labels
      .map(
        (name, i) => `<div class="chance ${!values[i] ? 'zero' : values[i] === Math.max(...values) ? 'peak' : ''}">
      <span>${name}</span>${bar(values[i])}<b>${values[i]}%</b>
    </div>`
      )
      .join('');
  }
  function packChooser() {
    const item = (name) => button('which', name, symbol(name) + name, pack.name === name);
    const list =
      pack.browse === '소속'
        ? groupAffiliations(people)
            .map(({ title, items }) => [title, items.filter(({ name }) => factions.includes(name))])
            .filter(([, items]) => items.length)
            .map(([title, items]) => `<h3>${title}</h3>${items.map(({ name }) => item(name)).join('')}`)
            .join('')
        : pack.browse === '수감자'
        ? sinners.map(item).join('')
        : '';
    const more = ['소속', '수감자']
      .map((label) =>
        button(
          'browse',
          label,
          label + (pack.browse === label ? ' −' : ' ＋'),
          (label === '소속' ? factions : sinners).includes(pack.name),
          '',
          `aria-expanded="${pack.browse === label}"`
        )
      )
      .join('');
    return `<b>팩 종류</b><div class="opick">${terms.map(item).join('')}${item(randomPack)}${more}</div>
      ${list ? `<div class="olist">${list}</div>` : ''}`;
  }
  function cardCount(label = true) {
    return `<div class="onums">${label ? '<small>인격 카드 수</small>' : ''}
      ${[2, 3, 5].map((n) => button('num', n, n + '장', pack.cards === n)).join('')}
    </div>`;
  }
  function targetButton(person, chance) {
    const extra = chance == null ? '' : ' · ' + format(chance);
    return button(
      'target',
      person.id,
      picture(person) + `<span>${escape(person.name)}<small>${person.cost}코스트${extra}</small></span>`
    );
  }
  function packOverview(odds) {
    const { rates, ego } = odds;
    const peak = (values, names) => names[values.indexOf(Math.max(...values))];
    const rows = odds.candidates(pack.name);
    const { content, nav } = paginate('candidates', rows, 6, ({ person, chance }) => targetButton(person, chance));
    return `<section class="pane stack">
      <div class="picks">
        ${packChooser()}
        <b>팩 등급</b>${choices('tier', levels, pack.tier, (n) => n + '등급')}
        <b>인격 카드 수</b>${cardCount(false)}
      </div>
    </section>
    <section class="pane stack">
      <div class="opacktitle" aria-live="polite">${symbol(pack.name)}<h2>${pack.tier}등급 ${pack.name} 팩에서 나올 인격</h2><small>${
      rows.length
    }명</small></div>
      ${
        rows.length
          ? `<small>인격 ${pack.cards}장 중 한 번 이상 보일 확률(추정)입니다. 인격을 누르면 다른 팩과 비교할 수 있어요.</small>
        <div class="mini">${content}</div>${nav}`
          : '<div class="estimate">이 등급에는 조건에 맞는 인격이 없어요. 다른 등급을 선택해 보세요.</div>'
      }
    </section>
    <details id="sa-dist" class="olog" ${pack.distribution ? 'open' : ''}>
      <summary>${pack.tier}등급의 코스트·E.G.O 등급별 확률 · 가장 흔한 카드는 ${peak(rates, groups)}코스트 인격 ${Math.max(...rates)}%${
      ego ? `, ${peak(ego, risk)} E.G.O ${Math.max(...ego)}%` : ''
    }</summary>
      <div class="odist">
        <div><div class="row between"><h3>인격 코스트</h3><small>인격 한 장 기준</small></div>
          ${distribution(
            groups.map((n) => n + '코스트'),
            rates
          )}
        </div>
        <div class="ego"><div class="row between"><h3>E.G.O 위험 등급</h3><small>E.G.O 한 장 기준</small></div>
          ${distribution(risk, ego)}
        </div>
      </div>
    </details>${recordPanel()}`;
  }
  function compareTarget(odds) {
    const p = pack.target;
    const results = odds.compare(p);
    const peak = results[0].chance;
    const leaders = results.filter((r) => r.chance === peak).map((r) => r.pack + ' 팩');
    const rates = data.costRates.map((r) => r[p.band]);
    const best = rates.indexOf(Math.max(...rates)) + 1;
    const message = peak
      ? `<strong>${leaders.join(' · ')}</strong>에서 가장 높아요. 인격 ${
          pack.cards
        }장 중 한 번 이상 보일 확률은 약 <strong>${format(peak)}</strong>예요.`
      : `${pack.tier}등급에서는 ${groups[p.band]}코스트가 나오지 않아요. ${button(
          'tier',
          best,
          best + '등급 보기'
        )}`;
    const lines = results
      .map(({ pack: name, count, chance }) =>
        button(
          'goto',
          name,
          `<span>${symbol(name)}${name} 팩</span><small>후보 ${count}명</small>${bar(chance)}<strong>${format(
            chance
          )}</strong>`,
          null,
          chance === peak ? 'prob top' : 'prob'
        )
      )
      .join('');
    return `<div class="pane ohero">
      ${picture(p)}
      <div class="stretch"><h2>${escape(p.name)}</h2>
        <div class="row"><span class="tag">${p.cost}코스트</span><small>${p.packs.join(' · ')}</small></div>
      </div>
      <div class="row">${detailButton(p, '인격 상세', '')}${button('change', 1, '인격 변경', null, 'primary')}</div>
    </div>
    <div class="pane stack omarks">
      <div class="row between"><h3>${groups[p.band]}코스트가 나올 확률</h3><small>인격 한 장 기준</small></div>
      ${choices('tier', levels, pack.tier, (i) => i + '등급<br>' + rates[i - 1] + '%')}
      <div class="row between oprompt"><div class="row"><h2>팩별 등장 확률</h2><span class="tag">추정</span></div>${cardCount()}</div>
      <div class="estimate" aria-live="polite">${message}</div>
      ${peak ? `<div>${lines}</div><small>후보 수는 같은 코스트 구간에서 팩 조건에 맞는 인격 수예요.</small>` : ''}
    </div>`;
  }
  function searchTargets() {
    const query = normalize(get('find').value);
    const matches = people.filter(
      (p) => p.search.includes(query) || p.packs.some((k) => normalize(k).includes(query))
    );
    const { content, nav } = paginate('search', matches, 9, (p) => targetButton(p));
    get('results').innerHTML = `<small>${matches.length}개 인격</small>
      <div class="mini">${content || '<p class="empty">일치하는 인격이 없습니다.</p>'}</div>${nav}`;
  }
  function renderPack() {
    const dest = get('pack');
    const switcher = `<div class="switcher">
      ${button('sub', 'packs', '팩으로 찾기', pack.view === 'packs')}
      ${button('sub', 'ids', '인격으로 찾기', pack.view === 'ids')}
    </div>`;
    if (pack.finding) {
      dest.innerHTML =
        switcher +
        `<div class="pane stack">
        <div class="osearch"><input id="sa-find" aria-label="목표 인격 검색" placeholder="인격명, 수감자 또는 소속 검색" type="search" maxlength="70">${button(
          'change',
          0,
          '취소'
        )}</div>
        <div id="sa-results" aria-live="polite"></div></div>`;
      searchTargets();
      return;
    }
    const odds = model.odds(pack.tier, pack.cards);
    dest.innerHTML = switcher + (pack.view === 'ids' ? compareTarget(odds) : packOverview(odds));
    if (pack.view === 'packs') {
      get('dist').ontoggle = (e) => {
        if (e.target.isConnected) pack.distribution = e.target.open;
      };
      get('notes').ontoggle = (e) => {
        if (e.target.isConnected) pack.recording = e.target.open;
      };
      frequency(false);
    }
  }

  function guideList(items, action, selected) {
    return `<div class="side-list">${items
      .map(([name, meta], i) =>
        button(
          action,
          i,
          `<span>${name}</span><small>${action === 'event' ? meta + '도상' : meta.split(' · ')[0]}</small>`,
          selected === i
        )
      )
      .join('')}</div>`;
  }
  function renderEvent() {
    const [name, stage, kind, options, hint] = data.events[eventIndex];
    const rows = options
      .map(
        ([label, result, hp, damage], j) => `<div class="choice">
      <div class="letter">${'ABC'[j]}</div>
      <div><h3>${label}</h3><p>${effectText(result)}</p></div>
      <div class="danger"><b>적 체력 +${hp}%</b><span>또는 피해 +${damage}%</span></div>
    </div>`
      )
      .join('');
    const tier = name === '위조 명함' ? 4 : name === '소문으로 가득찬 벽' ? 6 : null;
    get('event').innerHTML = `<div class="side">${guideList(data.events, 'event', eventIndex)}
      <div class="pane stack">
        <div class="row between"><h2 class="event-name">${name}</h2><span class="tag">${kind}</span></div>
        <small>제${stage}도상 · 고난은 두 효과 중 하나만 적용되며 판이 끝날 때까지 누적됩니다.</small>
        <div>${rows}<div class="choice"><div class="letter">–</div><div><h3>받지 않기</h3><small>보상과 고난 모두 없음</small></div></div></div>
        <div class="estimate">${effectText(hint)}</div>
        ${tier ? button('eventpack', tier, tier + '등급 팩 확률 보기 →') : ''}
      </div></div>`;
  }
  function renderBoss() {
    const [name, type, unlock, steps] = data.bosses[bossIndex];
    const tip =
      bossIndex === 0
        ? '첫 클리어 뒤 3도상의 붉은 이벤트에서 보스를 선택할 수 있습니다.'
        : bossIndex < 4
        ? '청소부, 리카르도, 파수견을 모두 클리어하면 미네로 이어지는 선택지가 열립니다.'
        : bossIndex === 4
        ? '세 갈래 보스를 모두 깬 뒤 3도상에서 골목을 지나 4도상에서 검은 구름을 베는 선택지를 고르세요.'
        : '미네 클리어 후 4도상에서 구름을 흩어내고 5도상에서 자장가를 따라가세요.';
    get('boss').innerHTML = `<div class="side">${guideList(data.bosses, 'boss', bossIndex)}
      <div class="pane stack">
        <div><small>해금 경로　${unlock}</small><h2 class="event-name">${name}</h2></div>
        <div class="row"><b>권장 속성</b>${type.split(' · ').map(badge).join('')}</div>
        <div class="oprompt"></div>
        ${steps
          .map(
            ([title, desc], j) =>
              `<div class="phase"><i>${j + 1}</i><div><h3 class="gold">${title}</h3><p>${effectText(desc)}</p></div></div>`
          )
          .join('')}
        <div class="estimate">${tip}</div>
      </div></div>`;
  }

  const renderers = {
    deck: renderCatalog,
    pack: renderPack,
    draw: renderDraw,
    event: renderEvent,
    boss: renderBoss
  };
  const leads = {
    deck: '인격마다 정해진 코스트를 수감자, 소속, 키워드로 찾아봅니다.',
    pack: '팩 종류와 등급을 고르면 나올 수 있는 인격과 확률을 보여줍니다.',
    event: '이벤트마다 선택지의 보상과 고난을 비교합니다.',
    boss: '보스별 권장 속성과 대처 순서를 정리했습니다.',
    draw: '코스트 합계에 맞춰 시작 인격 4명을 무작위로 뽑아 보는 놀이입니다.'
  };
  const tabBar = root.querySelector('.tabs');
  const selectTab = setupTabs(tabBar, 'tab', get);
  const underline = document.createElement('span');
  underline.className = 'tab-underline';
  underline.setAttribute('aria-hidden', 'true');
  function alignUnderline() {
    const active = tabBar.querySelector('[aria-selected=true]');
    if (underline.parentElement === active) return;
    // 도착 위치와 너비는 탭에 맡기고, 이동 중 다시 누르면 보이는 위치부터 이어 간다.
    const from = underline.getBoundingClientRect();
    underline.getAnimations?.().forEach(animation => animation.cancel());
    active.append(underline);
    if (!from.width || !underline.animate || active.matches(':focus-visible') ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = underline.getBoundingClientRect();
    if (!to.width) return;
    // 이동 중 화면 폭이 바뀌어도 남은 거리가 탭 너비를 따라가게 한다.
    const offset = ((from.left - to.left) / to.width) * 100;
    underline.animate([
      { transform: `translateX(${offset}%) scaleX(${from.width / to.width})` },
      { transform: 'none' }
    ], { duration: 280, easing: 'ease-in-out' });
  }
  function activate(next, refresh = false) {
    tab = next;
    // 이미 그린 카드 목록은 탭을 오갈 때 그대로 유지한다.
    const hasCatalog = tab === 'deck' && get('ids').childElementCount;
    const hasPack = tab === 'pack' && get('pack').childElementCount && !pack.finding && !pack.browse;
    if (tab === 'pack') {
      pack.finding = false;
      pack.browse = '';
    }
    selectTab(next);
    get('lead').textContent = leads[tab];
    if (refresh || (!hasCatalog && !hasPack)) renderers[tab]();
    alignUnderline();
  }

  function jumpToPack(view) {
    pack.view = view;
    page.candidates = 0;
    activate('pack', true);
    const active = get('pack').querySelector('.switcher [aria-pressed=true]');
    active.focus({ preventScroll: true });
    active.scrollIntoView({ block: 'nearest' });
  }
  function showTarget(id) {
    pack.target = byId.get(id);
    jumpToPack('ids');
  }
  function toggle(set, value) {
    if (set.has(value)) set.delete(value);
    else set.add(value);
  }
  function updateCatalog(rearrange = true) {
    page.catalog = 0;
    renderCatalog(rearrange);
  }
  get('search').oninput = () => updateCatalog(false);
  get('aff').onchange = get('sort').onchange = () => updateCatalog();
  get('pack').addEventListener('input', (e) => {
    if (e.target.id === 'sa-find') {
      page.search = 0;
      searchTargets();
    }
    if (['sa-total', 'sa-seen'].includes(e.target.id)) frequency(true);
  });
  get('draw').addEventListener('change', (e) => {
    if (e.target.id !== 'sa-pattern') return;
    draw.pattern = e.target.value;
    roll();
    get('pattern').focus({ preventScroll: true });
  });

  root.addEventListener('click', (event) => {
    const b = event.target.closest('button');
    if (!b || b.disabled) return;
    const [action, value] = Object.entries(b.dataset)[0];
    if (action === 'id') {
      const list = tab === 'draw' ? draw.hand : tab === 'deck' ? catalog : people;
      return openIdentity(
        list,
        list.findIndex((p) => p.id === value)
      );
    }
    if (action === 'target') return showTarget(value);
    if (action === 'goto' || action === 'eventpack') {
      if (action === 'eventpack') {
        pack.tier = Number(value);
        pack.name = pack.tier === 6 ? randomPack : [...filters.keys][0] || terms[0];
      } else pack.name = value;
      pack.recording = false;
      return jumpToPack('packs');
    }
    if (action === 'tab') {
      if (tab !== value) activate(value);
      return;
    }

    if (Object.hasOwn(filters, action)) {
      if (value === 'all') filters[action].clear();
      else toggle(filters[action], value);
      updateCatalog();
    } else if (action === 'clear') {
      for (const set of Object.values(filters)) set.clear();
      get('aff').value = get('search').value = '';
      updateCatalog();
      get('search').focus({ preventScroll: true });
    } else if (Object.hasOwn(page, action)) {
      page[action] = Number(value);
      if (action === 'search') searchTargets();
      else renderers[tab]();
      const anchor = action === 'search' ? '#sa-find' : action === 'catalog' ? '#sa-count' : '.opacktitle';
      root.querySelector(anchor).scrollIntoView({ block: 'nearest' });
    } else if (tab === 'draw') {
      if (action === 'hold') toggle(draw.locked, value);
      if (action === 'unlock') draw.locked.clear();
      if (action === 'total') {
        if (draw.total === Number(value)) return;
        draw.total = Number(value);
        draw.pattern = '';
      }
      if (action === 'roll' || action === 'total') roll();
      else renderDraw();
    } else if (tab === 'pack') {
      if (action === 'change') {
        pack.finding = value === '1';
        page.search = 0;
      }
      if (action === 'sub') {
        pack.view = value;
        pack.finding = false;
        pack.browse = '';
      }
      if (action === 'browse') pack.browse = pack.browse === value ? '' : value;
      if (action === 'which') {
        pack.name = value;
        pack.browse = '';
        pack.recording = false;
      }
      if (action === 'num') pack.cards = Number(value);
      if (action === 'tier') pack.tier = Number(value);
      if (['num', 'tier', 'which'].includes(action)) page.candidates = 0;
      if (action === 'stage' || action === 'battle') {
        pack[action] = action === 'stage' ? Number(value) : value;
        pack.recording = true;
      }
      renderPack();
      if (pack.finding) return get('find').focus({ preventScroll: true });
    } else if (action === 'event') {
      eventIndex = Number(value);
      renderEvent();
    } else if (action === 'boss') {
      bossIndex = Number(value);
      renderBoss();
    }

    if (!b.isConnected) {
      const container = get(tab);
      const replacement =
        container.querySelector(`[data-${action}="${CSS.escape(value)}"]`) ||
        container.querySelector(`[data-${action}]:enabled`);
      replacement?.focus({ preventScroll: true });
    }
  });
  setupCatalog();
  activate(tab);
  return { showTarget };
};

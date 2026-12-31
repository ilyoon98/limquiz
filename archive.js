(() => {
  const $ = selector => document.querySelector(selector);
  const data = window.LIMQUIZ_LOCAL_DATA;
  const modes = {
    identity: { title: '인격', file: 'data.json', hint: '인격·수감자·소속·스킬 검색', grades: ['★★★', '★★', '★'] },
    ego: { title: 'EGO', file: 'egoData.json', hint: 'EGO명, 수감자, 효과 검색', grades: ['ZAYIN', 'TETH', 'HE', 'WAW', 'ALEPH'] },
    gift: { title: 'EGO 기프트', file: 'egoGiftData.json', hint: '기프트·전용 팩·효과 검색', grades: ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'EX'] }
  };
  if (!Object.values(modes).every(mode => Array.isArray(data?.[mode.file]))) return;

  const sinners = {
    이상: 'yisang', 파우스트: 'faust', 돈키호테: 'donquixote', 료슈: 'ryoshu',
    뫼르소: 'meursault', 홍루: 'honglu', 히스클리프: 'heathcliff', 이스마엘: 'ishmael',
    로쟈: 'rodion', 싱클레어: 'sinclair', 오티스: 'outis', 그레고르: 'gregor'
  };
  const sins = { 분노: 'wrath', 색욕: 'lust', 나태: 'sloth', 탐식: 'gluttony', 우울: 'gloom', 오만: 'pride', 질투: 'envy' };
  const terms = ['화상', '출혈', '진동', '파열', '침잠', '호흡', '충전'];
  const keywordIcons = { 화상: 'Burn', 출혈: 'Bleed', 진동: 'Tremor', 파열: 'Rupture', 침잠: 'Sinking', 호흡: 'Poise', 충전: 'Charge' };
  const attackIcons = { 참격: 'Slash', 관통: 'Pierce', 타격: 'Blunt' };
  const attacks = Object.keys(attackIcons);
  // 흑운회 와카슈 로쟈의 비어 있는 세 칸만 Limbus Deck의 기본 스킬 속성으로 보완.
  const missingSins = { '10902': ['우울', '색욕', '오만'] };
  const skillGroups = ['sin', 'attack', 'skillTerm'];
  // 0번은 번호를 가리지 않는 조건, 1~3번은 해당 번호의 스킬에만 거는 조건이다.
  const slotNames = ['스킬 중 하나가', '1스킬이', '2스킬이', '3스킬이'];
  const affiliationGroups = [
    ['림버스 컴퍼니', /^(림버스 컴퍼니|LC[A-Z])$/],
    ['날개와 산하', /^[A-Z]사|^흑수 - |^(가씨 가문|로보토미 본사)$/],
    ['협회', /협회$/],
    ['손가락과 거미집', /^(엄지|검지|중지|약지|소지|거미집|점묘파|신체파|야수파|7대 패밀리)$/],
    ['사무소와 공방', /사무소|공방$/],
    ['그 외', /./]
  ];
  const filters = { emblems: new Set(), grade: new Set(), keyword: new Set(), extra: new Set(), affiliations: new Set() };
  const newSlot = () => ({ sin: new Set(), attack: new Set(), skillTerm: new Set(), logic: 'or' });
  let slots, current, logic;
  const dialog = $('dialog');
  const giftRecipes = window.ARCHIVE_GIFT_RECIPES || {};
  const giftEffects = window.ARCHIVE_GIFT_EFFECTS || {};
  // 원본의 조건속성은 한 단계의 효과만 분석한다. 다른 단계 및 생략된 스킬 조건을 보완한다.
  const extraGiftConditions = { 180: '나태', 244: '색욕', 265: '탐식', 485: '오만' };
  const giftResults = new Map();
  for (const [result, materials] of Object.entries(giftRecipes)) {
    for (const id of materials) {
      if (!giftResults.has(id)) giftResults.set(id, []);
      giftResults.get(id).push(Number(result));
    }
  }
  const giftTrail = [];
  let giftsById, fusionOnly = false;
  const pageSize = 24;
  let mode, rows, results, page, selected;
  let schema;
  let awakened = true;

  function escape(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  const chevron = {
    previous: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>'
  };

  // 소속을 종류별로 묶고, 묶음 안에서는 인격이 많은 순서로 정렬한다.
  function groupAffiliations(items) {
    const counts = new Map();
    for (const name of items.flatMap(item => item.affiliations)) counts.set(name, (counts.get(name) || 0) + 1);
    const groups = affiliationGroups.map(([title]) => ({ title, items: [] }));
    for (const [name, count] of counts) {
      groups[affiliationGroups.findIndex(([, pattern]) => pattern.test(name))].items.push({ name, count });
    }
    for (const group of groups) group.items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
    return groups.filter(group => group.items.length);
  }

  const normalize = value => value.toLowerCase().replace(/[\s.·]/g, '');
  const numbered = (row, key, suffix = '') => [1, 2, 3].map(i => row[key + i + suffix]).filter(Boolean);
  function entry(row) {
    const name = row.인격명 || row.이름;
    const grade = row.성급 || row.등급;
    const keywords = row.인격명 ? numbered(row, '키워드') :
      [...new Set((row.키워드 || '').split(',').map(s => s.trim().split(' ')[0]).filter(Boolean))];
    const affiliations = numbered(row, '소속');
    const effects = mode === 'gift' ? giftEffects[row.ID] || [row.효과] : null;
    // 기프트의 속성은 내부 분류값이다. 목록은 전 단계의 발동 조건, 상세는 선택한 단계만 표시한다.
    const emblems = effects ? Object.keys(sins).filter(sin =>
      (row.조건속성?.includes(sin) || extraGiftConditions[row.ID] === sin) &&
      effects.some(text => text.includes(sin))) : [row.수감자];
    const search = normalize([name, row.수감자, grade, ...affiliations, ...keywords,
      effects ? effects.join('|').replaceAll('**', '') : row.효과, row.자원,
      effects ? emblems.join('|') : row.속성, ...numbered(row, '스킬', '명'), ...(row.전용팩 || [])].join('|'));
    const skills = row.인격명 ? [1, 2, 3].map(i => ({
      number: i, sin: row['스킬' + i + '속성'] || missingSins[row.ID]?.[i - 1], attack: row['스킬' + i + '유형'],
      name: row['스킬' + i + '명'], image: row['스킬' + i + '아이콘'],
      coins: window.ARCHIVE_SKILL_COINS?.[row.ID]?.[i - 1],
      terms: window.ARCHIVE_SKILL_KEYWORDS?.[row.ID]?.[i - 1] || []
    })) : [];
    return { row, name, grade, keywords, affiliations, search, skills, effects, emblems };
  }

  function icon(name) {
    if (name === '파괴 불가 코인') return '<img class="keyword-icon" src="./images/archive-ego/unbreakable.webp" alt="">';
    if (attackIcons[name]) return `<img class="attack-icon" src="./images/archive-skills/${attackIcons[name]}.webp" alt="">`;
    if (keywordIcons[name]) return `<img class="keyword-icon" src="./images/archive-keywords/${keywordIcons[name]}.png" alt="">`;
    if (!sinners[name] && !sins[name]) return '';
    const file = sinners[name] ? 'sinners/' + sinners[name] : 'sins/' + sins[name];
    return `<img src="./images/${file}.webp" alt="">`;
  }

  // 효과 설명에 나오는 키워드, 속성, 공격 유형을 어느 화면에서나 같은 아이콘으로 표시한다.
  // 과다출혈과 탐식극은 이름만 겹치는 다른 효과다.
  const effectTerms = new RegExp([
    '파괴 불가 코인', ...[...terms, ...Object.keys(sins), ...attacks].map(word =>
      word === '출혈' ? '(?<!과다)출혈' : word === '탐식' ? '탐식(?!극)' : word)
  ].join('|'), 'g');
  function effectText(text) {
    return escape(text)
      .replace(/^(\[[^\]]+\])/gm, '<b class="timing">$1</b>')
      .replace(effectTerms, word => `<span class="term">${icon(word)}${word}</span>`)
      .replace(/\*\*([\s\S]*?)\*\*/g, '<strong>$1</strong>');
  }

  function gradeBadge(grade) {
    if (/^★+$/.test(grade)) {
      return `<img class="rank" src="./images/archive-ui/rank${grade.length}.webp" alt="${grade.length}성">`;
    }
    return modes.ego.grades.includes(grade)
      ? `<img class="ego-grade" src="./images/archive-ego/${grade}.webp" alt="${grade}">`
      : escape(grade);
  }

  function choices(id, values, icons = false) {
    $('#' + id).innerHTML = values.map(value => {
      const label = id === 'grade' ? gradeBadge(value) : (icons ? icon(value) : '') + escape(value);
      return `<button value="${escape(value)}" class="${terms.includes(value) ? value : ''}">${label}</button>`;
    }).join('');
  }

  // 상위 도감과 도상구축 메뉴는 같은 방향키 동작을 사용한다.
  function setupTabs(group, key, panelFor) {
    const tabs = [...group.children];
    group.setAttribute('role', 'tablist');
    for (const tab of tabs) {
      const name = tab.dataset[key];
      const panel = panelFor(name);
      tab.id = 'archive-' + key + '-' + name;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
    }
    group.addEventListener('keydown', event => {
      const index = tabs.indexOf(event.target);
      if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
      const next = {
        ArrowRight: tabs[(index + 1) % tabs.length],
        ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length],
        Home: tabs[0], End: tabs.at(-1)
      }[event.key];
      if (!next) return;
      event.preventDefault();
      next.focus();
      if (next !== event.target) next.click();
    });
    return selected => {
      for (const tab of tabs) {
        const active = tab.dataset[key] === selected;
        tab.setAttribute('aria-selected', active);
        tab.tabIndex = active ? 0 : -1;
      }
      // 인격, EGO, 기프트는 목록 패널 하나를 공유한다.
      const panel = panelFor(selected);
      for (const tab of tabs) {
        const target = panelFor(tab.dataset[key]);
        target.hidden = target !== panel;
        if (tab.dataset[key] === selected) panel.setAttribute('aria-labelledby', tab.id);
      }
    };
  }
  const selectMode = setupTabs($('#modes'), 'mode', key => key === 'schema' ? $('#sc-archive') : $('#catalog'));

  function switchMode(key) {
    mode = key;
    selectMode(key);
    if (key === 'schema') {
      schema ??= window.initSchemacraft({
        identities: data[modes.identity.file].map(entry),
        terms, icon, art, escape, normalize, setupTabs, updateCards,
        groupAffiliations, effectText, gradeBadge, chevron,
        openIdentity(list, index) {
          results = list;
          show(index);
        }
      });
      return;
    }
    const info = modes[key];
    rows = data[info.file].map(entry);
    const gift = key === 'gift';
    const identity = key === 'identity';
    if (gift) giftsById = new Map(rows.map(item => [Number(item.row.ID), item]));
    $('#query').placeholder = info.hint;
    $('#awaken').hidden = !identity;
    $('#formulaKey').hidden = !identity;
    $('#cards').className = key;
    $('#emblems').hidden = gift;
    $('#emblems').innerHTML = gift ? '' : `<button value=""><svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>전체</button>` +
      Object.keys(sinners).map(name => `<button value="${name}">${icon(name)}${name}</button>`).join('');
    choices('condition', gift ? Object.keys(sins) : [], true);
    $('#gradeLabel').textContent = identity ? '성급' : '등급';
    choices('grade', info.grades.filter(g => rows.some(item => item.grade === g)));
    $('#keywordLabel').textContent = '키워드';
    choices('keyword', gift ? [...terms, ...attacks] : terms, true);
    $('#skillLine').hidden = $('#affiliationLine').hidden = !identity;
    $('#conditionLine').hidden = $('#fusionLine').hidden = !gift;
    $('#extraLine').hidden = identity;
    $('#extra').classList.toggle('sins', !gift);
    $('#extraLine').classList.toggle('term-line', !gift);
    $('#extraLabel').textContent = gift ? '강화' : '속성';
    choices('extra', gift ? ['강화 가능', '강화 불가'] : Object.keys(sins), !gift);
    if (identity) {
      $('#affiliationGroups').innerHTML = groupAffiliations(rows).map(({ title, items }) => `<section>
        <h3>${title}</h3><div class="choices">${items.map(({ name, count }) =>
          `<button value="${escape(name)}">${escape(name)}<small>${count}</small></button>`).join('')}</div>
      </section>`).join('');
      choices('sin', Object.keys(sins), true);
      choices('attack', attacks, true);
      choices('skillTerm', terms, true);
    }
    const orders = identity ? ['최신순', '인격순', '이름순', '성급순'] : ['번호순', '이름순', '등급순'];
    $('#sort').replaceChildren(...orders.map(v => new Option(v, v)));
    reset(false);
  }

  function reset(rearrange = true) {
    $('#query').value = '';
    fusionOnly = false;
    Object.values(filters).forEach(set => set.clear());
    toggleAffiliations(false);
    toggleSkills(false);
    slots = slotNames.map(newSlot);
    current = 0;
    logic = 'or';
    filter(rearrange);
  }

  const active = slot => skillGroups.some(group => slot[group].size);
  const accepts = (set, value) => !set.size || set.has(value);
  function matchesTerms(values, selectedTerms, combination) {
    if (!selectedTerms.size) return true;
    if (combination === 'and') return [...selectedTerms].every(term => values.includes(term));
    return values.some(term => selectedTerms.has(term));
  }

  function matchesSkill(skill, condition) {
    return accepts(condition.sin, skill.sin) && accepts(condition.attack, skill.attack)
      && matchesTerms(skill.terms, condition.skillTerm, condition.logic);
  }

  function toggleAffiliations(open) {
    $('#affiliations').hidden = !open;
    $('#affiliation').setAttribute('aria-expanded', open);
    if (open) return;
    $('#affiliationQuery').value = '';
    searchAffiliations();
  }

  function toggleSkills(open) {
    $('#skillFilters').hidden = !open;
    $('#skillToggle').setAttribute('aria-expanded', open);
  }

  function searchAffiliations() {
    const query = normalize($('#affiliationQuery').value);
    let found = false;
    for (const section of $('#affiliationGroups').children) {
      const buttons = [...section.querySelectorAll('button')];
      for (const button of buttons) button.hidden = !normalize(button.value).includes(query);
      section.hidden = buttons.every(button => button.hidden);
      found ||= !section.hidden;
    }
    $('#affiliationEmpty').hidden = found;
  }

  function selectSlot(next) {
    if (next === current) return;
    // 조건이 하나뿐이면 '아무 스킬'과 특정 번호 사이에서 그대로 옮긴다.
    // 번호끼리 오갈 때는 스킬마다 다른 조건을 더할 수 있도록 각각 유지한다.
    const move = active(slots[current]) && slots.filter(active).length === 1 && (!current || !next);
    if (move) [slots[current], slots[next]] = [slots[next], slots[current]];
    current = next;
    if (move) filter();
    else syncControls();
  }

  function slotLabel(slot, i) {
    const words = [...slot.skillTerm];
    const parts = [[...slot.sin].join(' 또는 '), [...slot.attack].join(' 또는 '),
      words.length ? words.join(slot.logic === 'and' ? '+' : ' 또는 ') + ' 키워드' : ''];
    return slotNames[i] + ' ' + parts.filter(Boolean).join(' · ');
  }

  function addSummary(label, onRemove) {
    const button = document.createElement('button');
    button.innerHTML = escape(label) + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    button.setAttribute('aria-label', label + ' 조건 삭제');
    button.onclick = () => {
      onRemove();
      filter();
      ($('#summary button') || $('#query')).focus({ preventScroll: true });
    };
    $('#summary').append(button);
  }

  function syncControls() {
    const slot = slots[current];
    $('#fusionOnly').setAttribute('aria-pressed', fusionOnly);
    // 키워드를 둘 이상 골랐을 때만 묶는 방식을 묻는다. 기프트의 키워드는 항목마다 한 개 이하라 필요 없다.
    $('#logic').hidden = mode === 'gift' || filters.keyword.size < 2;
    $('#skillLogic').hidden = slot.skillTerm.size < 2;
    for (const [id, value] of [['logic', logic], ['skillLogic', slot.logic], ['slots', String(current)]]) {
      for (const button of $('#' + id).children) button.setAttribute('aria-pressed', button.value === value);
    }
    const help = current ? '번호마다 다른 조건을 걸 수 있어요.' : '1·2·3스킬 중 하나라도 맞으면 찾아요.';
    if ($('#slotHelp').textContent !== help) $('#slotHelp').textContent = help;
    const groups = { ...filters, sin: slot.sin, attack: slot.attack, skillTerm: slot.skillTerm };
    for (const container of $('#filters').querySelectorAll('[data-filter]')) {
      const values = groups[container.dataset.filter];
      for (const button of container.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', button.value ? values.has(button.value) : !values.size);
      }
    }
    slots.forEach((item, i) => $('#slots').children[i].classList.toggle('chosen', active(item)));

    $('#summary').replaceChildren();
    for (const name of filters.affiliations) addSummary(name, () => filters.affiliations.delete(name));
    slots.forEach((item, i) => {
      if (active(item)) addSummary(slotLabel(item, i), () => { slots[i] = newSlot(); });
    });
    const count = Object.entries(filters).reduce((sum, [key, set]) =>
      sum + (key === 'emblems' && mode !== 'gift' ? 0 : set.size), 0) + slots.filter(active).length + Number(fusionOnly);
    $('#filterToggle').textContent = count ? '필터 ' + count : '필터';
    $('#filterToggle').classList.toggle('chosen', count > 0);
  }

  function filter(rearrange = true) {
    page = 1;
    syncControls();
    const query = $('#query').value.trim().split(/\s+/).map(normalize);
    results = rows.filter(({row, grade, search, keywords, affiliations, skills, effects, emblems}) => {
      if (fusionOnly && !giftRecipes[row.ID]) return false;
      if (!matchesTerms(emblems, filters.emblems, 'or') || !accepts(filters.grade, grade)) return false;
      if (!matchesTerms(keywords, filters.keyword, logic)) return false;
      if (mode === 'identity') {
        if (!matchesTerms(affiliations, filters.affiliations, 'or')) return false;
        if (!slots.every((slot, i) => !active(slot) || (i
          ? matchesSkill(skills[i - 1], slot)
          : skills.some(skill => matchesSkill(skill, slot))))) return false;
      } else {
        const extra = mode === 'ego' ? row.속성 : (effects.length > 1 ? '강화 가능' : '강화 불가');
        if (!accepts(filters.extra, extra)) return false;
      }
      return query.every(word => search.includes(word));
    });
    const order = $('#sort').value;
    const grades = modes[mode].grades;
    results.sort((a, b) => {
      // 인격 ID는 수감자 번호 뒤에 해당 수감자의 인격 번호가 붙는다.
      if (order === '인격순') return Number(a.row.ID) - Number(b.row.ID);
      if (order === '이름순') return a.name.localeCompare(b.name, 'ko');
      if ((order === '성급순' || order === '등급순') && a.grade !== b.grade) {
        const diff = grades.indexOf(a.grade) - grades.indexOf(b.grade);
        return mode === 'identity' ? diff : -diff;
      }
      if (mode === 'identity') return b.row.출시일.localeCompare(a.row.출시일);
      return Number(b.row.ID) - Number(a.row.ID);
    });
    render(rearrange);
  }

  function art(row, useAwakened) {
    return row.아이콘 || (useAwakened && row['이미지(각성)']) || row['이미지(일반)'];
  }

  function tags(words) {
    return words.map(word => {
      const key = word.split(' ')[0];
      return `<span class="tag ${escape(key)}">${icon(key)}${escape(word)}</span>`;
    }).join('');
  }

  function highlighted(skill) {
    return slots.some((slot, i) => active(slot) && (i ? skill.number === i : matchesSkill(skill, slot)));
  }

  function emblem(skill) {
    const sin = sins[skill.sin];
    const frame = sin && sin[0].toUpperCase() + sin.slice(1) + skill.number;
    return `<span class="skill-emblem" aria-hidden="true">
      <img class="skill-art" loading="lazy" src="${escape(skill.image)}" alt="">
      ${frame ? `<img class="skill-frame" src="./images/archive-skills/${frame}.webp" alt="">` : ''}
    </span>`;
  }

  function signed(value) {
    return value < 0 ? '−' + Math.abs(value) : '+' + value;
  }

  function coinText(coins) {
    if (!coins) return '위력 미등록';
    const [base, power, count] = coins;
    return `기본 위력 ${base}, 코인 ${count}개, 코인당 위력 ${signed(power)}`;
  }

  function coinRow(count) {
    const coin = '<img src="./images/archive-skills/Coin.webp" alt="">';
    return `<span class="coin-row" role="img" aria-label="코인 ${count}개">${coin.repeat(count)}</span>`;
  }

  function skillPreview(skill) {
    const { number, sin, attack, name, coins } = skill;
    const label = `${number}스킬 ${name} · ${sin || ''} ${attack} · ${coinText(coins)}`;
    return `<span class="mini-skill ${highlighted(skill) ? 'hit' : ''}" title="${escape(label)}" aria-label="${escape(label)}" role="img">
      <span class="mini-number">${number}</span>
      <span class="mini-badge">${emblem(skill)}${icon(attack)}</span>
      ${coins ? coinRow(coins[2]) : ''}
      <span class="formula">${coins ? `${coins[0]} <b class="${coins[1] < 0 ? 'minus' : ''}">${signed(coins[1])}</b>` : '—'}</span>
    </span>`;
  }

  function card(item, index) {
    const {row, name, grade, keywords, skills, emblems} = item;
    const label = mode === 'ego' ? name + ' ' + row.수감자 : name;
    const badge = mode === 'gift' && emblems.length
      ? `<span class="gift-conditions" title="조건 속성 · ${emblems.join(' · ')}">${emblems.map(icon).join('')}</span>`
      : icon(row.수감자);
    return `<button class="card" data-index="${index}" aria-haspopup="dialog">
      <span class="face">
      <img class="art" loading="lazy" src="${escape(art(row, awakened))}" alt="">
      <span class="card-top">${gradeBadge(grade)}${badge}</span>
      <span><span class="card-title">${escape(label)}</span>
      <span class="tags">${tags(keywords.length ? keywords : [mode === 'gift' ? '범용' : '키워드 없음'])}
        ${mode === 'gift' && giftRecipes[row.ID] ? '<span class="tag fusion-tag">조합</span>' : ''}</span></span>
      </span>
      ${skills.length ? `<span class="skill-strip">${skills.map(skillPreview).join('')}</span>` : ''}
    </button>`;
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let keyboard = false;
  $('#archive').addEventListener('keydown', () => { keyboard = true; }, true);
  $('#archive').addEventListener('pointerdown', () => { keyboard = false; }, true);

  // 필터를 연달아 바꿔도 이전 애니메이션의 현재 위치에서 다음 자리로 이어진다.
  function updateCards(grid, items, makeCard, rearrange, refresh) {
    const animate = rearrange && !keyboard && typeof grid.animate === 'function';
    const previous = new Map();
    for (const node of grid.children) {
      if (!rearrange || !node.dataset.cardId) continue;
      previous.set(node.dataset.cardId, {
        node,
        rect: animate && node.getBoundingClientRect(),
        opacity: animate && getComputedStyle(node).opacity
      });
    }
    for (const node of grid.children) node.getAnimations?.().forEach(animation => animation.cancel());

    const template = document.createElement('template');
    const cards = items.map((item, i) => {
      const id = String(item.row.ID);
      const old = previous.get(id);
      if (old) {
        previous.delete(id);
        // 퇴장 도중 필터를 되돌리면 같은 카드를 다시 그리드에 넣는다.
        if (old.node.inert) {
          old.node.inert = false;
          old.node.removeAttribute('style');
        }
        refresh?.(old.node, item, i);
        return old;
      }
      template.innerHTML = makeCard(item, i);
      const node = template.content.firstElementChild;
      node.dataset.cardId = id;
      return { node };
    });
    grid.replaceChildren(...cards.map(card => card.node));
    if (!animate) return;

    const origin = grid.getBoundingClientRect();
    const visible = rect => rect.bottom > 0 && rect.top < innerHeight;
    const reduce = reducedMotion.matches;
    const fade = { duration: 125, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
    const move = { duration: 280, easing: 'ease-in-out' };
    const positions = cards.map(({ node }) => node.getBoundingClientRect());
    // 빠지는 카드는 배치에서 즉시 제외하고 이전 위치에서 잠시만 보여 준다.
    for (const { node, rect, opacity } of previous.values()) {
      if (node.inert || !visible(rect) || opacity === '0') continue;
      node.inert = true;
      Object.assign(node.style, {
        position: 'absolute', left: rect.left - origin.left + 'px', top: rect.top - origin.top + 'px',
        width: rect.width + 'px', height: rect.height + 'px', pointerEvents: 'none'
      });
      grid.append(node);
      const exit = node.animate([
        { opacity, transform: 'none' },
        { opacity: 0, transform: reduce ? 'none' : 'translateY(-16%) scale(.96)' }
      ], { ...fade, duration: reduce ? fade.duration : 160, fill: 'forwards' });
      const remove = () => { if (node.inert) node.remove(); };
      exit.finished.then(remove, remove);
    }
    cards.forEach(({ node, rect, opacity }, i) => {
      const dest = positions[i];
      if (!visible(dest) && !(rect && visible(rect))) return;
      if (reduce) {
        if (opacity !== '1') node.animate([{ opacity: opacity ?? 0 }, { opacity: 1 }], fade);
        return;
      }
      // 화면 안에서는 실제 위치를 잇고, 화면 밖이나 다른 페이지의 카드는
      // 여러 줄을 가로지르지 않도록 도착할 열에서 짧게 밀어 넣는다.
      const entering = !rect || !visible(rect);
      const dx = entering ? 0 : rect.left - dest.left;
      const dy = entering ? dest.height * (rect?.bottom <= 0 ? -0.45 : 0.45) : rect.top - dest.top;
      if (!dx && !dy && opacity === '1') return;
      node.animate([
        { transform: `translate(${dx}px, ${dy}px)`, opacity: entering ? 0.65 : opacity },
        { transform: 'none', opacity: 1 }
      ], move);
    });
  }

  function render(rearrange = false) {
    const start = (page - 1) * pageSize;
    $('#heading').innerHTML = `${modes[mode].title} 목록<span>${results.length}개</span>`;
    updateCards($('#cards'), results.slice(start, start + pageSize), (item, i) => card(item, start + i),
      rearrange, (node, item, i) => {
        node.dataset.index = start + i;
        node.querySelectorAll('.mini-skill').forEach((skill, n) => {
          skill.classList.toggle('hit', highlighted(item.skills[n]));
        });
      });
    $('#empty').hidden = results.length > 0;
    const total = Math.ceil(results.length / pageSize);
    const pages = $('#pages');
    pages.replaceChildren();
    if (total < 2) return;
    const first = Math.max(1, Math.min(page - 2, total - 4));
    function add(number, label, ariaLabel) {
      const button = document.createElement('button');
      button.innerHTML = label;
      button.setAttribute('aria-label', ariaLabel);
      if (number === page) button.setAttribute('aria-current', 'page');
      button.disabled = number < 1 || number > total;
      button.onclick = () => {
        page = number;
        render();
        $('#heading').focus({preventScroll: true});
        $('#heading').scrollIntoView();
      };
      pages.append(button);
    }
    add(page - 1, chevron.previous, '이전 페이지');
    for (let i = first; i <= Math.min(first + 4, total); i++) add(i, i, i + '페이지');
    add(page + 1, chevron.next, '다음 페이지');
  }

  function giftLinks(title, ids, ingredients) {
    if (!ids?.length) return '';
    const buttons = ids.map(id => {
      const item = giftsById.get(id);
      if (!item) return '<span class="unknown-gift">미등록 기프트</span>';
      const { row, grade, name } = item;
      return `<button class="related-gift" data-gift="${id}">
        <img class="gift-thumb" src="${escape(row.아이콘)}" alt="">
        <span class="gift-link-name">${escape(name)}</span>
        <span class="gift-link-type">${escape(grade)} ${icon(row.키워드)}${escape(row.키워드 || '범용')}</span>
      </button>`;
    });
    const plus = '<span class="plus" aria-hidden="true">+</span>';
    return `<section class="gift-links"><h3>${title}</h3>
      <div class="recipe">${buttons.join(ingredients ? plus : '')}</div></section>`;
  }

  function giftEffect(effects, level) {
    if (effects.length === 1) return `<h3>효과</h3><div class="effect-text"><p>${effectText(effects[0])}</p></div>`;
    const labels = ['기본', '+', '++'];
    return `<section class="gift-effect">
      <h3>효과</h3>
      <div class="choices" role="group" aria-label="강화 단계">
        ${effects.map((_, i) => `<button data-level="${i}" aria-pressed="${i === level}"
          aria-label="${i ? i + '단계 강화' : '기본'}">${labels[i]}</button>`).join('')}
      </div>
      <div class="effect-text">${effects.map((text, i) =>
        `<p aria-hidden="${i !== level}">${effectText(text)}</p>`
      ).join('')}</div>
    </section>`;
  }

  function giftDetail({row, name, grade, keywords, effects, emblems}, level) {
    return `<div class="description gift-detail">
      <div class="gift-overview">
        <img src="${escape(row.아이콘)}" alt="">
        <div>
          <div class="meta"><span>${escape(grade)}</span>${tags(keywords.length ? keywords : ['범용'])}</div>
          <h2 id="name">${escape(name)}</h2>
          <p>${effects.length > 1 ? '강화 가능' : '강화 불가'}</p>
          ${emblems.length ? effects.map((text, i) => {
            const activeSins = emblems.filter(sin => text.includes(sin));
            const badges = activeSins.map(sin => `<span>${icon(sin)}${sin}</span>`).join('');
            return `<p class="gift-conditions" data-condition-level="${i}" ${i === level ? '' : 'hidden'}>
              조건 속성 ${badges || '<span>없음</span>'}</p>`;
          }).join('') : ''}
          ${row.전용팩?.length ? `<p>전용 팩　${escape(row.전용팩.join(' · '))}</p>` : ''}
        </div>
      </div>
      ${giftLinks('조합 재료', giftRecipes[row.ID], true)}
      ${giftLinks('이 기프트로 만들 수 있는 조합', giftResults.get(Number(row.ID)), false)}
      ${giftEffect(effects, level)}
    </div>`;
  }

  const effectLines = lines => lines.map(line => `<p>${effectText(line)}</p>`).join('');

  function egoEffects(effect) {
    const common = [];
    const coins = new Map();
    for (const line of effect.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const match = line.match(/^코인\s*(\d+)\s*:\s*(.*)$/);
      if (!match) {
        common.push(line);
        continue;
      }
      const [, number, text] = match;
      if (!coins.has(number)) coins.set(number, []);
      coins.get(number).push(text);
    }
    const sections = [...coins].map(([number, lines]) =>
      `<section class="ego-coin">
        <h4><img src="./images/archive-ego/coin${number}.webp" alt="">${number}코인</h4>
        <div>${effectLines(lines)}</div>
      </section>`
    ).join('');
    return `<div class="ego-effects">
      ${common.length ? `<h3>공통 효과</h3>${effectLines(common)}` : ''}
      ${coins.size ? `<h3>코인별 효과</h3>${sections}` : ''}
    </div>`;
  }

  function details({row, affiliations, skills: skillData, keywords, packKeywords}) {
    if (mode === 'identity' || mode === 'schema') {
      const cost = window.SCHEMACRAFT_DATA?.identities[row.ID]?.[0];
      const showPackKeywords = packKeywords &&
        (packKeywords.length !== keywords.length || packKeywords.some(k => !keywords.includes(k)));
      const skills = skillData.map(skill => {
        const { number, sin, attack, name, coins } = skill;
        return `<div class="skill ${mode === 'identity' && highlighted(skill) ? 'hit' : ''}">
          ${emblem(skill)}
          <div><small>${number}스킬</small><b>${escape(name)}</b>
          <span class="skill-info">${icon(sin)}${escape(sin)} ${icon(attack)}${escape(attack)}</span>
          <span class="tags">${tags(skill.terms)}</span></div>
          ${coins ? `<dl class="power">
            <div><dt>기본 위력</dt><dd>${coins[0]}</dd></div>
            <div><dt>코인 수</dt><dd>${coinRow(coins[2])}</dd></div>
            <div><dt>코인 위력</dt><dd class="${coins[1] < 0 ? 'minus' : ''}">${signed(coins[1])}</dd></div>
          </dl>` : ''}
        </div>`;
      });
      return `<p>소속　${escape(affiliations.join(' · ') || '없음')}</p>
        <p>출시일　${escape(row.출시일)}</p>
        ${cost != null ? `<div class="schema-actions">
          <b>${mode === 'identity' ? '도상구축 · ' : ''}${cost}코스트</b>
          ${showPackKeywords ? `<span>팩 키워드　${tags(packKeywords)}</span>` : ''}
          <button data-probability="${escape(row.ID)}">인격별 확률 보기 →</button>
        </div>` : ''}
        <h3>스킬</h3><div class="skills">${skills.join('')}</div>`;
    }
    const resources = row.자원.split(', ').map(resource =>
      `<span>${icon(resource.split(' ')[0])}${escape(resource)}</span>`).join('');
    return `<div class="ego-cost">소모 자원 ${resources}</div>`;
  }

  function show(index) {
    if (index < 0 || index >= results.length) return;
    selected = index;
    giftTrail.length = 0;
    showItem(results[index]);
  }

  function showItem(item, level = 0) {
    const {row, grade, keywords, name} = item;
    const nested = giftTrail.length > 0;
    $('#giftBack').hidden = !nested;
    $('#previous').hidden = $('#next').hidden = $('#position').hidden = nested;
    $('#section').textContent = mode === 'schema' ? '도상구축 · 인격 상세' : modes[mode].title + ' 상세';
    $('#position').textContent = `${selected + 1} / ${results.length}`;
    $('#previous').disabled = selected === 0;
    $('#next').disabled = selected === results.length - 1;
    $('article').innerHTML = mode === 'gift' ? giftDetail(item, level) : `
      <div class="preview ${mode === 'schema' ? 'identity' : mode}">
        <img src="${escape(art(row, awakened))}" alt="${escape(name)}">
        ${row['이미지(각성)'] ? '<button id="flip"></button>' : ''}
      </div>
      <div class="description">
        <div class="meta">
          ${row.수감자 ? `<span>${icon(row.수감자)}${escape(row.수감자)}</span>` : ''}
          <span>${gradeBadge(grade)}</span>
          ${row.속성 ? `<span>${icon(row.속성)}${escape(row.속성)}</span>` : ''}
          ${mode === 'ego' ? tags(row.키워드 ? row.키워드.split(', ') : ['키워드 없음']) : tags(keywords)}
        </div>
        <h2 id="name">${escape(name)}</h2>
        ${details(item)}
      </div>
      ${mode === 'ego' ? egoEffects(row.효과) : ''}`;
    const flip = $('#flip');
    if (flip) {
      let variant = awakened;
      const label = () => variant ? '일반 보기' : '각성 보기';
      flip.textContent = label();
      flip.onclick = () => {
        variant = !variant;
        $('.preview img').src = art(row, variant);
        flip.textContent = label();
      };
    }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    if (nested) $('#giftBack').focus();
  }

  function backToGift() {
    const { item, scroll, target, level } = giftTrail.pop();
    showItem(item, level);
    dialog.scrollTop = scroll;
    dialog.querySelector(`[data-gift="${target}"]`)?.focus({ preventScroll: true });
  }

  $('article').onclick = event => {
    const probability = event.target.closest('[data-probability]');
    if (probability) {
      dialog.close();
      if (mode !== 'schema') switchMode('schema');
      schema.showTarget(probability.dataset.probability);
      return;
    }
    const stage = event.target.closest('[data-level]');
    if (stage) {
      for (const button of stage.parentElement.children) button.setAttribute('aria-pressed', button === stage);
      for (const condition of dialog.querySelectorAll('[data-condition-level]')) {
        condition.hidden = condition.dataset.conditionLevel !== stage.dataset.level;
      }
      const paragraphs = $('.effect-text').children;
      for (let i = 0; i < paragraphs.length; i++) paragraphs[i].setAttribute('aria-hidden', i !== Number(stage.dataset.level));
      return;
    }
    const button = event.target.closest('[data-gift]');
    if (!button) return;
    const target = Number(button.dataset.gift);
    const next = giftsById.get(target);
    if (giftTrail.at(-1)?.item === next) return backToGift();
    const item = giftsById.get(giftTrail.at(-1)?.target) || results[selected];
    const level = Number($('[data-level][aria-pressed=true]')?.dataset.level || 0);
    giftTrail.push({ item, scroll: dialog.scrollTop, target, level });
    showItem(next);
  };
  $('#giftBack').onclick = backToGift;
  dialog.oncancel = event => {
    if (!giftTrail.length) return;
    event.preventDefault();
    backToGift();
  };
  $('#fusionOnly').onclick = () => {
    fusionOnly = !fusionOnly;
    filter();
  };

  for (const button of $('#modes').children) {
    const key = button.dataset.mode;
    if (key !== 'schema') button.querySelector('span').textContent = data[modes[key].file].length;
    button.onclick = () => { if (key !== mode) switchMode(key); };
  }
  $('#affiliation').onclick = () => toggleAffiliations($('#affiliations').hidden);
  $('#affiliationQuery').oninput = searchAffiliations;
  $('#skillToggle').onclick = () => toggleSkills($('#skillFilters').hidden);
  $('#filterToggle').onclick = () => {
    const open = $('#criteria').classList.toggle('open');
    $('#filterToggle').setAttribute('aria-expanded', open);
  };
  $('#filters').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { value } = button;
    const group = button.parentElement?.id; // 조건 삭제 버튼은 이미 화면에서 빠져 있다.
    if (group === 'slots') return selectSlot(Number(value));
    if (group === 'logic') logic = value;
    else if (group === 'skillLogic') slots[current].logic = value;
    else {
      const key = button.closest('[data-filter]')?.dataset.filter;
      const set = skillGroups.includes(key) ? slots[current][key] : filters[key];
      if (!set) return;
      if (!value) set.clear();
      else if (set.has(value)) set.delete(value);
      else set.add(value);
    }
    filter();
  });
  $('#query').oninput = () => filter(false);
  $('#sort').onchange = () => filter();
  $('#reset').onclick = () => reset();
  $('#clear').onclick = () => { reset(); $('#query').focus(); };
  $('#awaken').onclick = () => {
    awakened = !awakened;
    $('#awaken').setAttribute('aria-pressed', awakened);
    $('#awaken').lastChild.textContent = awakened ? '각성' : '일반';
    render();
  };
  $('#cards').onclick = event => {
    const button = event.target.closest('.card');
    if (button) show(Number(button.dataset.index));
  };
  $('#previous').onclick = () => show(selected - 1);
  $('#next').onclick = () => show(selected + 1);
  $('#close').onclick = () => dialog.close();
  dialog.onkeydown = event => {
    if (giftTrail.length) return;
    if (event.key === 'ArrowLeft') show(selected - 1);
    if (event.key === 'ArrowRight') show(selected + 1);
  };
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  };
  $('#version').textContent = data['changelog.json']?.at(-1)?.버전 || '';
  switchMode('identity');
  $('#error').hidden = true;
  $('#archive').hidden = false;
})();

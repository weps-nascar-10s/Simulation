const ELEMENT_LABEL = {
  physical: '물리',
  fire: '화염',
  ice: '냉기',
  electric: '전기',
  ether: '에테르',
  wind: '바람',
  lumina: '루미나',
  unknown: '미상',
};

const DEF_SOURCE_LABEL = {
  user: '사용자 입력',
  enemy_record: 'Nanoka 적 Lv.70',
  default: '기본 952.8',
};

const $ = (id) => document.getElementById(id);

const state = {
  options: null,
  enemies: [],
  selectedEnemy: null,
  assaultSeasons: [],
  assaultPresets: [],
};

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const fmt = (value, digits = 0) =>
  Number(value).toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

const pct = (value, digits = 1) => `${(Number(value) * 100).toFixed(digits)}%`;

const elementChip = (element) =>
  `<span class="chip el-${esc(element)}">${esc(ELEMENT_LABEL[element] ?? element)}</span>`;

function showError(message) {
  const el = $('error');
  if (!message) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = message;
  el.classList.remove('hidden');
}

function enemyLabel(enemy) {
  const stars = '★'.repeat(Math.max(1, Math.min(4, enemy.rarity)));
  return `${stars} ${enemy.name} [${enemy.gameId}] · ${enemy.category || '기타'}`;
}

function fillEnemies(filterText = '') {
  const select = $('enemy');
  const needle = filterText.trim().toLowerCase();
  const matches = state.enemies.filter((e) => {
    if (!needle) return true;
    return (
      e.name.toLowerCase().includes(needle) ||
      (e.ko ?? '').toLowerCase().includes(needle) ||
      e.gameId.includes(needle) ||
      e.category.toLowerCase().includes(needle)
    );
  });
  select.innerHTML = '';
  for (const enemy of matches) {
    const option = document.createElement('option');
    option.value = enemy.gameId;
    option.textContent = enemyLabel(enemy);
    select.appendChild(option);
  }
  if (state.selectedEnemy && matches.some((e) => e.gameId === state.selectedEnemy)) {
    select.value = state.selectedEnemy;
  } else if (matches.length > 0) {
    select.value = matches[0].gameId;
    state.selectedEnemy = matches[0].gameId;
  }
  const selected = select.querySelector('option:checked');
  if (selected) selected.scrollIntoView({ block: 'nearest' });
}

function fillAssaultSeasons() {
  const select = $('assaultSeason');
  select.innerHTML = '';
  const seasons = state.assaultSeasons.slice().sort((a, b) => b.season - a.season);
  for (const season of seasons) {
    const option = document.createElement('option');
    option.value = String(season.season);
    option.textContent = `시즌 ${season.season}`;
    select.appendChild(option);
  }
  if (seasons.length > 0) select.value = String(seasons[0].season);
  fillAssaultBosses();
}

function fillAssaultBosses() {
  const select = $('assaultBoss');
  const season = state.assaultSeasons.find((entry) => String(entry.season) === $('assaultSeason').value);
  select.innerHTML = '';
  if (!season) return;
  season.bosses.forEach((boss, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = `${boss.name} · HP ${fmt(boss.hp)}`;
    select.appendChild(option);
  });
  select.value = '0';
  syncAssaultBossDef();
}

function currentAssaultBoss() {
  const season = state.assaultSeasons.find((entry) => String(entry.season) === $('assaultSeason').value);
  return season?.bosses?.[Number($('assaultBoss').value)] ?? null;
}

function syncAssaultBossDef() {
  const boss = currentAssaultBoss();
  $('assaultDef').value = String(boss?.def ?? 952.8);
}

function fillAssaultPresets() {
  const select = $('assaultPreset');
  select.innerHTML = '';
  for (const preset of state.assaultPresets) {
    const option = document.createElement('option');
    option.value = preset.file;
    option.textContent = preset.name;
    select.appendChild(option);
  }
  if (state.assaultPresets.length === 0) select.innerHTML = '<option value="">프리셋 없음</option>';
  fillAssaultCharacters();
}

function currentAssaultPreset() {
  return state.assaultPresets.find((preset) => preset.file === $('assaultPreset').value) ?? null;
}

function currentAssaultCharacter() {
  const preset = currentAssaultPreset();
  const index = Number($('assaultCharacter').value);
  return preset?.characters?.find((entry) => entry.index === index) ?? null;
}

function fillAssaultSkillMoves() {
  const select = $('assaultSkillMove');
  const character = currentAssaultCharacter();
  select.innerHTML = '<option value="">직접 입력</option>';
  for (const move of character?.skillMoves ?? []) {
    const option = document.createElement('option');
    option.value = move.id;
    option.textContent = `${move.name} (${move.slot})`;
    select.appendChild(option);
  }
  select.value = '';
  $('assaultSkillLevel').max = String(character?.skillMoves?.[0]?.maxLevel ?? 16);
  $('assaultSkill').disabled = false;
}

function syncAssaultSkillCoefficient() {
  const character = currentAssaultCharacter();
  const move = character?.skillMoves?.find((entry) => entry.id === $('assaultSkillMove').value);
  if (!move) {
    $('assaultSkill').disabled = false;
    return;
  }
  const level = Math.min(Math.max(Number($('assaultSkillLevel').value) || 1, 1), move.maxLevel);
  const uses = Math.max(Number($('assaultSkillUses').value) || 1, 0.1);
  $('assaultSkillLevel').value = String(level);
  $('assaultSkillUses').value = String(uses);
  $('assaultSkill').value = ((move.basePercent + move.growthPercent * (level - 1)) * uses).toFixed(1);
  $('assaultSkill').disabled = true;
}

function fillAssaultCharacters() {
  const select = $('assaultCharacter');
  const preset = currentAssaultPreset();
  select.innerHTML = '';
  if (!preset || !preset.characters || preset.characters.length === 0) {
    select.innerHTML = '<option value="0">캐릭터 정보 없음</option>';
    return;
  }
  for (const character of preset.characters) {
    const option = document.createElement('option');
    option.value = String(character.index);
    option.textContent = `${character.name} · ${ELEMENT_LABEL[character.element] ?? character.element} · ATK ${fmt(character.atk, 1)}`;
    select.appendChild(option);
  }
  select.value = '0';
  syncManualFromPreset();
  fillAssaultSkillMoves();
}

function syncAssaultMode() {
  const manual = $('assaultMode').value === 'manual';
  $('assaultManual').classList.toggle('hidden', !manual);
  $('assaultPreset').disabled = manual;
  $('assaultCharacter').disabled = manual;
  $('assaultSkillMove').disabled = manual;
  $('assaultSkillLevel').disabled = manual;
  $('assaultSkillUses').disabled = manual;
  if (manual) {
    $('assaultSkillMove').value = '';
    $('assaultSkill').disabled = false;
    syncManualFromPreset();
  } else {
    fillAssaultSkillMoves();
  }
}

function syncManualFromPreset() {
  const preset = currentAssaultPreset();
  const index = Number($('assaultCharacter').value);
  const character = preset?.characters?.find((entry) => entry.index === index);
  if (!character) return;
  $('manualAtk').value = String(character.atk);
  $('manualCritRate').value = String((character.critRate * 100).toFixed(1));
  $('manualCritDmg').value = String((character.critDmg * 100).toFixed(1));
  $('manualPenRatio').value = String((character.penRatio * 100).toFixed(1));
  $('manualPenFlat').value = String(character.penFlat);
  $('manualMastery').value = String(character.anomalyMastery);
  $('manualElement').value = character.element;
  fillAssaultSkillMoves();
}

async function runAssault() {
  const mode = $('assaultMode').value;
  const payload = {
    season: Number($('assaultSeason').value),
    bossIndex: Number($('assaultBoss').value),
    skillCoefficient: Number($('assaultSkill').value),
    rotationTime: Number($('assaultRotation').value),
    timeLimit: Number($('assaultTime').value),
    stunUptime: Number($('assaultStun').value) / 100,
    anomalyCoefficient: Number($('assaultAnomaly').value),
    resistance: Number($('assaultRes').value),
    mechanicScore: Number($('assaultMechanic').value),
  };
  const boss = currentAssaultBoss();
  const defValue = Number($('assaultDef').value);
  if (!boss || Math.abs(defValue - (boss.def ?? 952.8)) > 1e-9) payload.enemyDef = defValue;

  const selectedMove = currentAssaultCharacter()?.skillMoves?.find((move) => move.id === $('assaultSkillMove').value);
  if (mode !== 'manual' && selectedMove) {
    payload.skillMove = {
      id: selectedMove.id,
      name: selectedMove.name,
      level: Number($('assaultSkillLevel').value),
      uses: Number($('assaultSkillUses').value),
    };
  }
  if (mode === 'manual') {
    payload.manualStats = {
      atk: Number($('manualAtk').value),
      critRate: Number($('manualCritRate').value) / 100,
      critDmg: Number($('manualCritDmg').value) / 100,
      dmgBonus: Number($('manualDmgBonus').value) / 100,
      penRatio: Number($('manualPenRatio').value) / 100,
      penFlat: Number($('manualPenFlat').value),
      anomalyMastery: Number($('manualMastery').value),
      resPen: Number($('manualResPen').value) / 100,
      defReduction: Number($('manualDefReduction').value) / 100,
      stunDmgBonus: Number($('manualStunBonus').value) / 100,
      element: $('manualElement').value,
      level: 60,
    };
  } else {
    payload.presetFile = $('assaultPreset').value;
    payload.characterIndex = Number($('assaultCharacter').value);
  }

  const error = $('assaultError');
  error.classList.add('hidden');
  $('assaultRun').disabled = true;
  try {
    const response = await fetch('/api/assault', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? `강습전 계산 실패 (HTTP ${response.status})`);
    renderAssault(data);
  } catch (err) {
    error.textContent = err instanceof Error ? err.message : String(err);
    error.classList.remove('hidden');
  } finally {
    $('assaultRun').disabled = false;
  }
}

function renderAssault(output) {
  const score = output.score;
  const damage = output.damage;
  const cards = [
    { label: '예상 점수', value: fmt(score.totalScore), cls: `rank-${score.rank}`, sub: `순위 ${score.rank === 'none' ? '없음' : score.rank}` },
    { label: '피해 점수', value: fmt(score.damageScore), sub: `상한 ${fmt(score.maxDamageScore)}` },
    { label: 'DPS', value: fmt(damage.dps), sub: `회전 ${damage.rotations.toFixed(2)}회` },
    { label: '총 피해', value: fmt(damage.total), sub: `1회전 ${fmt(damage.perRotation)}` },
    { label: 'HP 바', value: `${score.barsCleared}/29`, sub: `부분 ${(score.partialBar * 100).toFixed(1)}%` },
    {
      label: 'DPS 처치',
      value: damage.clearTimeSec === null ? '-' : damage.clearTimeSec > output.input.timeLimit ? `>${fmt(output.input.timeLimit)}s` : `${fmt(damage.clearTimeSec, 1)}s`,
      sub: `제한 ${fmt(output.input.timeLimit)}s · HP ${fmt(output.boss.hp)}`,
    },
  ];
  $('assaultSummary').innerHTML = cards
    .map(
      (card) => `<div class="stat-card">
        <div class="label">${esc(card.label)}</div>
        <div class="value ${esc(card.cls ?? '')}">${esc(card.value)}</div>
        <div class="sub">${esc(card.sub)}</div>
      </div>`,
    )
    .join('');

  $('assaultDamage').innerHTML = `
    <dl class="kv">
      <dt>보스</dt><dd>${esc(output.boss.name)} · HP ${fmt(output.boss.hp)} · DEF ${fmt(output.boss.def, 1)} <span class="muted">(${esc(DEF_SOURCE_LABEL[output.boss.defSource] ?? output.boss.defSource)})</span></dd>
      <dt>딜러</dt><dd>${esc(output.character.name)} · ${elementChip(output.character.element)} Lv.${output.character.level}</dd>
      ${output.input.skillMove ? `<dt>스킬</dt><dd>${esc(output.input.skillMove.name)} Lv.${output.input.skillMove.level} × ${output.input.skillMove.uses}</dd>` : ''}
      <dt>ATK</dt><dd>${fmt(output.character.atk, 1)}</dd>
      <dt>CRIT</dt><dd>${pct(output.character.critRate)} / ${pct(output.character.critDmg)}</dd>
      <dt>PEN</dt><dd>${pct(output.character.penRatio)} + ${fmt(output.character.penFlat, 1)}</dd>
      <dt>1회전 피해</dt><dd>${fmt(damage.perRotation)}</dd>
      <dt>총 피해</dt><dd>${fmt(damage.total)}</dd>
      <dt>DPS</dt><dd>${fmt(damage.dps)}</dd>
      <dt>방어 계수</dt><dd>${damage.breakdown.defMultiplier.toFixed(4)}</dd>
      <dt>피해 증가</dt><dd>${damage.breakdown.dmgBonus.toFixed(4)}</dd>
      <dt>치명타 계수</dt><dd>${damage.breakdown.critMultiplier.toFixed(4)}</dd>
      <dt>저항 계수</dt><dd>${damage.breakdown.resMultiplier.toFixed(4)}</dd>
      <dt>그로기 계수</dt><dd>${damage.breakdown.stunMultiplier.toFixed(4)}</dd>
      <dt>이상 피해</dt><dd>${fmt(damage.breakdown.anomalyDamage)}</dd>
    </dl>`;

  $('assaultScore').innerHTML = `
    <dl class="kv">
      <dt>피해 점수</dt><dd>${fmt(score.damageScore)}</dd>
      <dt>기믹 점수</dt><dd>${fmt(score.mechanicScore)}</dd>
      <dt>합계</dt><dd>${fmt(score.totalScore)}</dd>
      <dt>순위</dt><dd>${esc(score.rank === 'none' ? '없음' : score.rank)}</dd>
      <dt>B / A / S</dt><dd>${fmt(score.thresholds.b)} / ${fmt(score.thresholds.a)} / ${fmt(score.thresholds.s)}</dd>
      <dt>HP 진행</dt><dd>${(score.damageFraction * 100).toFixed(2)}%</dd>
      <dt>완료 바</dt><dd>${score.barsCleared}/29</dd>
    </dl>`;

  $('assaultAssumptions').innerHTML = output.assumptions.map((line) => `<li>${esc(line)}</li>`).join('');
  $('assaultResult').classList.remove('hidden');
  $('assaultResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function init() {
  try {
    const response = await fetch('/api/options');
    if (!response.ok) throw new Error(`옵션을 불러오지 못했습니다 (HTTP ${response.status})`);
    const data = await response.json();
    state.options = data;
    state.enemies = data.enemies.slice().sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
    state.assaultSeasons = data.assault?.seasons ?? [];
    state.assaultPresets = data.presets ?? [];

    $('meta').textContent = `데이터셋 ${data.meta.datasetVersion} · 캐릭터 ${data.meta.characters} · 엔진 ${data.meta.engines} · 적 ${data.meta.enemies}`;

    const presetSelect = $('preset');
    presetSelect.innerHTML = '';
    for (const preset of data.presets) {
      const option = document.createElement('option');
      option.value = preset.file;
      option.textContent = preset.name;
      presetSelect.appendChild(option);
    }
    if (data.presets.length === 0) {
      presetSelect.innerHTML = '<option value="">프리셋 없음</option>';
    }

    const policySelect = $('policy');
    policySelect.innerHTML = '';
    for (const policy of data.policies) {
      const option = document.createElement('option');
      option.value = policy.id;
      option.textContent = policy.name;
      policySelect.appendChild(option);
    }

    $('level').min = String(data.levelRange.min);
    $('level').max = String(data.levelRange.max);
    $('level').value = String(Math.min(60, data.levelRange.max));

    const defaultEnemy = state.enemies.find((e) => e.gameId === '10000') ?? state.enemies.find((e) => e.gameId === '30003');
    state.selectedEnemy = defaultEnemy?.gameId ?? null;
    fillEnemies();

    $('enemyFilter').addEventListener('input', (event) => fillEnemies(event.target.value));
    $('enemy').addEventListener('change', (event) => {
      state.selectedEnemy = event.target.value;
    });
    $('run').addEventListener('click', runSimulation);
    $('run').disabled = false;

    fillAssaultSeasons();
    fillAssaultPresets();
    $('assaultSeason').addEventListener('change', fillAssaultBosses);
    $('assaultBoss').addEventListener('change', syncAssaultBossDef);
    $('assaultPreset').addEventListener('change', () => {
      fillAssaultCharacters();
      syncManualFromPreset();
    });
    $('assaultCharacter').addEventListener('change', () => {
      syncManualFromPreset();
      fillAssaultSkillMoves();
    });
    $('assaultSkillMove').addEventListener('change', syncAssaultSkillCoefficient);
    $('assaultSkillLevel').addEventListener('input', syncAssaultSkillCoefficient);
    $('assaultSkillUses').addEventListener('input', syncAssaultSkillCoefficient);
    $('assaultMode').addEventListener('change', syncAssaultMode);
    $('assaultRun').addEventListener('click', runAssault);
    $('assaultRun').disabled = false;
    syncAssaultMode();
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    $('meta').textContent = '로드 실패';
  }
}

async function runSimulation() {
  const enemy = $('enemy').value;
  if (!enemy) {
    showError('적을 선택하세요.');
    return;
  }
  state.selectedEnemy = enemy;
  showError('');
  $('run').disabled = true;
  $('status').textContent = '계산 중…';

  const payload = {
    presetFile: $('preset').value,
    enemy,
    level: Number($('level').value),
    timeLimit: Number($('time').value),
    policy: $('policy').value,
    maxActions: Number($('maxActions').value),
  };

  try {
    const response = await fetch('/api/simulate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? `시뮬레이션 실패 (HTTP ${response.status})`);
    render(data);
    $('status').textContent = '완료';
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    $('status').textContent = '';
  } finally {
    $('run').disabled = false;
  }
}

function renderSummary(output) {
  const battle = output.battle;
  const statusLabel = { won: '승리', timeout: '시간 초과', lost: '패배', running: '진행 중' }[battle.status] ?? battle.status;
  const cards = [
    { label: '결과', value: statusLabel, cls: battle.status, sub: `정책 ${output.policy}` },
    { label: '사용 시간', value: `${battle.time.toFixed(1)}s`, sub: `제한 ${battle.timeLimit}s` },
    { label: '총 피해', value: fmt(Math.round(battle.totalDamage)), sub: `${battle.actions}회 행동` },
    { label: '남은 적 HP', value: fmt(Math.round(battle.enemyHpRemaining)), sub: `최대 ${fmt(Math.round(output.enemy.hp))}` },
  ];
  $('summary').innerHTML = cards
    .map(
      (c) => `<div class="stat-card">
        <div class="label">${esc(c.label)}</div>
        <div class="value ${esc(c.cls ?? '')}">${esc(c.value)}</div>
        <div class="sub">${esc(c.sub)}</div>
      </div>`,
    )
    .join('');
}

function renderEnemy(output) {
  const enemy = output.enemy;
  const resistances = Object.entries(enemy.resistance);
  const resistanceText =
    resistances.length > 0
      ? resistances
          .map(([element, value]) => `${ELEMENT_LABEL[element] ?? element} ${value < 0 ? '약점' : '저항'} ${pct(Math.abs(value), 0)}`)
          .join(', ')
      : '중립 (원본 저항 0)';
  $('enemyDetail').innerHTML = `
    <dl class="kv">
      <dt>이름</dt><dd>${esc(enemy.name)} <span class="muted">[${esc(enemy.gameId)}]</span></dd>
      <dt>희귀도</dt><dd>${'★'.repeat(Math.max(1, enemy.rarity))}</dd>
      <dt>분류</dt><dd>${esc(enemy.category || '-')}</dd>
      <dt>레벨</dt><dd>Lv.${esc(enemy.level)}</dd>
      <dt>HP</dt><dd>${fmt(Math.round(enemy.hp))}</dd>
      <dt>DEF</dt><dd>${fmt(Math.round(enemy.def))}</dd>
      <dt>그로기 최대</dt><dd>${fmt(Math.round(enemy.maxDaze ?? 0))}</dd>
      <dt>약점</dt><dd>${enemy.weakness.length > 0 ? `<span class="chips">${enemy.weakness.map(elementChip).join('')}</span>` : '없음'}</dd>
      <dt>저항</dt><dd>${esc(resistanceText)}</dd>
    </dl>`;
}

function renderScores(output) {
  const card = (label, score) => `
    <div class="score-card">
      <div class="head">
        <strong>${esc(label)}</strong>
        <span class="badge warn">verified: ${score.verified ? 'true' : 'false'}</span>
      </div>
      <div class="points">${fmt(score.score)} <span class="muted">/ ${fmt(score.maxScore)}</span></div>
      <div class="muted">${esc(score.ruleId)}</div>
    </div>`;
  $('scores').innerHTML = card('피해 점수', output.scores.damage) + card('시간 점수', output.scores.time);
}

function renderCharacter(character) {
  const s = character.townStats;
  const engineText = character.engine ? `${character.engine.name} (R${character.engine.refinement})` : '없음';
  const passiveText = character.enginePassive
    ? character.enginePassive.appliedEffects > 0
      ? `${character.enginePassive.name} R${character.enginePassive.refinement} · 자동 효과 ${character.enginePassive.appliedEffects}개`
      : `${character.enginePassive.name} R${character.enginePassive.refinement} · 조건부/미지원 (미적용)`
    : null;
  const notes = [
    ...character.warnings.map((w) => esc(w)),
    ...character.fourPieceEffects.map((t) => `4pc 텍스트(미적용): ${esc(t)}`),
  ];
  return `
    <div class="char-card">
      <div class="char-head">
        <span class="char-name">${esc(character.characterName)}</span>
        <span>${elementChip(character.element)} <span class="muted">Lv.${character.level}</span></span>
      </div>
      <div class="stats">
        <div><span>ATK</span> ${fmt(s.atk, 1)}</div>
        <div><span>HP</span> ${fmt(s.hp, 0)}</div>
        <div><span>DEF</span> ${fmt(s.def, 1)}</div>
        <div><span>Impact</span> ${fmt(s.impact, 1)}</div>
        <div><span>CRIT Rate</span> ${pct(s.critRate)}</div>
        <div><span>CRIT DMG</span> ${pct(s.critDmg)}</div>
        <div><span>Anomaly Prof.</span> ${fmt(s.anomalyProficiency, 0)}</div>
        <div><span>Anomaly Mastery</span> ${fmt(s.anomalyMastery, 0)}</div>
        <div><span>PEN Ratio</span> ${pct(s.penRatio)}</div>
        <div><span>Energy Regen</span> ${fmt(s.energyRegen, 2)}</div>
      </div>
      <ul class="notes">
        <li>W-Engine: ${esc(engineText)}</li>
        ${passiveText ? `<li>${esc(passiveText)}</li>` : ''}
        ${notes.map((n) => `<li>${n}</li>`).join('')}
      </ul>
    </div>`;
}

function renderParty(output) {
  $('party').innerHTML = output.party.characters.map(renderCharacter).join('');
}

function renderLog(output) {
  $('log').innerHTML = output.battle.log
    .map(
      (entry) => `<tr>
        <td>${entry.time.toFixed(1)}s</td>
        <td>${esc(entry.type)}</td>
        <td>${entry.element ? `${elementChip(entry.element)} ` : ''}${esc(entry.message)}</td>
      </tr>`,
    )
    .join('');
}

function render(output) {
  renderSummary(output);
  renderEnemy(output);
  renderScores(output);
  renderParty(output);
  renderLog(output);
  $('result').classList.remove('hidden');
  $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('run').disabled = true;
init();

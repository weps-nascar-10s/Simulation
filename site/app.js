(() => {
  'use strict';

  const DATA = window.SITE_DATA;
  const $ = (id) => document.getElementById(id);
  const DEF_CONSTANT = 794;
  const DEFAULT_DEF = 952.8;
  const ELEMENT_LABEL = {
    physical: '물리',
    fire: '화염',
    ice: '냉기',
    electric: '전기',
    ether: '에테르',
    wind: '바람',
    lumina: '루미나',
  };
  const SLOT_LABEL = {
    basic: '기본',
    dodge: '회피',
    assist: '지원',
    special: '특수',
    chain: '연계',
    ultimate: '궁극기',
  };

  const state = {
    season: null,
    boss: null,
    presetCharacterId: null,
    manualCharacterId: null,
    move: null,
    manualInitialized: false,
  };

  function fmt(value, digits = 0) {
    if (!Number.isFinite(value)) return '—';
    return value.toLocaleString('ko-KR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function pct(value, digits = 1) {
    return `${fmt(value * 100, digits)}%`;
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function setError(message) {
    const el = $('error');
    el.textContent = message || '';
    el.classList.toggle('hidden', !message);
  }

  function readNumber(id, label, options = {}) {
    const raw = $(id).value.trim();
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value)) throw new Error(`${label} 값을 숫자로 입력하세요.`);
    if (options.min !== undefined && value < options.min) throw new Error(`${label}은(는) ${options.min} 이상이어야 합니다.`);
    if (options.max !== undefined && value > options.max) throw new Error(`${label}은(는) ${options.max} 이하여야 합니다.`);
    return value;
  }

  function isManual() {
    return $('mode').value === 'manual';
  }

  function currentSeason() {
    return DATA.seasons.find((s) => s.season === state.season) ?? DATA.seasons[0];
  }

  function currentBoss() {
    const season = currentSeason();
    return season.bosses.find((b) => b.name === state.boss) ?? season.bosses[0];
  }

  function currentPresetCharacter() {
    return DATA.preset.characters.find((c) => c.id === state.presetCharacterId) ?? DATA.preset.characters[0];
  }

  function currentSkillCharacter() {
    if (!isManual()) return currentPresetCharacter();
    return DATA.skillCharacters.find((c) => c.id === state.manualCharacterId) ?? DATA.skillCharacters[0];
  }

  function currentMove() {
    return currentSkillCharacter().skillMoves.find((m) => m.id === state.move) ?? null;
  }

  function fillSeasons() {
    const select = $('season');
    select.innerHTML = DATA.seasons.map((s) => `<option value="${s.season}">시즌 ${s.season}</option>`).join('');
    state.season = DATA.seasons[DATA.seasons.length - 1].season;
    select.value = String(state.season);
    select.addEventListener('change', () => {
      state.season = Number(select.value);
      fillBosses();
    });
  }

  function fillBosses() {
    const season = currentSeason();
    const select = $('boss');
    select.innerHTML = season.bosses.map((b) => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join('');
    state.boss = season.bosses[0].name;
    select.value = state.boss;
    select.addEventListener('change', () => {
      state.boss = select.value;
      syncBossDef();
    });
    syncBossDef();
  }

  function syncBossDef() {
    const boss = currentBoss();
    $('enemyDef').value = String(boss.def ?? DEFAULT_DEF);
  }

  function fillCharacterSelect() {
    const manual = isManual();
    const list = manual ? DATA.skillCharacters : DATA.preset.characters;
    const select = $('character');
    const selectedId = manual ? state.manualCharacterId : state.presetCharacterId;
    select.innerHTML = list
      .map((c) => `<option value="${esc(c.id)}">${esc(c.name)} · ${esc(ELEMENT_LABEL[c.element] ?? c.element)}</option>`)
      .join('');
    if (!selectedId || !list.some((c) => c.id === selectedId)) {
      if (manual) state.manualCharacterId = list[0].id;
      else state.presetCharacterId = list[0].id;
    }
    select.value = manual ? state.manualCharacterId : state.presetCharacterId;
    select.onchange = () => {
      if (manual) {
        state.manualCharacterId = select.value;
        const character = currentSkillCharacter();
        $('manualElement').value = character.element;
      } else {
        state.presetCharacterId = select.value;
      }
      state.move = '';
      fillSkills();
    };
  }

  function fillSkills() {
    const character = currentSkillCharacter();
    const select = $('skillMove');
    select.innerHTML = '<option value="">직접 입력</option>' + character.skillMoves
      .map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(SLOT_LABEL[m.slot] ?? m.slot)})</option>`)
      .join('');
    state.move = character.skillMoves[0]?.id ?? '';
    select.value = state.move;
    select.onchange = () => {
      state.move = select.value;
      syncMove();
    };
    syncMove();
  }

  function movePercent(move, level) {
    if (!move) return 0;
    if (level < 1 || level > move.maxLevel) {
      throw new Error(`스킬 레벨은 1~${move.maxLevel} 사이여야 합니다.`);
    }
    return move.basePercent + move.growthPercent * (level - 1);
  }

  function syncMove() {
    const move = currentMove();
    if (!move) return;
    const level = readNumber('skillLevel', '스킬 레벨', { min: 1, max: move.maxLevel });
    const uses = readNumber('skillUses', '사용 횟수', { min: 0.1 });
    $('skill').value = String(Number((movePercent(move, level) * uses).toFixed(4)));
  }

  function fillManualFromCharacter() {
    const c = currentPresetCharacter();
    $('manualAtk').value = String(c.atk);
    $('manualCritRate').value = String(Number((c.critRate * 100).toFixed(4)));
    $('manualCritDmg').value = String(Number((c.critDmg * 100).toFixed(4)));
    $('manualDmgBonus').value = String(Number((c.dmgBonus * 100).toFixed(4)));
    $('manualPenRatio').value = String(Number((c.penRatio * 100).toFixed(4)));
    $('manualPenFlat').value = String(c.penFlat);
    $('manualMastery').value = String(c.anomalyMastery);
    $('manualResPen').value = String(Number((c.resPen * 100).toFixed(4)));
    $('manualDefReduction').value = String(Number((c.defReduction * 100).toFixed(4)));
    $('manualStunBonus').value = String(Number((c.stunDmgBonus * 100).toFixed(4)));
    $('manualElement').value = c.element;
  }

  function syncMode() {
    const manual = isManual();
    $('manual').classList.toggle('hidden', !manual);
    $('character').disabled = false;
    $('skillMove').disabled = false;
    $('skillLevel').disabled = false;
    $('skillUses').disabled = false;
    $('skill').readOnly = !manual;
    if (manual && !state.manualInitialized) {
      fillManualFromCharacter();
      state.manualInitialized = true;
    }
    fillCharacterSelect();
    if (manual) {
      const character = currentSkillCharacter();
      $('manualElement').value = character.element;
    }
    fillSkills();
  }

  function stats() {
    if (isManual()) {
      return {
        name: '수동 스탯',
        element: $('manualElement').value,
        level: 60,
        atk: readNumber('manualAtk', 'ATK', { min: 0 }),
        critRate: readNumber('manualCritRate', 'CRIT Rate', { min: 0 }) / 100,
        critDmg: readNumber('manualCritDmg', 'CRIT DMG', { min: 0 }) / 100,
        dmgBonus: readNumber('manualDmgBonus', 'DMG Bonus', { min: 0 }) / 100,
        penRatio: readNumber('manualPenRatio', 'PEN Ratio', { min: 0 }) / 100,
        penFlat: readNumber('manualPenFlat', 'PEN Flat', { min: 0 }),
        anomalyMastery: readNumber('manualMastery', 'Anomaly Mastery', { min: 0 }),
        resPen: readNumber('manualResPen', 'RES PEN', { min: 0 }) / 100,
        defReduction: readNumber('manualDefReduction', 'DEF Reduction', { min: 0 }) / 100,
        stunDmgBonus: readNumber('manualStunBonus', 'Stun DMG Bonus', { min: 0 }) / 100,
      };
    }
    return currentPresetCharacter();
  }

  function scoreDamage(totalDamage, bossHp, bars) {
    const fraction = bossHp > 0 ? Math.max(0, totalDamage) / bossHp : 0;
    let score = 0;
    let cleared = 0;
    let partial = 0;
    let previous = 0;
    for (const bar of bars) {
      if (fraction >= bar.cumulativeHpFraction) {
        score += bar.points;
        cleared += 1;
        previous = bar.cumulativeHpFraction;
        continue;
      }
      if (fraction > previous) {
        const span = bar.cumulativeHpFraction - previous;
        partial = span > 0 ? (fraction - previous) / span : 0;
        score += bar.points * partial;
      }
      break;
    }
    return {
      score: Math.min(DATA.score.maxDamageScore, Math.round(score)),
      cleared,
      partial,
      fraction,
      bars: bars.length,
    };
  }

  function rankFor(score) {
    if (score >= DATA.score.thresholds.s) return 'S';
    if (score >= DATA.score.thresholds.a) return 'A';
    if (score >= DATA.score.thresholds.b) return 'B';
    return '없음';
  }

  function calculate() {
    const boss = currentBoss();
    const character = stats();
    const coefficient = readNumber('skill', '스킬 계수', { min: 0.1 });
    const rotation = readNumber('rotation', '회전 시간', { min: 0.1 });
    const time = readNumber('time', '제한 시간', { min: 1 });
    const stunUptime = readNumber('stun', '그로기 비중', { min: 0, max: 100 }) / 100;
    const anomalyCoefficient = readNumber('anomaly', '이상 계수', { min: 0 });
    const enemyDef = readNumber('enemyDef', '적 방어력', { min: 0 });
    const resistance = readNumber('resistance', '원소 저항');
    const mechanic = readNumber('mechanic', '기믹 점수', { min: 0 });

    const defMultiplier = DEF_CONSTANT / (
      DEF_CONSTANT + Math.max(0, enemyDef * (1 - character.defReduction) * (1 - character.penRatio) - character.penFlat)
    );
    const critMultiplier = 1 + Math.min(Math.max(character.critRate, 0), 1) * Math.max(character.critDmg, 0);
    const resMultiplier = Math.max(0, 1 + character.resPen - resistance);
    const stunMultiplier = 1 + (0.5 + character.stunDmgBonus) * stunUptime;
    const baseDamage = character.atk * (coefficient / 100);
    const directDamage = baseDamage * defMultiplier * (1 + character.dmgBonus) * critMultiplier * resMultiplier * stunMultiplier;
    const anomalyDamage = anomalyCoefficient > 0
      ? character.atk * (anomalyCoefficient / 100) * (character.anomalyMastery / 100)
        * (1 + (character.level - 1) / 59) * 1.15
        * defMultiplier * resMultiplier * stunMultiplier
      : 0;
    const perRotation = directDamage + anomalyDamage;
    const rotations = time / rotation;
    const total = perRotation * rotations;
    const scored = scoreDamage(total, boss.hp, DATA.score.bars);
    const damageScore = scored.score;
    const totalScore = damageScore + Math.round(mechanic);
    const rank = rankFor(totalScore);
    const defSource = Math.abs(enemyDef - (boss.def ?? DEFAULT_DEF)) < 0.05
      ? (boss.def == null ? '기본 952.8' : 'Nanoka 적 Lv.70')
      : '사용자 입력';

    return {
      boss,
      character,
      skillCharacterName: currentSkillCharacter().name,
      coefficient,
      rotation,
      time,
      stunUptime,
      anomalyCoefficient,
      enemyDef,
      resistance,
      mechanic,
      defMultiplier,
      critMultiplier,
      resMultiplier,
      stunMultiplier,
      directDamage,
      anomalyDamage,
      perRotation,
      rotations,
      total,
      damageScore,
      totalScore,
      rank,
      scored,
      defSource,
      move: currentMove(),
      mode: $('mode').value,
    };
  }

  function render(result) {
    const { boss, character, scored } = result;
    const rankClass = result.rank === 'S' ? 'rank-s' : result.rank === 'A' ? 'rank-a' : result.rank === 'B' ? 'rank-b' : 'rank-none';
    const barPercent = Math.min(100, scored.fraction * 100);
    const skillLine = result.move
      ? `${esc(result.move.name)} Lv.${esc($('skillLevel').value)} × ${esc($('skillUses').value)} · ${fmt(result.coefficient, 1)}%`
      : `직접 입력 · ${fmt(result.coefficient, 1)}%`;

    $('summary').innerHTML = `
      <div class="summary-main">
        <span class="muted">예상 점수</span>
        <strong>${fmt(result.totalScore)}</strong>
        <span class="rank ${rankClass}">${esc(result.rank)}</span>
      </div>
      <div class="summary-grid">
        <div><span class="muted">피해 점수</span><b>${fmt(result.damageScore)}</b></div>
        <div><span class="muted">기믹 점수</span><b>${fmt(result.mechanic)}</b></div>
        <div><span class="muted">상한</span><b>${fmt(DATA.score.maxDamageScore)}</b></div>
        <div><span class="muted">DPS</span><b>${fmt(result.total / result.time)}</b></div>
        <div><span class="muted">회전</span><b>${fmt(result.rotations, 2)}회</b></div>
        <div><span class="muted">총 피해</span><b>${fmt(result.total)}</b></div>
        <div><span class="muted">1회전</span><b>${fmt(result.perRotation)}</b></div>
        <div><span class="muted">HP 바</span><b>${scored.cleared}/${scored.bars}</b></div>
      </div>
      <div class="bar"><span style="width:${barPercent.toFixed(2)}%"></span></div>
      <p class="muted">${fmt(barPercent, 1)}% · ${esc(boss.name)} HP ${fmt(boss.hp)} · 제한 ${fmt(result.time)}초</p>
    `;

    $('damage').innerHTML = `
      <dl class="kv">
        <dt>보스</dt><dd>${esc(boss.name)} · HP ${fmt(boss.hp)} · DEF ${fmt(result.enemyDef, 1)} <span class="muted">(${esc(result.defSource)})</span></dd>
        <dt>딜러</dt><dd>${esc(character.name)} · ${esc(ELEMENT_LABEL[character.element] ?? character.element)} Lv.${character.level}</dd>
        <dt>스킬</dt><dd>${skillLine}</dd>
        ${result.mode === 'manual' ? `<dt>스킬표</dt><dd>${esc(result.skillCharacterName)}</dd>` : ''}
        <dt>ATK</dt><dd>${fmt(character.atk, 1)}</dd>
        <dt>CRIT</dt><dd>${pct(character.critRate)} / ${pct(character.critDmg)}</dd>
        <dt>PEN</dt><dd>${pct(character.penRatio)} + ${fmt(character.penFlat, 1)}</dd>
        <dt>1회전 피해</dt><dd>${fmt(result.perRotation)}</dd>
        <dt>총 피해</dt><dd>${fmt(result.total)}</dd>
        <dt>DPS</dt><dd>${fmt(result.total / result.time)}</dd>
      </dl>
      <div class="breakdown">
        <span>방어 계수 <b>${fmt(result.defMultiplier, 4)}</b></span>
        <span>피해 증가 <b>${fmt(character.dmgBonus, 4)}</b> <small class="muted">배수 ${fmt(1 + character.dmgBonus, 4)}</small></span>
        <span>치명타 계수 <b>${fmt(result.critMultiplier, 4)}</b></span>
        <span>저항 계수 <b>${fmt(result.resMultiplier, 4)}</b></span>
        <span>그로기 계수 <b>${fmt(result.stunMultiplier, 4)}</b></span>
        <span>이상 피해 <b>${fmt(result.anomalyDamage)}</b></span>
      </div>
    `;

    $('score').innerHTML = `
      <dl class="kv">
        <dt>피해 점수</dt><dd>${fmt(result.damageScore)} / ${fmt(DATA.score.maxDamageScore)}</dd>
        <dt>기믹 점수</dt><dd>${fmt(result.mechanic)}</dd>
        <dt>합계</dt><dd><b>${fmt(result.totalScore)}</b></dd>
        <dt>등급</dt><dd><span class="rank ${rankClass}">${esc(result.rank)}</span></dd>
        <dt>B / A / S</dt><dd>${fmt(DATA.score.thresholds.b)} / ${fmt(DATA.score.thresholds.a)} / ${fmt(DATA.score.thresholds.s)}</dd>
      </dl>
      <div class="bar"><span style="width:${barPercent.toFixed(2)}%"></span></div>
      <p class="muted">HP 바 ${scored.cleared}/${scored.bars} · 다음 칸 ${fmt(scored.partial * 100, 1)}%</p>
    `;

    const assumptions = [
      '피해는 1회전 피해 × (제한 시간 ÷ 회전 시간)으로 계산했습니다.',
      '방어 공식은 DEF 794 상수, 관통·DEF 감소를 반영합니다.',
      '그로기 계수는 1 + (0.5 + 그로기 피해 보너스) × 그로기 비중입니다.',
      '이상 피해는 이상 계수 × 이상 장악력 × 레벨 보정 × 1.15로 계산했습니다.',
      `보스 DEF는 ${result.defSource} 값입니다. 강습전 전용 DEF가 아니면 실제와 다를 수 있습니다.`,
      '기믹 점수는 직접 입력했습니다.',
      '스킬 모션 시간과 다중 스킬 회전은 직접 입력해야 합니다.',
    ];
    $('assumptions').innerHTML = assumptions.map((line) => `<li>${esc(line)}</li>`).join('');
    $('result').classList.remove('hidden');
  }

  function run() {
    setError('');
    try {
      const result = calculate();
      render(result);
    } catch (error) {
      $('result').classList.add('hidden');
      setError(error instanceof Error ? error.message : String(error));
    }
  }

  function init() {
    if (!DATA) {
      setError('데이터를 불러오지 못했습니다.');
      return;
    }
    $('meta').textContent = `데이터 ${DATA.meta.datasetVersion} · 게임 ${DATA.meta.gameVersion} · ${DATA.seasons.length}시즌 · ${DATA.score.bars.length}칸 · 스킬표 ${DATA.skillCharacters.length}명`;
    fillSeasons();
    fillBosses();
    state.presetCharacterId = DATA.preset.characters[0].id;
    state.manualCharacterId = state.presetCharacterId;
    fillCharacterSelect();
    fillSkills();
    fillManualFromCharacter();
    $('mode').addEventListener('change', syncMode);
    $('skillLevel').addEventListener('input', syncMove);
    $('skillUses').addEventListener('input', syncMove);
    $('skill').addEventListener('input', () => {
      if (isManual() && state.move) {
        state.move = '';
        $('skillMove').value = '';
      }
    });
    $('run').addEventListener('click', run);
    syncMode();
  }

  init();
})();

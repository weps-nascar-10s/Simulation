# EFFECT_SYSTEM

버프/디버프를 실행 가능한 데이터로 표현한다. 런타임은 `src/effects/engine.ts`.
엔진 패시브에서 추출한 무조건 효과 190개(37개 엔진, 재련 5단계 합계)가
`EngineRecord.passive`에 내장되어 있다. 독립 `effects.json`은 아직 0건이다.

## 레코드

```
effect_id          안정 ID (zzz:effect:<slug> 또는 출처별 ID)
display_name
source_type        character | engine | disc | enemy | content | manual
source_id          캐릭터/엔진/세트 ID
effect_type        buff | debuff | neutral
target_stat        hp, atk, def, impact, critRate, critDmg, anomalyMastery,
                   anomalyProficiency, penRatio, penFlat, energyRegen,
                   dmgBonus, resPen, defIgnore
target_element     dmgBonus가 특정 원소에만 적용될 때의 원소(선택)
magnitude          수치. 퍼센트는 소수(0.25 = 25%)
operation          flat | percent | multiplier
target             self | party | active | enemy
trigger            always | battle_start | attack_hit | crit_hit | dodge_counter |
                   ex_special | switch_in | assist | stun | ultimate |
                   anomaly_trigger | enemy_defeated
condition          컨텍스트 태그 문자열 또는 null
duration_sec       초 또는 null(영구)
max_stacks
stack_rule         none | refresh | stack | independent
refresh_rule       refresh | extend | none
priority
source_reference   출처 URL/문장 ID
verification_status
```

## 런타임

- `applyEffect(active, def, now, context)` → 새 배열. 조건 미충족, 최대 중첩,
  이미 활성 상태를 사유와 함께 반환한다.
- `tickEffects(active, now)` → 만료 제거.
- `gatherModifiers(active, index, now)` → 스탯 수정치 + `dmgBonus`/`elementDmgBonus`/
  `resPen`/`defIgnore`.
- `combatStats(town, active, index, now)` → 마을 스탯에 효과를 적용한 새 스탯.

조건은 `condition` 문자열이 컨텍스트 태그에 있는지로 판정한다.
현재 전투가 넣는 태그: `in_combat`, `active_character`, `enemy_stunned`.
`behind`, `same_faction`, `after_assault` 등은 아직 생성하지 않는다.

## 적용 시점

- 프리셋: 수동 효과 중 `trigger: always`만 마을 스탯에 반영한다.
- 전투 시작: 장착 엔진의 무조건 패시브를 `createBattleState`에서 활성 효과로 넣는다.
  원소 전용 `dmgBonus`는 공격 원소가 맞을 때만 적용한다.
- 전투 중: `applyEffectToState(state, ownerIndex, def)`로 수동 적용한다.
- 자동 트리거(공격 적중, 교대, 그로기 등)는 이벤트 훅이 아직 없다.
  조건부 엔진 패시브 72개는 텍스트만 저장하고 자동 적용하지 않는다.

## 캐릭터 고유 메커니즘

데이터로 표현할 수 없는 메커니즘(게이지, 특수 자원)은 전용 모듈이 같은
`EffectDefinition` 또는 같은 형태의 레코드를 생성하도록 한다. 전투 엔진은
레코드만 소비한다.

## 테스트

- 조건 태그 누락 시 미적용
- 중첩 상한
- 지속시간 만료
- ATK% 버프가 마을 스탯 기준으로 25% 증가
- `dmgBonus`는 스탯이 아니라 피해 배율로 분리

## 한계

- 엔진 패시브 109개 중 37개만 무조건 효과를 자동 적용한다. 나머지 72개는
  조건부이거나 방패/그로기/이상 축적처럼 현재 모델이 지원하지 않는 효과다.
- 파서는 무조건 문장/절만 받는다. 조건어가 있는 문장은 통째로 건너뛴다.
- 확률/쿨다운/내부 쿨타임 필드가 없다. 필요 시 `internal_cooldown_sec` 추가.
- `multiplier` 연산은 정의만 있고 집계에서 사용하지 않는다.

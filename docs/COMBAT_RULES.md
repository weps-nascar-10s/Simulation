# COMBAT_RULES

전투 엔진은 프리셋 스냅샷을 입력으로 받아 독립 실행된다. UI 의존성은 없다.

## 상태 모델

```
BattleState
  time, timeLimit, status(running|won|lost|timeout)
  combatants[3]  (element, stats, hp, energy, effects, cooldowns)
  activeIndex
  enemy          (hp, def, resistance, daze, stunnedUntil, anomaly)
  log[]
  totalDamage, actionCount
  config
```

`stepBattle(state, actionId, actions)`는 입력을 변경하지 않고 복제 후 반환한다.
`switch:<index>`는 0.5초를 쓰고 액티브를 바꾼다.

## 타임라인

행동 지속시간만큼 시간이 흐른다. 버프 만료, 쿨타임, 그로기 종료가 같은 시계를 쓴다.
현재 행동 큐는 암묵적이다(정책이 매 스텝 선택). 다중 캐릭터 동시 행동은 없다.

## 피해 공식 (v0)

```
element = 캐릭터 element (값이 없을 때만 액션 element, unknown은 unknown 유지)
base = ATK × skillMultiplier
dmgBonus = general dmgBonus + elementDmgBonus[element]
effectiveDef = max(0, DEF × (1 − defIgnore) × (1 − PEN Ratio) − PEN Flat)
damage = base
       × (1 + dmgBonus)
       × critMultiplier
       × defConstant / (defConstant + effectiveDef)
       × (1 − (RES − resPen))
       × stunMultiplier
```

`RES`는 원소별 저항이다. 음수 저항은 약점이며 배율을 1.0 위로 올린다.
예: RES -0.2 → ×1.2, RES +0.2 → ×0.8. `resPen`은 RES에서 뺀다.

`defConstant` 기본값은 794다. 공개 강습전 계산기 시트의 공식에서 확인했다.
관통률(`PEN Ratio`)과 관통수치(`PEN Flat`)는 방어력에서 먼저 뺀다.
`stunMultiplier`는 그로기 중 1.5이고, 추가 그로기 배율 효과가 있으면 더한다.
수동 강습전 입력에서는 `stunUptime`(0~1)으로 그로기 피해를 비율로 섞을 수 있다.

### 검증된 부분

- `ATK × 배율` 구조와 스탯 정의.
- 피해 속성은 캐릭터 속성이다. 액션 카탈로그의 `element`는 픽스처이며,
  `createBattleState`가 캐릭터 데이터의 속성을 전투원에 넣고 피해 계산이 이를 쓴다.
- 캐릭터 속성이 `unknown`이면 피해 원소도 `unknown`이다. 저항표에 `unknown` 항목이
  없으면 중립(0)으로 처리한다. `physical`로 바꾸지 않는다.
- 장착 엔진의 무조건 패시브는 전투 시작 시 활성 효과가 된다. 예: Steel Cushion R1은
  Physical DMG +20%를 주며, Electric 피해에는 적용되지 않는다.
- 적 수치는 Nanoka 상세의 기본값과 레벨 곡선을 따른다.
  `stat(level) = base × curve[level − 1] / ratio`. 적 레벨 범위는 곡선 길이(보통 1~100)다.
- `enemyFromRecord(record, level)`는 HP/DEF/그로기 최대치를 레벨에 맞게 계산한다.
- CRIT는 `(1 + CRIT DMG)` 배율. 기대값은 `1 + CRIT Rate × CRIT DMG`.

### 모델(미검증)

| 항목 | 값 | 상태 |
| --- | --- | --- |
| DEF 계수 | `794 / (794 + effectiveDef)` | 공개 강습전 계산기 시트와 일치 |
| 그로기 피해 배율 | 1.5 (+ 추가 배율) | 기본 1.5는 시트와 일치, 지속/추가 배율은 입력 |
| 그로기 지속 | 6초 | 미검증 가정 |
| 이상 피해 | 계수 입력 시 시트 공식, 미입력 시 `ATK × 4.5` | 이중 모델 |
| 이상 임계 | 1000 | 미검증 가정 |
| 에너지 회복 | `EnergyRegen × 1.0/s` | 미검증 가정 |
| 최대 에너지 | 120 | 일반적 값, 캐릭터별 미확인 |

이 값들은 `DEFAULT_COMBAT_CONFIG`에 모여 있고 테스트에서 바꿀 수 있다.
공식이 확인되면 이 파일만 수정한다.

## 행동 카탈로그

`src/combat/actions.ts`의 배율/시간/에너지/그로기 값은 **테스트 픽스처**다.
스킬 배율 데이터가 없기 때문에 실제 값이 아니다. 스키마는 실제 값으로 교체 가능하게
설계했다. 행동: basic, dodgeCounter, exSpecial, chain, ultimate, assist.

## 에너지

- 시작 에너지 40(테스트용), 최대 120
- 행동 비용 차감, 모든 캐릭터가 시간당 회복, 액티브는 행동 보너스 획득
- 에너지 부족 시 예외(불가능한 행동을 조용히 대체하지 않는다)

## 그로기

- 행동마다 daze 누적
- 최대치 도달 시 `stunnedUntil = time + 6`, daze 초기화
- 그로기 중 피해 ×1.5

## 이상

- 행동마다 공격 원소의 게이지만 축적한다. 원소별로 게이지가 따로 있다.
- 해당 원소 게이지가 임계에 도달하면 그 원소 게이지만 0이 되고 보너스 피해가 발생한다.
  다른 원소 게이지는 유지된다.
- 이상 피해는 발동 원소의 저항을 쓴다.
- `ActionDefinition.anomalyMultiplier`가 있으면 시트 공식을 쓴다.
  `ATK × 계수 × (Anomaly Mastery/100) × 레벨계수 × (1.15 + 이상 피해 증가) × 방어계수 × 저항 × 그로기`.
  레벨계수는 `1 + (level - 1) / 59`다.
- `anomalyMultiplier`가 없으면 기존 `ATK × 4.5 × 저항` 모델을 쓴다.
- 속성별 고유 이상 효과(강타/감전 등)는 아직 없다.

## 강습전 점수 추정

전투 엔진과 별도로 `src/sim/assault.ts`가 피해와 점수를 추정한다.
방어 계수, 관통, 속저깎, 그로기 배율은 같은 피해 공식을 쓴다.
스킬 계수는 캐릭터 스킬표(`CharacterRecord.skillMoves`)에서 고를 수 있고,
회전 시간은 사용자 입력이다. 점수는 29칸 HP 바 표로 변환한다.
자세한 내용은 `docs/DEADLY_ASSAULT.md`, `docs/SKILL_DATA.md`.

## 종료

- 시간 ≤ 제한이고 적 HP 0 → `won` (정확히 제한 시간에 처치한 경우 포함)
- 시간 > 제한 → `timeout` (제한 시간을 넘긴 치명타도 실패)
- 시간 = 제한이고 적 HP > 0 → `timeout`
- 패배 조건은 아직 없다(캐릭터 HP가 0이 되는 규칙 없음)

## 로그

행동/피해/그로기/이상/상태/에너지 이벤트를 시간과 함께 기록한다.
점수와 검증 리포트의 입력이 된다.

## 알려진 문제

- 그로기 지속/추가 배율은 실제와 다를 수 있다. 방어 상수 794와 관통 공식은 공개 계산기 시트와 일치한다.
- 전투 모드 행동 배율이 픽스처라 절대 피해량은 의미가 없다. 상대 비교와 구조 검증에만 쓴다.
  강습전은 캐릭터 스킬표 배율을 쓰므로 별도다.
- 캐릭터별 고유 자원(분노, 플로우 등)과 교대/지원 규칙이 없다.
- 조건부 엔진 패시브 72개는 자동 적용하지 않는다(텍스트만 저장).
- 적 행동/공격이 없어 생존 개념이 없다.
- 행동 daze가 픽스처라 실제 적 그로기 임계값에 거의 도달하지 않는다.
- 적 ATK는 저장하지만 적 공격이 없어 쓰지 않는다.

# ARCHITECTURE

## 레이어

```
scripts/            수집·정규화·검증·리포트 (배치)
  |
data/raw -> data/normalized (JSON)
  |
src/data            로더 + 인덱스 (Map)
  |
src/calc            스탯 파이프라인 (순수)
  |
src/effects         효과 런타임 (순수 함수)
  |
src/combat          전투 상태와 규칙 (순수, plain object)
  |
src/ai, src/score   정책과 점수 (전투 엔진을 읽기만 함)
```

의존 방향은 위에서 아래로만 흐른다. `src/calc`는 `src/combat`을 모른다.
`src/combat`은 `src/ai`를 모른다. 정책은 상태를 받아 행동 ID를 돌려준다.

## 스탯 파이프라인

```
PresetInput
 -> CharacterResolver   (레벨/승급/코어 검증, 기초 스탯)
 -> EquipmentResolver   (엔진 기본 공격력/2차 스탯, 디스크 6슬롯)
 -> EffectResolver      (상시 효과 + 2pc 세트)
 -> StatAggregator      (base * (1+%) + flat)
 -> StatSnapshot        (불변, 생성 시각, 기여도 포함)
```

각 단계는 개별 테스트가 있다:
- `tests/stat-verification.test.ts` 기초 스탯
- `tests/engine.test.ts` 엔진
- `tests/preset.test.ts` 디스크/세트/프리셋
- `tests/effects.test.ts` 효과

## 전투

`BattleState`는 plain object다. `stepBattle(state, actionId, actions)`는
`structuredClone` 후 상태를 갱신해 새 상태를 돌려준다. Beam Search는 이 성질을 이용한다.

시간은 초 단위이며 행동 지속시간만큼 증가한다. 버프 만료, 쿨타임, 그로기 종료는
모두 같은 타임라인을 쓴다.

피해 계산은 `src/combat/damage.ts`의 순수 함수다. 검증된 항과 모델 항을
`docs/COMBAT_RULES.md`에서 구분한다.

## 데이터 계약

정규화 파일은 다음을 보장한다:
- `id`는 `zzz:<kind>:<gameId>` 형식이고 유일하다
- `sources[]`가 비어 있지 않다
- 단위는 `src/core/stats.ts` 규칙을 따른다(퍼센트=소수, energyRegen=1.2)
- 원본 게임 수치(`baseProps` 등)를 그대로 보존한다

## 확장 지점

- 새 사이트: `scripts/collect-*.ts` 추가, `SourceSite` 확장
- 새 캐릭터 메커니즘: `EffectDefinition`으로 표현하거나 전용 모듈에서 같은 레코드를 생성
- 실제 스킬 배율: `ActionDefinition`을 데이터에서 생성하도록 교체
- 적 데이터: `EnemyRecord` 채우기 (스키마는 이미 있음)
- 점수 공식: `ScoreRule` 추가. 엔진 수정 불필요
- 강화학습: `BattlePolicy` 구현 추가

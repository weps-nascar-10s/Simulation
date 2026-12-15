# STAT_CALCULATION

계산은 UI와 분리된 순수 모듈이다. 진입점은 `src/calc/preset.ts`.

## 1. 캐릭터 기초 스탯 — 검증됨

Enka.Network API 문서의 공식을 그대로 쓴다.

```
stat = BaseProps[prop]
     + floor(GrowthProps[prop] × (level − 1) / 10000)
     + PromotionProps[ascension][prop]
     + CoreEnhancementProps[coreLevel][prop]
```

- `ascension` 0~5, `coreLevel` 0~6
- 코드: `src/calc/characterBase.ts`
- 원본 값은 `baseProps` 등에 그대로 보존되며, 변환은 `fromRawProp`만 담당한다.

검증(Nekomata, Lv.60, 코어 0/6):

| 스탯 | 계산 | 공개 값 |
| --- | --- | --- |
| HP | 7560 | 7560 |
| ATK | 835 (floor) | 835.6 |
| DEF | 587 | 587.58 |
| ATK (코어 F) | 910 | 910.6 (표시 910) |
| CRIT Rate (코어 F) | 19.4% | 19.4% |

## 2. 엔진 — 검증됨

Enka 문서 + ZenlessData 템플릿.

```
main = MainStatBase × (1 + LevelMult[rarity][level]/10000 + StarMain[rarity][break]/10000)
secondary = SecondaryRaw × (1 + StarSecondary[rarity][break]/10000)
```

- `break`는 엔진 레벨 상한(10/20/30/40/50/60)에서 유도. 현재 프리셋은 레벨만 받는다.
- 검증: 46 × (1 + 9.409 + 4.461) = 684.02 → 684 (Steel Cushion Lv.60).
- 2차 스탯 960 × 2.5 = 2400 = 24%.
- 코드: `src/calc/engine.ts`, `tests/engine.test.ts`.

## 3. 디스크 — 입력 기반

주옵션/부옵션 값은 프리셋 입력이다. 이 프로젝트는 아직 디스크 옵션 기준표를
검증하지 못했다. 값의 출처는 `statOrigin`에 기록한다.

- 같은 슬롯 중복은 경고
- 알 수 없는 세트는 경고 후 무시
- 2pc 수치는 Enka `SetBonusProps`에서 자동 적용
- 4pc는 조건부이므로 텍스트만 반환

## 4. 집계 — 검증됨 (순서)

```
final = base × (1 + Σ percent) + Σ flat
```

- `base`에는 캐릭터 기초 + 엔진 기본 공격력이 포함된다(ATK%가 엔진 공격력에도 적용).
- 퍼센트 스탯(CRIT Rate, CRIT DMG, PEN Ratio)은 곱하지 않고 더한다.
- 고정 수치는 퍼센트 계산 후 더한다.
- CRIT Rate는 100%에서 상한 처리.
- 코드: `src/calc/aggregate.ts`.

예시 테스트:
- ATK% 30% → 기본 공격력의 정확히 30% 증가
- 고정 ATK 19 → 정확히 +19
- Woodpecker 2pc → CRIT Rate +8%

## 5. 단계 분리

- `baseStats`: 캐릭터 + 엔진 기본 공격력 (엔진 2차/디스크 제외)
- `townStats`: 위 + 엔진 2차 + 디스크 + 2pc + 상시 수동 효과
- 전투 스탯: `townStats`를 얼려 두고 전투 중 효과를 다시 집계
  (`src/effects/engine.ts`의 `combatStats`). 장착 엔진의 무조건 패시브는
  전투 시작 시 활성 효과로 들어가며 마을 스탯에는 넣지 않는다.

전투 스탯을 단일 객체로 저장하지 않고, 효과 적용 시점마다 새 스냅샷을 만든다.

## 6. 기여도 추적

`contributions[]`에 각 수정치의 `stat`, `operation`, `value`, `applied`, `source`가 남는다.
디버깅과 UI 표시에 쓸 수 있다. 테스트가 출처별 금액을 검사한다.

## 7. 알려진 한계

- 에너지 회복 2차 스탯(30502)과 일부 세트 수치는 정규화하지 않았다. 현재 2pc 수치가
  있는 세트는 14/32다.
- 성장값 반올림은 `floor`로 가정했다. 게임 내부 규칙은 미확인이며 최대 0.6 차이가 난다.
- 조건부 패시브/엔진/4pc는 마을 스탯에 넣지 않는다. 엔진의 무조건 패시브만
  전투 시작 효과로 적용하고, 조건부 엔진 패시브 72개는 아직 적용하지 않는다.
- 디스크 옵션 표가 없어 완전 자동 스탯은 아직 불가능하다(입력값 사용).

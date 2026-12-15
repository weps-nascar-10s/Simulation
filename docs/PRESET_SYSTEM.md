# PRESET_SYSTEM

프리셋은 "캐릭터 구성 + 장비"를 저장하고, 그로부터 마을 스탯을 자동 생성한다.
사용자가 모든 스탯을 직접 입력하지 않는다.

## 입력 스키마

`PartyPreset` = 캐릭터 3명. 각 `CharacterPreset`:

| 필드 | 설명 |
| --- | --- |
| `characterId` | `zzz:character:<gameId>` |
| `level` | 1~60 |
| `ascension` | 0~5 (레벨 상한 10/20/30/40/50/60) |
| `coreLevel` | 0~6 (코어 A~F) |
| `skillLevels` | basic/dodge/special/chain/assist (저장만, 스탯 영향 없음) |
| `engineId` | `zzz:engine:<id>` 또는 null |
| `engineLevel` | 1~60. 돌파는 레벨에서 유도(10레벨 단위) |
| `engineRefinement` | 1~5. 엔진 패시브 5단계 중 선택. 무조건 효과만 자동 적용 |
| `discs[6]` | 슬롯, 세트, 레어도, 레벨, 주옵션, 부옵션 |
| `manualEffects[]` | 구조화 효과. `trigger: always`만 반영. 스탯 대상은 마을 스탯, `dmgBonus`/`anomalyDmgBonus`/`resPen`/`defIgnore`/`stunDmgBonus`는 전투 시작 시 적용 |

디스크 옵션 형식:
```
{ "stat": "atk", "value": 0.30 }      // 퍼센트는 소수
{ "stat": "atk", "value": 19 }        // 고정 수치는 정수
```
각 디스크는 `statOrigin`(`user_input` | `reference_table` | `fixture`)을 가진다.
현재 기준표가 없으므로 실제 사용은 `user_input`이다.

## 검증

`resolveCharacterSnapshot`이 다음을 검사하고, 위반 시 예외를 던진다.
- 레벨 1~60
- 승급 0~5, 레벨 ≤ 승급 상한 (Nanoka 표와 이중 확인)
- 코어 0~6
- 캐릭터/엔진/세트 ID 존재
- 파티는 정확히 3명

경고(예외 아님):
- 엔진 미선택
- 디스크 6개 미만
- 중복 슬롯
- 알 수 없는 세트
- 엔진 기본 공격력이 Lv.60에서만 정확(선형 보간 사용)
- 엔진 패시브 텍스트가 없거나, 무조건 효과를 추출하지 못한 경우

## 출력

`CharacterSnapshot`:
- `element`: 캐릭터 속성(physical/fire/ice/electric/ether/wind/lumina)
- `baseStats`: 캐릭터 + 엔진 기본 공격력 포함 기초
- `townStats`: 퍼센트/고정/세트 반영 최종 마을 스탯
- `engine`: 이름, 기본 공격력, 재련, 정확도, 패시브 이름
- `enginePassive`: 선택 재련의 이름/설명/무조건 효과 목록
- `manualCombatEffects`: 전투 시작 시 적용할 수동 효과(피해 증가, 관통, 그로기 추가 배율 등)
- `setBonuses`: 세트별 피스 수
- `fourPieceEffects`: 4pc 텍스트(자동 적용하지 않음)
- `modifiers[]`, `contributions[]`: 어떤 출처가 얼마를 더했는지
- `warnings[]`, `statOrigin`, `createdAt`

`PartySnapshot`은 3개 스냅샷과 파티 경고를 담는다.

## 예시

`data/presets/example_party.json`:
- Nekomata 1021, Lv.60, 승급 5, 코어 6, Steel Cushion 14102, Woodpecker 4pc
- 예시 디스크 옵션과 수동 전투 효과로 강습전 계산기 시트 예시값을 재현한다.
  ATK 5449.82, CRIT 100%/293.4%, 피해 증가 198%, 관통 36, 속저깎 35%,
  DEF 감소 41%, 그로기 추가 60%.
- Anby 1011, Nicole 1031 (엔진/디스크 없음)

`node scripts/demo.ts` 결과(요약):
```
Nekomata ATK 5449.82 HP 7560 CRIT 100% / 293.4%  (예시 입력 + 엔진 패시브)
```
강습전 추정기에서 스킬 3850%, 회전 20초, 그로기 비중 100%를 넣으면
1회전 피해가 시트 값 4,194,127과 일치한다.

수동 전투 효과 예:
```json
{ "effect_id": "example.dmgBonus", "target_stat": "dmgBonus", "magnitude": 1.78, "operation": "flat", "trigger": "always" }
```
Steel Cushion의 물리 피해 +20%가 함께 적용되므로 수동 값은 1.78이다.

## 저장/불러오기

현재는 JSON 파일이다. `PartyPreset`은 그대로 직렬화 가능하며, 스냅샷도 JSON이다.
DB 테이블(`Presets`, `PresetEquipment`, `PresetStatSnapshots`)은 스키마만 정의되어
있고 아직 파일 저장을 쓴다.

## 알려진 제약

- 4pc 세트 효과는 텍스트만 제공하고 자동 적용하지 않는다. 조건부이므로
  전투 중 효과로 넣어야 한다.
- `manualEffects`의 수동 전투 효과는 `trigger: always`만 전투 시작 시 적용된다.
  조건부 수동 효과는 아직 이벤트 훅이 없다.
- 엔진 재련은 패시브 5단계 중 선택값으로 적용된다. 단, 추출한 무조건 효과만
  해당하며 조건부 효과는 자동 적용하지 않는다.
- 스킬 레벨은 저장만 하고 스탯에 영향을 주지 않는다(스킬 배율 데이터 없음).
- 디스크 옵션 기준표가 없어 사용자 입력이 필요하다.

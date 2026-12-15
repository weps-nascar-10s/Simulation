# DATA_SCHEMA

저장소는 파일 기반 JSON이다. DB 도입 전에도 스키마를 고정하기 위해 타입을
`src/domain/types.ts`에 정의했다. 전투 엔진과 UI는 이 타입만 본다.

## ID 규칙

```
zzz:character:1021
zzz:engine:14102
zzz:discset:31000
zzz:discitem:31021
zzz:skill:1021:1021001:basic-attack-kitty-slash
zzz:enemy:<slug>
```

표시 이름은 ID가 아니다. 게임 ID가 바뀌지 않는 한 ID도 바뀌지 않는다.

## 구현된 엔티티

### CharacterRecord
| 필드 | 의미 |
| --- | --- |
| `gameId` | 게임 아바타 ID |
| `names` | en/ko/zh/ja |
| `rarity` | 3(A) 또는 4(S) |
| `element`, `profession`, `faction` | 정규화된 분류 |
| `baseProps` | 원본 속성 ID → 값 (Lv.1 기준) |
| `growthProps` | 성장 계수 (×10000) |
| `promotionProps[6]` | 승급 단계별 보너스 |
| `coreEnhancementProps[7]` | 코어 A~F 보너스 |
| `levelBreakthrough[6]` | Nanoka 승급표 (교차검증용) |
| `skills[]` | 슬롯/이름/설명/속성 |
| `skillMoves[]` | 피해 스킬 배율. `id`, `slot`, `name`, `hits[]`, `basePercent`, `growthPercent`, `maxLevel` |
| `coreLevels[]` | 코어 레벨별 이름/설명 |
| `mindscapes[]` | 1~6 |
| `recommendedDiscSets[]` | 추천 세트 ID |
| `sources[]` | 출처 레코드 |

### CharacterSkillMove
Nanoka 스킬 파라미터 표에서 정규화한 1회 사용 피해 배율.

| 필드 | 의미 |
| --- | --- |
| `id` | `zzz:skill:<characterId>:<firstSkillId>:<slug>` |
| `slot` | basic/dodge/special/chain/assist |
| `name` | 표시 이름 |
| `hits[]` | `id`, `name`, `basePercent`, `growthPercent`, `baseDaze`, `growthDaze` |
| `basePercent` | Lv.1 총 배율(%) |
| `growthPercent` | 레벨당 증가(%p) |
| `maxLevel` | 16 (기본 12 + Mindscape 4) |

계산은 `src/calc/skills.ts`가 담당한다. `evaluateSkillFormula`는
`{Skill:ID, Prop:1001}` 계산식을 평가해 다중 파라미터 스킬을 정확히 합산한다.

### EngineRecord
`mainStatBase`(Enka Lv.0 값), `baseAtkMax`(Nanoka), `secondaryStat`/`secondaryRaw`,
`rarity`, `profession`, `mainStatPropertyId`, `secondaryPropertyId`, `effectText`(패시브 원문),
`passive`(재련 1~5단계 이름/설명/무조건 효과). `passive`는 텍스트가 없으면 null이다.

### DiscSetRecord
`twoPieceText`, `fourPieceText`, `twoPieceStats`(Enka 2pc 수치), `sources[]`.

### DiscItemRecord
`setId`, `slot`(1~6), `rarity`. 슬롯은 아이템 ID 끝자리에서 유도하고 검증한다.

### EnemyRecord
`gameId`(카드 ID), `variantId`(대표 monster_id), `names`, `rarity`, `category`, `kind`,
`tags[]`, `weakness[]`, `level`(기본 수치 레벨=1), `baseHp`/`baseAtk`/`baseDef`/`baseDaze`,
`resistance`(원소별, 음수=약점), `curves`(hp/attack/defence/stun 각각 `{values[], ratio}`),
`sources[]`, `synthetic`(데이터셋에서는 항상 false).

### EnginePassive
`name`, `levels[1..5]` — 각 단계는 `refinement`, `description`, `effects[]`.
`effects[]`는 `EffectDefinition`이며, 무조건 효과만 들어간다. 조건부 문장은
`description`에만 남는다.

### EffectDefinition
`effect_id`, `source_*`, `effect_type`, `target_stat`, `target_element`(선택),
`magnitude`, `operation`, `target`, `trigger`, `condition`, `duration_sec`,
`max_stacks`, `stack_rule`, `refresh_rule`, `priority`, `source_reference`,
`verification_status`.
`target_stat`은 `StatKey` 외에 `dmgBonus`, `anomalyDmgBonus`, `resPen`, `defIgnore`,
`stunDmgBonus`를 지원한다.

### AssaultData (`data/normalized/assault.json`)
강습전(Deadly Assault) 추정용 데이터. `src/domain/assault.ts`에 타입이 있다.

| 필드 | 의미 |
| --- | --- |
| `sources` | 계산기 시트/점수표 시트 URL과 설명 |
| `score.max_damage_score` | 피해 점수 상한 60000 |
| `score.total_hp_multiplier` | 29칸 HP 배율 합 87400 |
| `score.bars[]` | `hp_multiplier`, `points`, `cumulative_points`, `cumulative_hp_fraction` |
| `score.thresholds` | Trial B/A/S 6000/14000/20000 |
| `score.adversity_thresholds` | Adversity B/A/S 10000/20000/30000 |
| `seasons[]` | `season`, `bosses[{name, hp}]` |
| `empty_seasons[]` | 원본에 보스 HP가 없는 시즌 번호 |
| `anomaly.elements[]` | 속성별 `attribute_per_tick`, `disorder_base`, `disorder_time` |
| `formula` | 방어 상수 794, 이상 기본 배율 1.15, 레벨 곡선 설명 |

## 출처 레코드

모든 엔티티는 `sources: SourceRef[]`를 가진다.

```
source_site        nanoka | enka | prydwen | laqoos | zenlessdata | manual | derived
source_url         실제 URL
source_type        page_html | embedded_json | public_api | github_store | calculation ...
collected_at       ISO 시각
last_verified_at   ISO 시각 또는 null
game_version       3.5.1 (엔진 패시브 텍스트는 3.5.2)
source_version     사이트 버전 또는 파일 해시 앞 12자
confidence         official | multi_source | experimental | single_source | estimated | unverified
verification_status verified | partially_verified | unverified | conflicting | blocked
notes
```

## 저장 위치

```
data/raw/nanoka/<version>/*.json     페이지에서 추출한 페이로드
data/raw/nanoka/weapon_details/<version>/<id>.json  엔진 상세 패시브
data/raw/nanoka/monster_details/<version>/<id>.json  적/보스 상세
data/raw/nanoka/manifest.json        URL/해시/시각/실패 목록
data/raw/enka/*.json                 Enka 스토어 원본
data/raw/zenlessdata/*.json          엔진 템플릿 원본
data/normalized/*.json               계산 입력 (assault.json 포함)
data/normalized/manifest.json        데이터셋 버전/카운트/출처
data/normalized/validation_report.json  빌드 시 교차검증 결과
data/normalized/data_quality.json    검증 스크립트 결과
data/presets/*.json                  사용자/예시 프리셋
```

## 아직 구현하지 않은 엔티티

`CharacterAscensions`, `DiscMainStats`, `DiscSubStats`,
`DiscUpgradeRules`, `EnemyPhases`, `CombatRules`,
`PartySynergies`, `ContentRules`, `BattleRecords`, `PresetStatSnapshots`,
`DataVersions`, `ValidationResults`.

강습전 데이터는 `AssaultData`로 구현했고, 스킬 배율은 `CharacterRecord.skillMoves`에
들어간다. 다만 보스별 DEF, 기믹 점수 규칙, 실측 기록은 아직 별도 엔티티가 아니다.

이들은 다음 단계에서 파일 또는 SQLite 테이블로 승격한다. 현재 계산에 필요한
수치(기본/성장/승급/코어/엔진/세트)는 이미 정규화되어 있다.

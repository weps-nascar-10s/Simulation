# SKILL_DATA

캐릭터 스킬 배율을 Nanoka 캐릭터 상세의 `skill` 파라미터 표에서 정규화한다.
강습전 계산기의 `--skill-move`와 웹 UI 스킬 선택이 이 데이터를 쓴다.

## 원본 구조

Nanoka 상세 JSON의 `payloads[].skill`은 다음 슬롯을 가진다.

```
basic / dodge / special / chain / assist
  description[]
    name, desc, potential[]
    param[]                 // 실제 배율 행
      name                  // "1st-Hit DMG Multiplier" 등
      desc                  // "{Skill:1021001, Prop:1001}" 또는 계산식
      param
        "<skillId>": {
          main, growth,
          damage_percentage, damage_percentage_growth,
          stun_ratio, stun_ratio_growth,
          format
        }
```

- `damage_percentage`는 Lv.1 배율이며 100 = 100%다.
- `damage_percentage_growth`는 Lv.1 이후 레벨당 증가량이다.
- `format`이 `%`이고 `damage_percentage > 0`인 행만 피해 배율로 쓴다.
- `potential`이 비어 있지 않은 행은 각성/변형 버전이므로 기본 행만 쓴다.
- `Daze Multiplier` 행은 피해 배율이 아니므로 제외한다.
- `param`이 `null`인 행(예: `CAL:` 공식)은 피해 배율이 아니므로 제외한다.

## 계산식 평가

일부 스킬은 한 행에 여러 파라미터를 쓴다. 예:

```
{Skill:1031001, Prop:1001} + {{Skill:1031002, Prop:1001}/3}*3
```

단순 합산하면 `*2`, `*3`, `/3*3` 같은 계수를 잘못 적용한다. 그래서
`src/calc/skills.ts`의 `evaluateSkillFormula`가 `{Skill:ID, Prop:1001}`을
해당 레벨의 값으로 바꾸고 사칙연산을 직접 계산한다.

- Lv.1 값과 Lv.2 값을 각각 계산해 `growth = level2 - level1`을 구한다.
- `CAL:` 공식, `%`가 남는 식, 파싱 실패는 제외한다.
- 지원 연산: `+ - * /`, 괄호, 음수.

## 정규화 결과

`CharacterRecord.skillMoves[]`:

| 필드 | 의미 |
| --- | --- |
| `id` | `zzz:skill:<characterId>:<firstSkillId>:<slug>` |
| `slot` | basic/dodge/special/chain/assist |
| `name` | 표시 이름 |
| `hits[]` | 피해 행. `basePercent`, `growthPercent`, `baseDaze`, `growthDaze` |
| `basePercent` | 모든 hit의 Lv.1 배율 합(%) |
| `growthPercent` | 모든 hit의 레벨당 증가량 합(%) |
| `maxLevel` | 16 (기본 12 + Mindscape Cinema 4) |

`src/calc/skills.ts`:

- `skillMovePercent(move, level)` = `basePercent + growthPercent × (level - 1)`
- `skillRotationPercent(move, level, uses)` = 위 값 × 사용 횟수
- `findSkillMove(moves, query)` = id/정확한 이름/부분 이름으로 검색

## 검증

Nekomata `Basic Attack: Kitty Slash` Lv.12:

| Hit | 데이터 | 공개 표시 |
| --- | --- | --- |
| 1st | 111.3% | 111.3% |
| 2nd | 125.3% | 125.3% |
| 3rd | 146.4% | 146.4% |
| 4th | 340.7% | 340.7% |
| 5th | 247.9% | 247.9% |

합계 971.6%. 다음 공개 출처에서 같은 값을 확인했다.

- HoYoLab HoYoWiki: https://wiki.hoyolab.com/pc/zzz/entry/21
- Nanoka: https://zzz.nanoka.cc/character/1021
- GachaFans: https://gachafans.com/zzz/characters/nekomata
- ZenlessDB: https://zenlessdb.com/character/nekomata/skills
- Honey Hunter World: https://zzz.honeyhunterworld.com/1021-char?lang=EN
- Fandom: https://zenless-zone-zero.fandom.com/wiki/Kitty_Slash
- Gachabase: https://zzz.gachabase.net/diff/agents/1021/nekomata
- Prydwen: https://d2ankz0m1a0dsp.cloudfront.net/zenless/characters/nekomata

Lv.16도 공개 표와 일치한다(1st 131.7%, 총 1148.8%). Lv.13~16은
Mindscape Cinema로 열리는 레벨이다.

## 커버리지

- 정규화 캐릭터 65명 전원에 1개 이상의 피해 스킬이 있다.
- 피해 스킬 793개, 피해 행 1,215개.
- 방어형 어시스트, 스탠스 전환, 버프 전용 스킬처럼 피해 배율이 없는 스킬은 제외한다.
- 일부 캐릭터는 같은 슬롯에 기본 공격 변형이 여러 개 있다(예: Nicole).
  id는 캐릭터/첫 파라미터/이름 slug로 구분한다.

## 한계

- 스킬표는 1회 사용 배율이다. 회전 전체 배율은 사용자가 스킬과 사용 횟수를
  조합하거나 계수를 직접 합산해야 한다.
- 스킬별 모션 시간/선딜/후딜 데이터는 없어 회전 시간을 자동 계산하지 않는다.
- 캐릭터별 패시브/코어/4pc/각성으로 바뀌는 배율은 별도 효과 모델이 필요하다.
- `maxLevel` 16은 데이터의 선형 성장을 16까지 확장한 값이다. 12 초과 구간은
  Mindscape Cinema가 있어야 실제로 사용할 수 있다.

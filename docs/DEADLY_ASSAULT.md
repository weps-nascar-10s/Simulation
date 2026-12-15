# DEADLY_ASSAULT

최종 갱신: 2026-12-15. 데이터셋 0.3.0+3.5.1, `data/normalized/assault.json`.

## 목적

파티 스탯과 회전 입력으로 강습전(Deadly Assault) 피해 점수를 추정한다.
시트의 피해 공식, 29칸 점수표, 시즌별 보스 HP, 캐릭터 스킬표 배율을 사용한다.
공식 점수식이 아니라 공개 계산기/데이터마인 표를 기반으로 한 **추정기**다.

## 출처

- 계산기 시트: <https://docs.google.com/spreadsheets/d/135f_Nq_LW8QUEg1e6pE1JFWPEICoqaf0GOgZPBuanKw/htmlview>
  - `강공 계산기`: 피해 공식과 예시 값
  - `이상 계산기`: 이상 피해 공식
  - `시즌별강습HP`: 시즌 1~60 보스 HP
  - `이상계수 도출용 시트`: 속성/혼돈 계수
- 점수표 시트: <https://docs.google.com/spreadsheets/d/1bM0GEhqGjKvi1ut8233V7CcH68wr01FRT__cat_W0YQ/edit>
  - 29칸 HP 배율/점수/누적 점수/누적 HP 비율
- 점수 등급: B 6,000 / A 14,000 / S 20,000 (Trial). 피해 점수 상한 60,000.
  - <https://www.thegamer.com/zenless-zone-zero-zzz-complete-deadly-assault-guide>

`node scripts/collect-assault.ts`로 두 시트를 다시 읽어 `assault.json`을 만든다.
실행 시에는 네트워크가 필요 없다.

## 피해 공식

계산기 시트의 `강공 계산기` 공식을 그대로 쓴다.

```text
방어 계수 = 794 / (794 + max(0, 적DEF × (1 - DEF감소) × (1 - 관통률) - 관통수치))
피해 = ATK × 스킬계수 × 방어계수 × (1 + 피해증가) × 치명타계수
       × 저항계수 × 그로기계수 × 받는피해
```

- 치명타계수 = `1 + 치명타확률 × 치명타피해` (기대값)
- 저항계수 = `1 + 속저깎 - 적저항` (음수 저항은 약점)
- 그로기계수 = 기본 1.5 + 추가 그로기 배율. 예: 1.5 + 0.6 = 2.1
- 기존 전투 엔진의 `defConstant`도 1200에서 794로 바꿨다.
- 관통률/관통수치/DEF 감소를 방어 공식에 반영했다.

검증: 시트 `강공 계산기`의 입력(ATK 5449.8, 스킬 3850%, DEF 952.8,
DEF 감소 41%, 관통 36, 피해증가 198%, 치명타 100%/293.4%, 속저깎 35%,
그로기 210%)을 넣으면 **4,194,127**이 나온다. 시트 값 `4,194,127`과 같다.
테스트 `tests/assault.test.ts`가 이 값을 고정한다.

## 스킬 계수

`--skill`로 회전 전체 계수를 직접 넣거나, `--skill-move`로 캐릭터 스킬표의
한 스킬을 선택할 수 있다. 스킬표는 Nanoka 캐릭터 상세의 `damage_percentage`와
`damage_percentage_growth`를 정규화한 것이다. 65명 / 793개 스킬 / 1,215개 피해 행.

```bash
npm run assault -- --list-skills --character 0
npm run assault -- --season 53 --boss 0 --character 0 \
  --skill-move "Kitty Slash" --skill-level 12 --skill-uses 2 \
  --rotation 20 --time 180 --stun-uptime 1
```

- `--skill-level`은 1~16. 12 초과는 Mindscape Cinema 레벨이다.
- `--skill-uses`는 한 회전 안의 사용 횟수다.
- `--skill`과 `--skill-move`를 함께 쓰면 오류다.
- 여러 스킬을 섞는 회전은 각 스킬 계수를 합산해 `--skill`로 넣는다.

Nekomata `Basic Attack: Kitty Slash` Lv.12는 971.6%이며, HoYoLab/Prydwen 등
공개 표의 111.3/125.3/146.4/340.7/247.9%와 일치한다. 자세한 내용은
[SKILL_DATA](SKILL_DATA.md).

## 보스 DEF 힌트

시트 예시의 DEF 952.8은 쿠사리쿠/티폰 계열과 일치한다. Nanoka 적 상세의
Lv.70 DEF를 보스 이름에 연결해 기본값으로 쓴다. 사용자가 `--enemy-def` 또는
UI의 적 방어력을 바꾸면 그 값이 우선한다.

| 보스 이름 | Nanoka 적 | Lv.70 DEF |
| --- | --- | ---: |
| 쿠사리쿠 | Kusarikku (40010) | 952.8 |
| 쿠사리쿠(융합) | Integrated - Kusarikku (40018) | 952.8 |
| 티폰 | Typhon Challenger (30008) | 952.8 |
| 창조주 | Primordial Nightmare - "The Creator" (40000) | 476.4 |
| 베스퍼 | Discordant Solo - Vesper (40001) | 476.4 |
| 기르타 | Girtablullu (40006) | 952.8 |
| 기르타(변종) | Girtablullu - Stagnant Aberrant (40008) | 952.8 |
| 기르타(융합) | Integrated - Girtablullu (40009) | 952.8 |
| 퇴행변종(융합) | Integrated - Stagnant Aberrant (40014) | 952.8 |
| 모독자 | The Defiler (30038) | 952.8 |
| 사냥꾼 | Wandering Hunter (30041) | 1588 |
| 프리스트 | Miasma Priest (30033) | 952.8 |
| 핀드 | Miasmic Fiend - Unfathomable (30034) | 952.8 |
| 매듭 | Newborn Chain (40013) | 952.8 |
| 청소부 | Sanguine Sweeper (40002) | 476.4 |
| 레플 청소부 | Rewritten - Sanguine Sweeper (40003) | 476.4 |
| 잔불 | Phaethon of the Scorched Horizon (40004) | 952.8 |
| 잔불(융합) | Integrated - Scorched Horizon (40011) | 952.8 |
| 브랑그 | Sacrifice - Bringer (30024) | 952.8 |
| 마리오 | Twin Marionettes (30012) | 952.8 |
| 도살자 | Dead End Butcher (30007) | 952.8 |

- 이 값은 **강습전 전용 DEF가 아니라** Nanoka 적 상세의 Lv.70 DEF다.
  강습전 보스가 다른 variant면 사용자가 덮어써야 한다.
- 이름이 매핑되지 않은 보스는 시트 예시 952.8을 쓴다.
- `assault.json`에는 DEF를 저장하지 않고, 실행 시 `findBossDef`가 계산한다.

## 점수표

보스는 29칸 HP 바를 가진다. 칸마다 HP 배율과 점수가 다르다.

| 구간 | HP 배율 | 칸 수 | 칸당 점수 | 누적 점수 |
| --- | ---: | ---: | ---: | ---: |
| 1~4 | 1200 | 4 | 1000 | 4,000 |
| 5~8 | 1700 | 4 | 1200 | 8,800 |
| 9~12 | 2200 | 4 | 1800 | 16,000 |
| 13~16 | 2500 | 4 | 2400 | 25,600 |
| 17~20 | 3000 | 4 | 2600 | 36,000 |
| 21~29 | 5000 | 9 | 2700 | 60,000 |

- 총 HP 배율 합: 87,400
- 칸 HP = 보스 총 HP × 칸 HP 배율 / 87,400
- 피해가 칸 HP를 넘으면 해당 칸 점수를 전부 받고 다음 칸으로 간다.
- 마지막 칸은 남은 피해 비율만큼 점수를 부분 지급한다.
- 피해 점수는 60,000에서 상한. 기믹 점수는 별도 입력이며 합계는 60,000으로 제한한다.

## 시즌 HP

- 시즌 1~53: 보스 HP 있음. 일부 시즌은 보스 4개.
- 시즌 54~60: 원본 시트에 보스 HP가 비어 있어 제외. `empty_seasons`에 기록.
- 예: 시즌 30 창조주 248,465,059 / 시즌 53 쿠사리쿠 269,814,835,
  퇴행변종(융합) 641,690,414.

## CLI

```bash
# 시즌/보스 목록
npm run assault -- --list-seasons

# 캐릭터 스킬 목록
npm run assault -- --list-skills --character 0

# 시트 예시 값 그대로 재현
npm run assault -- --season 53 --boss 0 \
  --atk 5449.8 --crit-rate 1 --crit-dmg 2.934 --dmg-bonus 1.98 \
  --pen-flat 36 --res-pen 0.35 --def-reduction 0.41 \
  --stun-dmg-bonus 0.6 --stun-uptime 1 \
  --skill 3850 --rotation 20 --time 180

# 파티 프리셋 + 스킬표 계수
npm run assault -- --season 53 --boss 0 \
  --preset data/presets/example_party.json --character 0 \
  --skill-move "Kitty Slash" --skill-level 12 --skill-uses 2 \
  --rotation 20 --time 180 --stun-uptime 1 --json

# 파티 프리셋 + 직접 계수
npm run assault -- --season 53 --boss 0 \
  --preset data/presets/example_party.json --character 0 \
  --skill 3850 --rotation 20 --time 180 --json
```

수동 스탯 옵션(`--atk` 등)을 하나라도 주면 프리셋 대신 수동 모드로 계산한다.
수동 모드 기본값은 시트 예시값이다.

## 웹 UI

공개 정적 사이트: <https://zzz-deadly-assault-calculator-u1xdg1.freebuff.site>
서버 없이 브라우저에서 계산한다. 예시 파티와 수동 스탯 모드를 지원하고,
수동 모드에서는 65명 스킬표에서 스킬을 고를 수 있다.

로컬 Node UI: `npm run ui` → <http://localhost:3000> 상단의 **강습전 점수 예측** 패널.

- 시즌/보스 선택
- 입력 모드: 파티 프리셋 또는 수동 스탯
- 스킬 선택(캐릭터 스킬표), 스킬 레벨, 회전 내 사용 횟수, 직접 계수
- 회전 시간, 제한 시간, 그로기 비중, 이상 계수
- 적 방어력, 원소 저항, 기믹 점수
- 결과: 예상 점수/순위, 피해 점수, DPS, 총 피해, HP 바, 예상 처치 시간, 가정

## 가정과 한계

1. **스킬 계수는 캐릭터 스킬표에서 고를 수 있지만, 회전 시간은 사용자 입력**이다.
   여러 스킬을 섞는 회전은 계수를 직접 합산해야 한다.
2. **적 방어력**은 21개 보스 이름에 대해 Nanoka 적 상세 Lv.70 DEF를 자동으로 쓴다.
   매핑되지 않은 보스는 시트 예시 952.8이다. 강습전 전용 DEF가 아니므로 다르면 입력해야 한다.
3. **그로기 비중**은 0~1의 블렌드다. 실제 그로기 타임라인이 아니다.
4. **이상 피해**는 시트 공식을 쓰지만, 이상 피해 증가 보너스는 데이터셋에 없어 0이다.
   이상 계수를 입력해야 계산된다.
5. **기믹 점수**는 사용자 입력이다. 보스별 기믹 점수 규칙은 넣지 않았다.
6. **전투 모드의 행동 배율은 여전히 픽스처**다. 강습전 추정기는 행동 배율을 입력받는다.
7. 점수표와 HP는 커뮤니티 데이터마인이다. 공식 스코어식이 아니다.
8. Trial 등급 기준만 넣었다. Adversity 기준은 데이터에 있지만 UI/CLI는 Trial 기준을 쓴다.

## 관련 파일

- `scripts/collect-assault.ts`: 시트 수집/정규화
- `data/normalized/assault.json`: 시즌 HP, 점수표, 이상 계수
- `src/score/assault.ts`: 피해 → 점수 변환
- `src/sim/assault.ts`: 강습전 추정기
- `scripts/assault.ts`: CLI
- `web/index.html`, `web/app.js`: 로컬 UI 패널
- `site/index.html`, `site/app.js`, `site/data.js`: 공개 정적 사이트
- `scripts/build-site.ts`: 정적 사이트 데이터 생성
- `sites/worker.js`, `sites.manifest.json`: Sites 배포 설정
- `tests/assault.test.ts`: 시트 값/점수표 검증
- `tests/skills.test.ts`: 스킬표/계산식 검증
- `docs/SKILL_DATA.md`: 스킬 배율 출처/검증/한계

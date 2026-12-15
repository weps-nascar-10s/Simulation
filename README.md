# ZZZ 강습전 점수 계산기

공개 웹사이트: <https://zzz-deadly-assault-calculator-u1xdg1.freebuff.site>
GitHub: <https://github.com/weps-nascar-10s/Simulation>

젠레스 존 제로(ZZZ)의 3인 파티 성능과 강습전 점수를 데이터로 추정하는 독립 프로젝트다.
공개 사이트는 서버 없이 브라우저에서 계산하는 정적 앱이고, 저장소에는 CLI와 로컬 Node UI도 있다.
이 저장소는 기존 게임 유틸리티와 코드·UI·DB를 공유하지 않는다.

브랜드명은 아직 확정하지 않았다. 저장소 이름은 `Simulation`이며, 내부 패키지명은
`zzz-combat-simulator`(임시)다.

## 현재 상태 (2026-12-15, 캐릭터·엔진 수치 3.5.1, 엔진 패시브·적 상세 3.5.2)

| 영역 | 상태 |
| --- | --- |
| 데이터 수집 | Nanoka 캐릭터 67·상세(정규화 65), 엔진 상세 109, 적/보스 카드 326(정규화 283), Enka 스토어 4종, ZenlessData 엔진 템플릿 2종 |
| 정규화 데이터 | 캐릭터 65, 엔진 109(패시브 109), 디스크 세트 32, 디스크 아이템 576, 적/보스 283, 스킬 텍스트 1865, 스킬 배율 793개(1,215행), 강습전 시즌 53·점수표 29칸 |
| 스탯 계산 | 캐릭터 기본/승급/코어 + 엔진(레벨·돌파·무조건 패시브) + 디스크 + 세트 2pc |
| 적 데이터 | HP/ATK/DEF/그로기 기본값, 레벨 1~100 곡선, 원소 저항·약점, 카테고리·희귀도 |
| 프리셋 | 입력→검증→마을 스탯 스냅샷 생성, 예시 파티 JSON 포함 |
| 전투 엔진 | 타임라인, 행동, 에너지, 그로기, 이상 축적, 피해 계산, 적 레벨 스케일, 약점/저항, 전투 로그 |
| AI | 스크립트, Greedy, Beam Search |
| 실행 도구 | `scripts/sim.ts` CLI (목록 조회, 적/레벨/정책/시간 선택, JSON 출력), 로컬 웹 UI(`npm run ui`), 공개 정적 사이트 |
| 강습전 | 시즌별 보스 HP, 29칸 점수표, 피해 공식, 캐릭터 스킬표 계수, CLI/UI 점수 추정기 |
| 점수 | 전투 모드: 규칙 기반 모델 + 미검증 표시. 강습전: 커뮤니티 점수표 기반 추정 |
| 테스트 | 77개 통과 (`npm test`) |

검증된 것과 검증되지 않은 것을 코드와 문서에서 분리한다.
`검증됨`은 외부 공개 수치와 일치함을 의미하고, `모델`은 이 프로젝트의 가정이다.

## 빠른 시작

```bash
npm install
npm test                 # 77 tests
npm run typecheck

node scripts/collect-enka.ts
node scripts/collect-zenlessdata.ts
node scripts/collect-nanoka.ts
node scripts/collect-nanoka-weapons.ts
node scripts/collect-nanoka-monsters.ts
node scripts/collect-assault.ts
node scripts/build-dataset.ts
node scripts/validate-dataset.ts
node scripts/demo.ts     # 프리셋 -> 스탯 -> 실제 적 전투 -> 점수

# 시뮬레이터 CLI
node scripts/sim.ts --list enemies
node scripts/sim.ts --list characters
node scripts/sim.ts --enemy 30003 --level 60 --time 60 --policy greedy
node scripts/sim.ts --enemy Tyrfing --level 60 --policy scripted --json

# 강습전 점수 예측 CLI
npm run assault -- --list-seasons
npm run assault -- --list-skills --character 0
npm run assault -- --season 53 --boss 0 --skill-move "Kitty Slash" --skill-level 12 --skill-uses 2 --rotation 20 --time 180 --stun-uptime 1
npm run assault -- --season 53 --boss 0 --skill 3850 --rotation 20 --time 180

# 예시 프리셋으로 계산 (ATK/CRIT/피해증가/관통/그로기 효과 포함)
npm run assault -- --season 53 --boss 0 \
  --preset data/presets/example_party.json --character 0 \
  --skill 3850 --rotation 20 --time 180 --stun-uptime 1

# 시트 예시 값 재현 (수동 스탯)
npm run assault -- --season 53 --boss 0 \
  --atk 5449.8 --crit-rate 1 --crit-dmg 2.934 --dmg-bonus 1.98 \
  --pen-flat 36 --res-pen 0.35 --def-reduction 0.41 \
  --stun-dmg-bonus 0.6 --stun-uptime 1 --skill 3850 --rotation 20 --time 180

# 로컬 웹 UI (http://localhost:3000)
npm run ui

# 공개 사이트용 정적 파일 생성 (site/)
npm run build:site
```

`npm run collect`는 모든 수집기를 순서대로 실행한다. 각 수집기는 따로 실행할 수 있다.
`collect-nanoka.ts`는 약 90초가 걸린다. 이미 받은 파일은 건너뛴다(`--force`로 갱신).
모든 수집기는 사이트별로 독립적이며, 하나가 실패해도 나머지는 계속 동작한다.
접근 차단(401/403/429)을 우회하지 않는다.

## 공개 웹사이트

<https://zzz-deadly-assault-calculator-u1xdg1.freebuff.site>

- 서버 없이 브라우저에서 계산한다. 데이터는 `site/data.js`에 들어 있다.
- 예시 파티 3명과 수동 스탯 모드를 지원한다. 수동 모드에서는 65명 스킬표에서 스킬을 고를 수 있다.
- 시즌/보스, 29칸 점수표, 스킬표 계수, 보스 DEF 힌트를 포함한다.
- `npm run build:site`가 `data/normalized/`와 예시 프리셋에서 `site/data.js`를 만든다.
- 배포는 `sites.manifest.json`으로 `site/` 정적 자산과 `sites/worker.js`를 올린다.
- 로그인, 서버 저장, 사용자 계정은 없다.

## 구조

```
src/core/        ID, 스탯 단위, 출처 모델
src/domain/      정규화 레코드 타입, 텍스트 정리
src/data/        데이터셋 로더/인덱스, 엔진 패시브 파서
src/calc/        캐릭터/엔진/디스크/집계/프리셋 파이프라인
src/effects/     구조화 효과 런타임
src/combat/      전투 상태, 적 스케일, 피해, 행동, 전투 루프
src/ai/          정책 인터페이스와 탐색
src/sim/         CLI/UI 공용 시뮬레이션, 강습전 점수 추정기
src/score/       점수 규칙, 강습전 29칸 점수표 변환
scripts/         수집, 정규화, 검증, 리포트, 데모, CLI, 로컬 UI 서버
web/             로컬 웹 UI (HTML/CSS/JS, 외부 의존성 없음)
site/            공개 정적 웹사이트 (같은 UI를 서버 없이 실행)
sites/           Sites 배포용 Worker (`env.ASSETS.fetch`)
data/raw/        원본 페이로드와 수집 매니페스트
data/normalized/ 정규화 데이터, 품질 리포트
data/presets/    예시 프리셋
docs/            설계·데이터·검증 문서
```

## 데이터 출처와 한계

- Nanoka: 공개 HTML에 SSR로 포함된 JSON과 공개 정적 JSON. 텍스트·스킬·패시브·코어 레벨.
  엔진 상세 109개와 몬스터 상세 326개는 3.5.2 빌드에서 수집했다.
- Enka.Network: 공개 GitHub 스토어. 기본/성장/승급/코어 수치.
- ZenlessData(보조): W-Engine 레벨/돌파 배율.
- Prydwen, LaQoos: 스크립트 요청에 HTTP 403. 우회하지 않았고 데이터 없음.

적 데이터는 Nanoka 몬스터 상세의 기본 수치와 레벨 곡선을 그대로 쓴다.
`stat(level) = base × curve[level − 1] / ratio` 공식을 쓴다.
283개 카드가 정규화됐고, 43개 카드는 원본에 수치가 없어 남기지 않았다.
그중 29개 카드는 대표 variant ID가 `monster_info`에 없어 첫 번째 variant를 쓴다.

엔진 패시브 109개 중 37개에서 무조건 효과 190개를 추출해 전투 시작 시 적용한다.
나머지 72개는 조건부이거나 이 모델이 지원하지 않는 효과라 텍스트만 저장한다.
캐릭터 스킬 배율 793개를 Nanoka 스킬표에서 정규화했고, Nekomata 기본 공격
Lv.12 값은 HoYoLab/Prydwen 등 공개 표와 일치한다. 강습전은 이 배율을 쓴다.
전투 모드의 행동 카탈로그는 여전히 픽스처다. 전투 점수 규칙은 공식이 아니며
`verified: false`로 노출된다.
강습전 추정기는 공개 계산기 시트의 피해 공식(방어 상수 794, 관통/DEF 감소 포함)과
29칸 점수표, 시즌별 보스 HP, 캐릭터 스킬표 계수를 쓴다. 보스 DEF는 21개 이름에 대해
Nanoka 적 상세 Lv.70 값을 자동 사용하고, 나머지는 952.8이다. 회전 시간·그로기 비중·
기믹 점수는 사용자 입력이다. 시트 예시 입력은 `4,194,127`으로 재현된다.

자세한 내용: [RELEASE_READINESS](docs/RELEASE_READINESS.md), [DEADLY_ASSAULT](docs/DEADLY_ASSAULT.md),
[SKILL_DATA](docs/SKILL_DATA.md),
[DATA_SOURCES](docs/DATA_SOURCES.md), [KNOWN_LIMITATIONS](docs/KNOWN_LIMITATIONS.md),
[STAT_CALCULATION](docs/STAT_CALCULATION.md), [BOSS_DATA](docs/BOSS_DATA.md),
[TASK_PROGRESS](docs/TASK_PROGRESS.md).

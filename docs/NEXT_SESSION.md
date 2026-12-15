# NEXT_SESSION

이전 작업을 반복하지 않는다. 먼저 이 파일과 `TASK_PROGRESS.md`를 읽는다.

## 완료된 것 (이번 세션)

- 적/보스 데이터 수집·정규화: `scripts/collect-nanoka-monsters.ts` → `enemies.json` 283건.
- 적 레벨 스케일(`src/combat/enemy.ts`)과 약점/저항 피해 공식 반영.
- 미출시/테스트 캐릭터 1671, 1691을 오류가 아닌 info로 분리.
- 실행 CLI `scripts/sim.ts`, 전체 수집 러너 `scripts/collect.ts`.
- `npm run collect`, `npm run sim`, `npm run demo` 스크립트 정리.
- 강습전 계산기 시트/점수표 수집: `scripts/collect-assault.ts` → `assault.json`.
  - 시즌 53개 보스 HP 161건, 29칸 점수표, 이상 계수 7속성.
- 강습전 점수 추정기: `src/score/assault.ts`, `src/sim/assault.ts`, `scripts/assault.ts`.
  - 시트 예시 입력을 4,194,127로 재현. CLI/웹 UI에 강습전 패널 추가.
- 피해 공식 개선: 방어 상수 794, 관통률/관통수치/DEF 감소, 추가 그로기 배율,
  `anomalyMultiplier`, `stunUptime`.
- 캐릭터 스킬표 793개(1,215행) 정규화: `CharacterRecord.skillMoves`, `src/calc/skills.ts`.
  - Nekomata Kitty Slash Lv.12 111.3/125.3/146.4/340.7/247.9%를 공개 표와 대조.
  - 강습전 CLI `--list-skills`/`--skill-move`/`--skill-level`/`--skill-uses`, UI 스킬 선택.
- 테스트 73개 통과, 데이터셋 0.3.0+3.5.1, 패키지 0.3.0.
- 정적 웹사이트 `site/` 추가: 서버 없이 예시 파티/수동 스탯으로 강습전 점수 계산.
  - 공개 배포: <https://zzz-deadly-assault-calculator-u1xdg1.freebuff.site>
  - GitHub 푸시 완료: <https://github.com/weps-nascar-10s/Simulation>
  - `npm run build:site`가 `site/data.js`와 `site/style.css`를 생성.

## 즉시 할 일 (우선순위 순)

1. **스킬 회전 빌더 / 모션 시간**
   - 스킬표는 1회 사용 배율이다. 여러 스킬을 조합한 회전 계수를 자동 합산하는
     빌더를 추가한다.
   - 스킬 모션 시간/선딜/후딜 데이터를 찾아 회전 시간을 자동 추정한다.
   - 전투 모드 `FIXTURE_ACTIONS`를 스킬표 기반 `ActionDefinition`으로 바꾸는 것은
     모션/히트/에너지 데이터가 더 필요하다.

2. **강습전 보스별 입력 데이터**
   - 보스별 DEF, 약점/저항, 기믹 점수 규칙, 이상 피해 보너스.
   - 현재는 DEF 기본 952.8, 기믹 점수 수동, 이상 피해 증가 0이다.
   - 실측 강습전 기록으로 점수표와 예측 오차를 검증한다.

3. **조건부 엔진 패시브 자동화**
   - 엔진 109개 중 72개는 텍스트만 있고 자동 효과가 없다.
   - `stepBattle`에서 `on_hit`, `on_crit`, `on_switch`, `on_stun` 이벤트를 발행한다.
   - 조건부 패시브를 `EffectDefinition`으로 변환하고 지속시간/중첩을 테스트한다.

4. **적 행동/페이즈/콘텐츠 배율**
   - 현재 적 데이터는 기본 수치·레벨 곡선·저항뿐이다.
   - 적 공격, 생존, 페이즈, 콘텐츠 난이도 배율은 별도 데이터와 모델이 필요하다.
   - 그로기 지속 시간과 피해 배율의 실제 공식을 검증한다.

5. **디스크 옵션 기준표**
   - ZenlessData `FileCfg/EquipmentLevelTemplateTb.json` 등 공개 템플릿이 있다.
   - 슬롯/레어도/레벨별 주옵션 값과 부옵션 롤 값을 검증한 뒤 정규화한다.

6. **점수 규칙 검증**
   - 콘텐츠별 공개 공식/표 확보. 없으면 `verified: false` 유지.
   - 실측 기록 데이터셋 양식과 저장소 추가.

7. **UI/배포**
   - CLI는 `scripts/sim.ts`, `scripts/assault.ts`, 로컬 UI는 `scripts/serve.ts` + `web/`에 있다.
   - 공개 정적 사이트는 `site/`, Worker는 `sites/worker.js`, 배포 설정은 `sites.manifest.json`.
   - 로그인/사용자 저장은 없다. Node UI의 API 서버는 공개 배포하지 않았다.
   - 모바일 실기기·Safari/Firefox 검증은 아직 없다.
   - 패키지 버전 0.3.0, 데이터셋 0.3.0+3.5.1.

## 재개 명령

```bash
npm install
npm test
node scripts/collect-nanoka-monsters.ts
node scripts/collect-assault.ts
node scripts/build-dataset.ts
node scripts/validate-dataset.ts
node scripts/report.ts
node scripts/demo.ts
node scripts/sim.ts --enemy 10000 --level 60 --time 60 --policy greedy
node scripts/assault.ts --list-skills --character 0
node scripts/assault.ts --season 53 --boss 0 --skill-move "Kitty Slash" --skill-level 12 --skill-uses 2 --rotation 20 --time 180 --stun-uptime 1
node scripts/assault.ts --season 53 --boss 0 --atk 5449.8 --crit-rate 1 --crit-dmg 2.934 --dmg-bonus 1.98 --pen-flat 36 --res-pen 0.35 --def-reduction 0.41 --stun-dmg-bonus 0.6 --stun-uptime 1 --skill 3850 --rotation 20
npm run build:site
```

## 주의

- 새 수치를 추정으로 채우지 말 것. `confidence`/`verification_status`를 반드시 기록.
- 사이트 차단을 우회하지 말 것.
- 기존 테스트를 통과시키기 위해 공식을 바꾸지 말 것.
- 엔진 패시브·적 상세는 3.5.2 빌드, 캐릭터·엔진 수치는 3.5.1 스냅샷이다.
  버전을 섞지 말고 `sources[]`에 기록.

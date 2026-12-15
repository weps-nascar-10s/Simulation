# TASK_PROGRESS

최종 갱신: 2026-12-15. 데이터 버전 3.5.1, 엔진 패시브·적 상세 3.5.2, 데이터셋 0.3.0.

## 현재 Phase

Phase 15(공개 정적 웹사이트·GitHub 배포)까지 진행. 적 데이터 수집, 전투 CLI/UI, 강습전 점수
추정기, 793개 스킬표, 공개 웹사이트가 동작한다. 전투 모드 스킬 배율은 아직 검증하지 못해
행동 카탈로그는 픽스처다.

## 완료한 작업

### Phase 1 — 환경/기반
- 저장소 확인: 새 저장소, 기존 코드 없음(README 1개).
- 기술 스택: Node 24(타입 제거 실행), TypeScript(타입 검사), npm.
- 런타임 의존성 0, 개발 의존성 2.
- 문서 18종 생성.

### Phase 2 — 출처 조사
- Nanoka: 접근 200, SSR JSON 구조 확인, 버전 3.5.1 확인.
- Enka: 공개 GitHub 스토어 4종 + API 문서 확인. UID API는 미사용.
- Prydwen: 403 확인, 수집 안 함.
- LaQoos: 403 확인, 수집 안 함.
- ZenlessData: 엔진 템플릿 2종 확보, 필드 검증.

### Phase 3 — 수집
- `scripts/collect-nanoka.ts`: 70파일(로스터/장비/엔진/상세 67), 실패 0.
- `scripts/collect-enka.ts`: 4파일.
- `scripts/collect-zenlessdata.ts`: 2파일.
- 재시도/중단/해시/매니페스트 구현.

### Phase 4 — DB/정규화
- `data/normalized`: 캐릭터 65, 엔진 109, 세트 32, 아이템 576.
- 출처/버전 필드, 빌드 시 교차검증.
- JSON 저장(DB 미도입).

### Phase 5 — 캐릭터/장비
- 기본/성장/승급/코어 수치, 스킬 텍스트 1,865, 코어 455, 마인드스케이프 390.
- 엔진 레벨/돌파 배율, 2차 스탯.
- 세트 2pc 수치 14/32, 텍스트 32/32.

### Phase 6 — 프리셋
- 입력/검증/스냅샷/예시 파티.
- 디스크 6슬롯, 세트 집계, 4pc 텍스트 분리.

### Phase 7 — 계산
- 기초/마을/전투 분리, 기여도 추적.
- Nekomata 외부 수치 일치, 엔진 684 검증.

### Phase 8 — 검증
- 외부 수치 테스트, 승급표 교차검증, 엔진 공식 검증.
- 데이터 품질 리포트 자동 생성.

### Phase 9 — 전투
- 상태/타임라인/행동/에너지/그로기/이상/로그/종료.
- 피해 모델 v0(미검증 항 분리).

### Phase 10 — AI/점수
- 정책 3종, 빔 탐색.
- 점수 규칙 2종(모두 미검증).

### Phase 11 — 품질
- 타입 검사 통과, 56 테스트 통과.
- 중복/불일치 수정(원소 폴백, 이상 라벨, 엔진 스케일).
- 원소/시간 점수 수정: unknown 원소를 physical로 바꾸지 않음, 남은 시간 기준 점수,
  제한 시간 경계 규칙(정확히 제한 시간 = 승리, 초과 처치 = timeout).
- 원소별 이상 게이지: 혼합 파티에서 게이지를 분리하고, 발동 시 해당 원소만 초기화.
- 엔진 패시브: Nanoka 상세 109개 수집, 37개에서 무조건 효과 190개 추출,
  선택 재련의 효과를 전투 시작 시 적용. 72개는 조건부/미지원으로 텍스트만 저장.

### Phase 12 — 출시 준비 (2026-12-15)
- Nanoka 몬스터 상세 326개 수집(`collect-nanoka-monsters.ts`), 적 283건 정규화.
- 적 레벨 곡선 스케일(`src/combat/enemy.ts`), 약점/저항 피해 공식 반영.
- 미출시/테스트 캐릭터 1671, 1691을 오류가 아닌 info로 분리.
- `scripts/sim.ts` CLI, `scripts/serve.ts` + `web/` 로컬 UI, `scripts/collect.ts` 수집 러너, npm 스크립트 정리.
- 데모를 실제 적 전투로 변경(현재 Lockspring Lv.70).
- 문서·리포트 갱신, 테스트 59개 통과.

### Phase 13 — 강습전 점수 추정 (2026-12-15)
- 공개 계산기 시트에서 피해 공식 확인: 방어 상수 794, 관통/DEF 감소/속저깎/그로기 배율.
- `scripts/collect-assault.ts`: 계산기 시트와 29칸 점수표 시트를 읽어 `data/normalized/assault.json` 생성.
  - 시즌 1~53 보스 HP, 29칸 점수표(총 60,000점, HP 배율 합 87,400), 이상 속성 계수.
  - 시즌 54~60은 원본에 보스 HP가 없어 제외하고 `empty_seasons`에 기록.
- `src/score/assault.ts`: 피해를 29칸 점수로 변환, B/A/S 등급.
- `src/sim/assault.ts`: 파티 프리셋 또는 수동 스탯으로 강습전 점수 추정.
  - 피해 공식은 시트 예시 입력을 4,194,127로 재현.
  - 수동 모드: ATK/CRIT/DMG/PEN/이상 숙련/속저깎/DEF 감소/그로기 배율/원소.
- `scripts/assault.ts` CLI, `/api/assault`와 웹 UI 강습전 패널.
- 전투 엔진 피해 공식 개선: `defConstant` 1200 → 794, 관통률/관통수치 반영,
  `anomalyMultiplier`/`stunUptime`/추가 그로기 배율 지원.
- 테스트 7개 추가, 총 66개 통과. 문서·리포트 갱신.

### Phase 14 — 캐릭터 스킬표 (2026-12-15)
- Nanoka 캐릭터 상세 `skill` 파라미터 표에서 피해 배율 793개(1,215행) 정규화.
- `src/calc/skills.ts`: `{Skill:ID}` 계산식 평가, Lv.1/성장값, Lv.1~16, id/이름 검색.
- `CharacterRecord.skillMoves[]` 추가. `build-dataset.ts`가 스킬표를 생성.
- 강습전 CLI `--list-skills`, `--skill-move`, `--skill-level`, `--skill-uses` 추가.
- 웹 UI 스킬 선택/레벨/사용 횟수 추가. 선택 시 계수 자동 입력.
- Nekomata Kitty Slash Lv.12 111.3/125.3/146.4/340.7/247.9%를 HoYoLab/Prydwen 등과 대조.
- 테스트 7개 추가, 총 73개 통과. `docs/SKILL_DATA.md` 추가.

### Phase 15 — 공개 정적 웹사이트·GitHub (2026-12-15)
- `site/`: 서버 없이 브라우저에서 계산하는 정적 강습전 계산기.
  - 예시 파티 3명, 수동 스탯, 65명 스킬표, 시즌/보스 DEF 힌트, 29칸 점수표.
  - 수동 모드 시트 예시 4,194,127 / 37,747,140 / 9,313점(B) 재현.
- `scripts/build-site.ts`, `npm run build:site`: `site/data.js`와 `site/style.css` 생성.
- `sites/worker.js`, `sites.manifest.json`: Sites 정적 자산 배포.
- 공개 사이트: <https://zzz-deadly-assault-calculator-u1xdg1.freebuff.site>
- GitHub 저장: <https://github.com/weps-nascar-10s/Simulation>
- preview/production 배포 후 브라우저 확인. 콘솔 오류 0.

## 수정/생성 파일

핵심:
`src/core/{ids,stats,source}.ts`, `src/domain/{types,text}.ts`,
`src/data/dataset.ts`, `src/calc/{characterBase,engine,disc,aggregate,modifiers,preset}.ts`,
`src/effects/engine.ts`, `src/combat/{types,damage,actions,battle,enemy,fixtures}.ts`,
`src/ai/policies.ts`, `src/score/{model,assault}.ts`, `src/sim/{run,assault}.ts`, `src/domain/assault.ts`,
`src/calc/skills.ts`,
`scripts/{collect,collect-nanoka,collect-enka,collect-zenlessdata,collect-nanoka-weapons,collect-nanoka-monsters,collect-assault,build-dataset,validate-dataset,build-site,report,demo,sim,assault,serve}.ts`,
`site/{index.html,app.js,data.js,style.css}`, `sites/worker.js`, `sites.manifest.json`,
`tests/*.test.ts`, `docs/*.md`, `data/presets/example_party.json`.

## 실행한 테스트

- `npm test`: 73/73 통과.
- `npm run typecheck`: 통과.
- `node scripts/build-dataset.ts`: 캐릭터 65, 엔진 109, 세트 32, 아이템 576, 적 283, 스킬 793, 강습전 시즌 53·점수표 29칸.
- `node scripts/validate-dataset.ts`: error 0, warning 0, info 3 (빈 미래 시즌·스킬 수 포함).
- `node scripts/demo.ts`: Lockspring Lv.70 전투 승리(약 25초), 물리 약점 피해 로그 확인.
- `node scripts/sim.ts`: 적 목록, 실제 적 전투, JSON 출력 확인.
- `node scripts/assault.ts`: 시트 예시 4,194,127 재현, 점수 9,313(순위 B) 확인.
  스킬 목록/Kitty Slash Lv.12 × 2(1,943.2%) 확인.
- 웹 UI: Chromium에서 스킬 선택→계수 자동 입력→점수 렌더, 수동 모드 확인.
- 공개 사이트: preview/production 배포 후 Chromium에서 로드, 수동 모드 4,194,127→9,313(B), 콘솔 오류 0 확인.

## 실패/미완료

- Prydwen/LaQoos 403 → 데이터 없음.
- 미출시/테스트 캐릭터 2명(1671, 1691)은 로스터에서 제외(의도된 처리).
- 조건부 엔진 패시브 72개 자동 미적용(이벤트 훅 없음).
- 엔진 재련은 무조건 효과에만 적용된다.
- 전투 모드 행동 카탈로그는 픽스처다. 강습전은 캐릭터 스킬표 793개를 쓴다.
- 강습전 회전 시간과 여러 스킬 조합은 사용자 입력이다. 스킬 모션 시간 데이터가 없다.
- 적 행동/페이즈/콘텐츠 난이도 배율 없음.
- 디스크 옵션 표 없음.
- 공식 점수 없음. 강습전은 커뮤니티 점수표와 사용자 입력 기믹 점수를 쓴다.
- 강습전 적 DEF 기본 952.8, 그로기 비중 블렌드, 이상 피해 증가 0은 입력/가정이다.
- 공개 정적 사이트는 배포 완료. Node UI의 API 서버는 로컬 전용. 인증/서버 저장 없음.
- 모바일 실기기·Safari/Firefox와 성능 테스트는 없음.

## 다음 작업

`docs/NEXT_SESSION.md` 참고.

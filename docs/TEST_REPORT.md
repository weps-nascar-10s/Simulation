# TEST_REPORT

실행: 2026-12-15. 명령: `npm test` (Node 24 내장 러너, TypeScript 타입 제거 실행).

## 결과

```
tests 73
pass 73
fail 0
```

`npm run typecheck` 통과.

## 파일별

| 파일 | 개수 | 검사 내용 |
| --- | --- | --- |
| `tests/stat-verification.test.ts` | 4 | Nekomata Lv.60 공개 수치, 코어 F, Nanoka-Enka 승급표 65명, 범위 검증 |
| `tests/engine.test.ts` | 4 | Steel Cushion 684/24%, Street Superstar 594, 저레벨 템플릿, 돌파 유도 |
| `tests/data.test.ts` | 9 | ID 규칙/유일성, 출처 존재, 수치 범위, 디스크 참조, 매니페스트, 적 데이터 출처·곡선·저항, 엔진 패시브 출처 |
| `tests/preset.test.ts` | 8 | 기본 스탯, 엔진 ATK, ATK% 기준, 고정 수치, 2pc, 4pc 텍스트, 재련 선택, 조건부 미적용, 잘못된 입력 |
| `tests/effects.test.ts` | 5 | 조건, 중첩, 만료, 전투 스탯, 비스탯 대상 |
| `tests/engine-passive.test.ts` | 4 | 무조건 효과 추출, 원소 한정, 5단계, 텍스트 없음 |
| `tests/combat.test.ts` | 19 | 시작, 기본 공격, 에너지 부족, 그로기, 버프 피해, 승리/점수, 시간 초과, 교대, 엔진 패시브 피해, 수동 전투 효과 |
| `tests/ai-score.test.ts` | 4 | Greedy, Beam, 스크립트 전투, Greedy ≥ 기본공격 |
| `tests/enemy.test.ts` | 3 | 적 레벨 곡선 스케일, 실제 적 전투 생성, 약점/저항 피해 배율 |
| `tests/assault.test.ts` | 8 | 29칸 점수표, 누적 바/상한, B/A/S 등급, 보스 DEF 힌트, DEF 오버라이드, 시트 예시 4,194,127 재현, 프리셋 추정, 잘못된 입력 |
| `tests/skills.test.ts` | 5 | Nekomata 기본 공격 5행/Lv.12 971.6%, 레벨 범위/Lv.16, 다중 파라미터 수식 평가, id/이름 검색, 65명 고유 id |

## 외부 검증

- HP 7560, ATK 835.6, DEF 587.58: HoneyHunterWorld 공개 표와 비교(허용 오차 1).
- ATK 910, CRIT 19.4%: Prydwen/Mobalytics 공개 표와 비교.
- 승급표: Nanoka와 Enka 두 소스 65명 전원 일치.
- 엔진: Enka 문서의 684 계산 예시와 일치.
- 엔진 패시브: Steel Cushion R1 Physical DMG +20%가 물리 피해만 1.2배로 올리고
  전기 피해는 바꾸지 않는 것을 전투 테스트로 확인.
- 강습전 계산기: 공개 시트의 입력값과 결과 `4,194,127`을 그대로 재현.
  방어 계수 0.6014, 치명타 계수 3.934, 저항 계수 1.35, 그로기 계수 2.1 확인.
- 강습전 점수표: 29칸 합계 60,000, HP 배율 합계 87,400, 반피해 시 20칸/36,000~38,600점,
  Trial 등급 6,000/14,000/20,000 확인.
- 캐릭터 스킬표: Nekomata Kitty Slash Lv.12 111.3/125.3/146.4/340.7/247.9%가
  HoYoLab, Nanoka, GachaFans, ZenlessDB, HoneyHunter, Fandom, Gachabase, Prydwen과 일치.
  Lv.16 131.7% 및 총 1,148.8%도 공개 표와 일치.
- 보스 DEF 힌트: 쿠사리쿠 952.8, 창조주 476.4, 사냥꾼 1588을 Nanoka 적 상세 Lv.70
  스케일로 확인. 시트 예시 952.8은 쿠사리쿠와 일치.

## 실행한 다른 검사

- `node scripts/build-dataset.ts`: 캐릭터 65, 엔진 109(패시브 109), 세트 32, 아이템 576, 적 283, 스킬 793(1,215행), 강습전 시즌 53·점수표 29칸 생성.
- `node scripts/validate-dataset.ts`: error 0, warning 0, info 3 (빈 미래 시즌·스킬 수 포함).
- `node scripts/demo.ts`: 실제 적(Lockspring Lv.70) 전투와 점수 파이프라인 1회 실행.
- `node scripts/assault.ts`: 시즌/보스 목록, 스킬 목록, 스킬 선택(Kitty Slash Lv.12 × 2),
  수동 스탯 시트 예시 재현, 프리셋 모드, JSON 출력 확인.
- `node scripts/sim.ts`: 적/캐릭터/엔진 목록, 실제 적 전투, JSON 출력 확인.
- `npm run ui`: 로컬 서버를 띄우고 Chromium에서 강습전 스킬 선택→계수 자동 입력→
  점수 렌더, 수동 모드, 전투 설정을 확인했다. API 오류(잘못된 프리셋 경로)는 400으로
  거부되는 것을 확인했다.
- `npm run build:site`: `site/data.js`(53시즌·29칸·예시 파티 3명·스킬표 65명)와 `site/style.css` 생성.
- 공개 정적 사이트(preview/production): Chromium에서 로드, 콘솔 오류 0, 시즌 53개·
  스킬 10개 확인. 수동 모드 시트 예시 입력으로 4,194,127 / 37,747,140 / 9,313점(B) 재현.
  잘못된 회전 시간은 오류 메시지와 함께 결과를 숨김.

## 검사하지 못한 것

- 로컬 웹 UI와 공개 정적 사이트는 Chromium에서만 확인했다. 모바일 실기기·Safari/Firefox는 확인하지 않았다.
- 실제 게임 클라이언트와의 비교 없음. 스킬 배율은 공개 표와 교차 확인했지만,
  방어 공식/그로기 배율은 시트 예시와만 비교했다.
- 적 기본 수치·레벨 곡선·저항은 테스트했지만 적 행동/페이즈/콘텐츠 배율은 테스트할 데이터가 없다.
- 전투 모드 스킬 배율이 픽스처라 실제 콘텐츠 피해량을 재현하지 못했다.
- 강습전 추정기는 스킬표 계수를 쓸 수 있지만, 회전 시간과 여러 스킬 조합은 사용자 입력이다.
  스킬 793개 전체를 외부 표와 일일이 대조하지는 않았다.
- 강습전 점수표는 커뮤니티 데이터마인이며 공식 클라이언트 값과 비교하지 못했다.
- 성능 테스트 없음(빔 탐색 비용 측정 전).

## 테스트를 조작하지 않았다

계산 결과에 맞추기 위해 공식을 바꾸지 않았다. 불일치가 있으면 원인을 문서화하고
허용 오차를 근거와 함께 두었다(예: 반올림 0.6).

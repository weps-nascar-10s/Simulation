# DATA_QUALITY_REPORT

생성: `node scripts/validate-dataset.ts` → `data/normalized/data_quality.json`.
2026-12-15 실행 결과: `validate-dataset.ts` error 0, warning 0, info 3.
빌드 교차검증 결과(`validation_report.json`)는 error 0, warning 1(적 카드 40019), info 6.
테스트 73개 통과. 엔진 패시브 수집 결과는 `reports/engine_passives.json`에 있다.

## 교차 검증

### 1. 승급표 (Nanoka vs Enka)

Nanoka `level` 표의 hp/atk/def 보너스를 Enka `PromotionProps`와 캐릭터 65명
전원에 대해 비교했다. 불일치 0건.
`tests/stat-verification.test.ts`가 이 비교를 자동 실행한다.

### 2. Lv.60 기본 스탯 (외부 공개 수치)

Nekomata, 코어 0:
- HP 7560 (일치, 오차 0)
- ATK 835 (공개 835.6, 오차 0.6 → 반올림)
- DEF 587 (공개 587.58, 오차 0.58 → 반올림)
- Impact 92, CRIT 5%, CRIT DMG 50%, Anomaly Mastery 97, Proficiency 96,
  PEN 0%, Energy Regen 1.2 (모두 일치)

코어 F:
- ATK 910 (공개 910.6, 표시값 910)
- CRIT Rate 19.4% (일치)

### 3. 엔진 (Nanoka vs Enka + ZenlessData)

- Steel Cushion Lv.60: 46 × (1 + 94090/10000 + 44610/10000) = 684.02 → 684.
  Nanoka 표시 684와 일치.
- Street Superstar: 594.8 → 594 (Nanoka 594).
- CRIT Rate 2차 스탯: 960 × 2.5 = 2400 (24%), 공개 표시와 일치.

## 충돌 및 처리

### Anomaly Mastery / Proficiency 라벨

같은 원본 값(31201=96, 31401=97)에 대해 사이트마다 라벨이 다르다.

- Mastery 97 / Proficiency 96: Prydwen, Mobalytics, Gachabase, Nanoka UI, zzz.gg
- Mastery 96 / Proficiency 97: Game8, Theria, ZenlessLab

Nanoka의 속성 이름표에서 31201 = "Anomaly Proficiency", 31401 = "Anomaly Mastery"임을
확인해 이 매핑을 채택했다. 원본 값은 그대로 보존하므로 라벨을 바꾸려면
`src/core/stats.ts`의 `PROP_IDS`만 수정하면 된다.

### 미출시/테스트 캐릭터 2명

Nanoka 3.5.1에 1671, 1691 항목이 있으나 내부 이름(`Avatar_*`, `(Test1)`)만 있고
Enka 수치도 없다. 플레이 가능한 캐릭터로 보지 않고 제외했다. 빌드 기록에는
`nanoka_placeholder_character` info 2건으로 남는다.

### 반올림

게임은 성장값을 더한 뒤 표시 단계에서 반올림한다. 이 프로젝트는
`floor(growth × (level-1) / 10000)` 후 합산한다. 공개 표시값과 최대 0.6 차이가 난다.
테스트는 허용 오차 1을 쓴다. 정확한 내부 반올림 규칙은 미확인이다.

## 누락

- 엔진 패시브 텍스트: 109/109 확보(Nanoka 상세, 3.5.2 빌드). 37개 엔진에서
  무조건 효과 190개(재련 5단계 합계)를 추출했다. 72개는 조건부/미지원이라
  자동 적용하지 않는다.
- 엔진 재련: 5단계 텍스트가 있으며, 선택 재련의 무조건 효과만 적용한다.
- 스킬 배율: Nanoka 스킬표에서 793개(1,215행) 정규화. Nekomata Lv.12 값을
  HoYoLab/Prydwen 등과 대조했다. 전투 모드 행동 카탈로그는 여전히 픽스처다.
- 적/보스: Nanoka 3.5.2 상세에서 283건 정규화. 카드 326개 중 42개는 `monster_info`가
  없고 1개(40019)는 수치가 없어 제외했다. 29개는 첫 variant를 쓴다.
  적 행동/페이즈/콘텐츠 난이도 배율은 없다.
- 디스크 옵션 표: 없음.
- 강습전: 시즌 53개 보스 HP 171건, 29칸 점수표, 이상 계수 7속성을 `assault.json`에 넣었다.
  스킬 계수는 캐릭터 스킬표에서 선택할 수 있고, 회전 시간은 사용자 입력이다.
  보스별 DEF/기믹 점수는 자동 데이터가 없다.
  시즌 54~60은 원본에 보스 HP가 없어 제외했다.

## 자동 검사 항목

`validate-dataset.ts`가 검사하는 것:
- 중복/비정규 ID
- 이름 중복 경고
- 출처 누락
- 기본 공격력/성장 누락
- 승급 6행, 코어 7행
- 원소 정규화 실패
- 엔진 기본 공격력 순서
- 디스크 세트 텍스트/참조 무결성
- 적 ID 중복, synthetic 금지, 출처, 기본 수치, 레벨 1 기준, 곡선 유효성,
  저항 범위(-1~1), 약점 목록과 음수 저항 일치
- 효과 데이터 부재 안내
- 강습전 29칸 점수표 합계(60,000), HP 배율 합계(87,400), 누적 점수/HP 순서,
  시즌 중복/빈 시즌/보스 HP 유효성
- 캐릭터 스킬 이동 793개: 고유 id, Lv.1 배율 > 0, 성장 >= 0, maxLevel 16, hit 존재

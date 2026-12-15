# DATA_SOURCES

조사 시각: 2026-12-11. 게임 데이터 버전: 3.5.1 (Nanoka 페이지 기준).

정책: 공개 접근만 사용한다. 인증·CAPTCHA·요청 제한을 우회하지 않는다.
수집기는 고정 User-Agent, 1.2초 간격, 최대 2회 재시도를 쓴다.
401/403/429를 받으면 중단하고 기록한다.

## 1. Nanoka — zzz.nanoka.cc

- 접근: HTTP 200. SvelteKit SSR. 데이터가 `<script type="application/json">`에 포함됨.
- 구조: 각 스크립트는 `{status, body:"<json string>"}`. `body`를 파싱하면 데이터.
- 수집: `scripts/collect-nanoka.ts`. HTML 전체를 저장하지 않고 페이로드만 저장.
- 범위:
  - `/character`: 67명 로스터(이름 en/ko/zh/ja, 랭크, 속성 코드, 캠프 코드)
  - `/character/{id}`: 레벨별 승급표, 승급 보너스, 스킬 5종 텍스트/파라미터 표,
    코어/추가 능력, 마인드스케이프 6개, 잠재(코어) 레벨, 추천 디스크
    - 스킬 파라미터 표의 `damage_percentage`/`damage_percentage_growth`를
      피해 배율로 정규화했다(793개 스킬, 1,215개 피해 행).
  - `/equipment`: 디스크 세트 32종, 2pc/4pc 텍스트(4개 언어)
  - `/weapon`: 엔진 109종, 최대 레벨 기본 공격력, 2차 스탯 이름
  - `/weapon/{id}`: 엔진 상세. `talents`에 재련 1~5단계 패시브 이름/설명이 있다.
    2026-12-13에 정적 JSON 109개를 수집했다(빌드 `3.5.2+21242081`).
  - `/monster`: 몬스터 카드 326개(이름 en/ko/zh/ja, 희귀도, 카테고리, 설명)
  - `/monster/{id}`: 카드별 대표 `monster_info`. 기본 HP/ATK/DEF/그로기, 레벨 곡선,
    원소별 피해 저항, 속성/태그. 2026-12-15에 정적 JSON 326개를 수집했다(빌드 `3.5.2+21242081`).
  - `/bangboo`: 뱅부 페이지 존재(이번 범위 아님)
- 갱신: 페이지에 `static.nanoka.cc/zzz/3.5.1` 버전 문자열이 노출됨. 버전별 스냅샷 저장.
- 재사용: robots.txt에 Cloudflare Content Signals가 있음. 검색/AI 학습 신호와 별개로
  이 프로젝트는 비상업적 데이터 연구 목적으로 공개 페이지를 읽는다.
- 자동 수집: 가능. 67페이지 약 90초.
- 한계: 적/보스 상세는 기본 수치·레벨 곡선·저항만 있고 행동/페이즈/콘텐츠 배율은 없다.
  엔진 패시브와 적 상세는 3.5.2 빌드에서 확보했지만, 캐릭터·엔진 수치는 3.5.1 스냅샷이다.
  UI 표시값과 원본 코드가 섞여 있음.

## 2. Enka.Network — enka.network

- 접근: 웹 UI는 Cloudflare 뒤에 있으나, 공개 GitHub 저장소는 접근 가능.
- 공개 API: `https://enka.network/api/zzz/{uid}/` (플레이어 UID 필요, 샘플 UID 404).
  이 프로젝트는 UID가 없어 프로필 API를 사용하지 않는다.
- 공개 데이터 파일 (`EnkaNetwork/API-docs/store/zzz/`):
  - `avatars.json` 65명: BaseProps, GrowthProps, PromotionProps, CoreEnhancementProps
  - `weapons.json` 106종: Lv.0 기본 공격력, 2차 스탯 원본 값, 희귀도
  - `equipments.json`: 디스크 아이템 576개, 세트 32종의 2pc 수치
  - `property.json`: 속성 ID 이름/표기
  - `docs/zzz/api.md`: 공식 계산식(성장/승급/코어/엔진/디스크)
- 수집: `scripts/collect-enka.ts`. 파일별 SHA-256 기록.
- 갱신: GitHub master 브랜치. 수집 시각과 해시를 매니페스트에 저장.
- 재사용: 공개 저장소, 출처 표기.
- 자동 수집: 가능.
- 한계: 3.5.1 신규 캐릭터 2명(1671, 1691) 없음. Enka에는 엔진 패시브 텍스트가
  없어 Nanoka 상세에서 보완했다.

## 3. Prydwen — prydwen.gg

- 접근: `https://www.prydwen.gg/zenless/` → HTTP 403 (scripted request).
- robots.txt: Googlebot/Bingbot 외 규칙. `/api/` 차단.
- 데이터 범위(공개 문서 기준): 캐릭터 빌드, 스탯, 팀, 콘텐츠 평가, 보스 가이드.
- 수집: **없음**. 차단을 우회하지 않았다. 브라우저 자동화로 우회하는 것도 하지 않았다.
- 대안: 동일 수치를 Enka/Nanoka에서 확보. Prydwen은 교차검증 참고 URL로만 기록.
- 자동 수집: 현재 불가(403). 사이트 정책 변경 시 재시도 가능.

## 4. LaQoos — laqoos.com

- 접근: 루트 301 → `www.laqoos.com` 403.
- robots.txt: `User-agent: * / Allow: /`, sitemap 공개. 그러나 실제 응답은 403.
- 데이터 범위(공개 설명 기준): 빌드, 랭킹, 통계.
- 수집: **없음**. 서버가 거부하므로 우회하지 않았다.
- 자동 수집: 불가. 정책/차단 해제 시 재시도.

## 5. 보조 출처 — ZenlessData

- `git.mero.moe/dimbreath/ZenlessData` 공개 게임 파일 미러.
- 사용 파일: `WeaponLevelTemplateTb.json`, `WeaponStarTemplateTb.json`.
- 목적: W-Engine 레벨/돌파 배율. 필드명이 난독화되어 있어 Enka 문서의 예시값
  (94090 / 44610 / 15000)으로 필드를 검증한 뒤 사용한다. 검증 실패 시 데이터셋 빌드가
  오류를 기록한다.

## 6. Nanoka W-Engine 상세 (추가 수집)

- 페이지: `https://zzz.nanoka.cc/weapon/{id}`. 정적 JSON은
  `https://static.nanoka.cc/zzz/<build>/en/weapon/{id}.json`.
- 수집: `scripts/collect-nanoka-weapons.ts`. 109개 파일, 실패 0.
- 저장: `data/raw/nanoka/weapon_details/<version>/<id>.json`,
  매니페스트: `data/raw/nanoka/weapon_details/manifest.json`.
- 파서: `src/data/enginePassive.ts`. 무조건 한 문장만 구조화하고, 조건부 문장은
  텍스트로만 남긴다. 결과: 37개 엔진에 자동 효과, 72개는 텍스트만.
- 버전: 패시브 텍스트는 3.5.2 빌드, 엔진 수치와 다른 데이터는 3.5.1 스냅샷.
  이 차이는 `EngineRecord.sources`에 기록한다.

## 7. Nanoka 몬스터 상세 (추가 수집)

- 페이지: `https://zzz.nanoka.cc/monster`. 정적 JSON은
  `https://static.nanoka.cc/zzz/<build>/en/monster/{id}.json`와 `monster.json`.
- 수집: `scripts/collect-nanoka-monsters.ts`. 카드 326개 수집, 실패 0.
- 저장: `data/raw/nanoka/monster_details/<version>/<id>.json`,
  `monster_list.json`, 매니페스트: `data/raw/nanoka/monster_details/manifest.json`.
- 정규화: `scripts/build-dataset.ts` → `data/normalized/enemies.json` 283건.
  카드의 대표 `monster_id` variant만 사용한다.
- 레벨 스케일: Nanoka 프런트엔드 공식과 동일하게
  `stat(level) = base × curve[level − 1] / ratio`를 쓴다.
- 제외: `monster_info`가 빈 카드 42개, 수치가 빈 카드 40019 1개.
- 대체: 대표 variant가 없어 첫 variant를 쓴 카드 29개(매니페스트와 빌드 info에 수 기록).
- 버전: 3.5.2 빌드. 기존 캐릭터/엔진 수치(3.5.1)와 차이를 `sources[]`에 기록한다.

## 8. 강습전 계산기/점수표 시트 (추가 수집)

- 계산기 시트: `https://docs.google.com/spreadsheets/d/135f_Nq_LW8QUEg1e6pE1JFWPEICoqaf0GOgZPBuanKw/htmlview`
  - `강공 계산기`, `명파 계산기`, `단조 계산기`: 피해 공식과 예시 값.
  - `이상 계산기`: 이상 피해 공식.
  - `시즌별강습HP`: 시즌 1~60 보스 HP. 53개 시즌에 값이 있고 54~60은 비어 있다.
  - `이상계수 도출용 시트`: 속성/혼돈 계수.
- 점수표 시트: `https://docs.google.com/spreadsheets/d/1bM0GEhqGjKvi1ut8233V7CcH68wr01FRT__cat_W0YQ/edit`
  - 29칸 HP 배율, 칸당 점수, 누적 점수/HP 비율.
- 수집: `scripts/collect-assault.ts`. Google Sheets의 공개 CSV 내보내기를 사용한다.
  로그인/인증이 필요 없다.
- 정규화: `data/normalized/assault.json`. 시즌 HP 161건(53시즌), 점수표 29칸,
  이상 계수 7속성. `sources`에 시트 URL과 수집 시각을 기록한다.
- 검증: 시트 `강공 계산기`의 예시 입력을 계산기로 재현해 `4,194,127`을 얻는다.
- 한계: 커뮤니티 데이터마인/계산기다. 공식 클라이언트 값이나 공식 스코어식이 아니다.
  시트는 스킬 계수를 직접 입력하지만, 이 프로젝트는 Nanoka 스킬표에서 선택할 수 있다.
  회전 시간은 여전히 사용자 입력이다.

## 9. 스킬 배율 교차검증

Nanoka 스킬표의 필드 의미를 다음 공개 표와 대조했다. Nekomata
`Basic Attack: Kitty Slash` Lv.12의 111.3/125.3/146.4/340.7/247.9%가 모두 일치한다.

- HoYoLab HoYoWiki: <https://wiki.hoyolab.com/pc/zzz/entry/21>
- Nanoka: <https://zzz.nanoka.cc/character/1021>
- GachaFans: <https://gachafans.com/zzz/characters/nekomata>
- ZenlessDB: <https://zenlessdb.com/character/nekomata/skills>
- Honey Hunter World: <https://zzz.honeyhunterworld.com/1021-char?lang=EN>
- Fandom: <https://zenless-zone-zero.fandom.com/wiki/Kitty_Slash>
- Gachabase: <https://zzz.gachabase.net/diff/agents/1021/nekomata>
- Prydwen: <https://d2ankz0m1a0dsp.cloudfront.net/zenless/characters/nekomata>

Lv.16(131.7%)도 공개 표와 일치한다. 전체 793개를 개별 대조하지는 않았으므로
`docs/SKILL_DATA.md`에 범위와 한계를 기록했다.

## 사이트별 범위 차이

| 항목 | Nanoka | Enka | Prydwen | LaQoos |
| --- | --- | --- | --- | --- |
| 캐릭터 기본 수치 | 부분(승급표) | 전체 | 표시 | 차단 |
| 스킬 텍스트 | 전체 | 없음 | 가이드 | 차단 |
| 스킬 배율 | 793개(파라미터 표) | 없음 | 표시 | 차단 |
| 엔진 수치 | 최대값 | Lv.0+2차 | 표시 | 차단 |
| 디스크 세트 텍스트 | 전체 | 수치만 | 표시 | 차단 |
| 적/보스 | 수치·레벨 곡선·저항(3.5.2) | 없음 | 가이드 | 차단 |
| 점수 | 없음 | 없음 | 콘텐츠 평가 | 차단 |

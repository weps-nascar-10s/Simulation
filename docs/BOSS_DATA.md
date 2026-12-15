# BOSS_DATA

## 현재 상태

적/보스 데이터 283건이 있다. 출처는 Nanoka 몬스터 목록(3.5.2 빌드)과 카드별 상세
`en/monster/<id>.json`이다.

- 원본 카드: 326개
- 정규화: 283개
- 제외: 42개(`monster_info` 없음), 1개(40019, 수치 없음)
- 대표 variant 대체: 29개(대표 `monster_id`가 `monster_info`에 없어 첫 variant 사용)

원본 카드에는 같은 몬스터의 여러 variant가 들어 있다. 이 프로젝트는 카드의 대표
`monster_id` variant 하나만 사용한다. variant별 차이는 아직 모델링하지 않는다.

## 스키마 (`EnemyRecord`)

```
id, gameId, variantId
name, names(en/ko/zh/ja), rarity, category, kind, tags[]
weakness[]                      // 음수 저항을 가진 원소
level                           // 기본 수치가 저장된 레벨(1)
baseHp, baseAtk, baseDef, baseDaze
resistance                      // 원소별 피해 저항(소수). 음수는 약점
curves: { hp, attack, defence, stun }  // { values[], ratio }
sources[], synthetic: false
```

`stun` 곡선은 그로기 최대치(daze max)에 쓴다. 원본 `stats.stun`과 `curves.stun`이다.

## 레벨 스케일

Nanoka 프런트엔드가 쓰는 공식과 같다.

```
stat(level) = base × curve[min(level - 1, len - 1)] / ratio
```

이 프로젝트는 범위를 벗어난 레벨을 조용히 고정하지 않고 오류로 거부한다.
지원 범위는 원본 곡선 길이에 따른다(현재 카드 대부분 1~100).

예시:
- Tyrfing(10000): Lv.1 HP 1123, DEF 36, Daze 600 → Lv.60 HP 51703, DEF 572, Daze 942
- Lockspring(30003): Lv.1 HP 26845, ATK 144, DEF 60, Daze 7760
  → Lv.70 HP 1451241, DEF 953, Daze 12959
- Lockspring 저항: physical -0.2, electric -0.2, ether +0.2

## 저항과 약점

원본 `*_damage_res` 값은 1/10000 단위다. `-2000`은 `-0.2`, 즉 20% 약점이다.
피해 공식은 `1 − (RES − resPen)`이며, 저항이 음수이면 배율이 1.0을 넘는다.
기존 테스트 픽스처처럼 양수 저항은 피해를 줄인다.

원본 `element` 맵에 약점 표시(1)가 있어도 `*_damage_res`가 0인 카드가 4개 있다
(예: Ulidim 30053). 이 카드는 약점 피해 보너스를 주지 않는다. 원본 저항 값을
그대로 쓰고, 약점 목록은 음수 저항에서만 만든다. 임의로 -0.2를 넣지 않는다.

## 테스트 픽스처

`src/combat/fixtures.ts`의 `SYNTHETIC_DUMMY`, `SYNTHETIC_BOSS`는 테스트용이며
`data/normalized/enemies.json`에 들어가지 않는다. `synthetic: true` 레코드는
데이터셋 검증에서 오류로 거부한다.

## 강습전 보스 HP

강습전은 Nanoka 적 레코드의 HP와 별도로 시즌별 HP 표를 쓴다.
`data/normalized/assault.json`에 시즌 1~53 보스 HP가 있다(예: 시즌 30 창조주
248,465,059, 시즌 53 쿠사리쿠 269,814,835, 퇴행변종(융합) 641,690,414).
같은 이름의 Nanoka 적 카드가 있더라도 강습전 HP는 콘텐츠 배율이 적용된 값이므로
Nanoka의 레벨 70 HP를 그대로 쓰지 않는다. 자세한 내용은 `docs/DEADLY_ASSAULT.md`.

## 아직 없는 것

- 강습전 보스별 DEF/기믹 점수/페이즈 (현재 DEF 기본 952.8, 기믹 점수는 사용자 입력)
- 적 공격/행동/스킬과 캐릭터 생존
- 페이즈 전환, 그로기 외 상태 이상
- 콘텐츠별 난이도/HP 배율
- variant 조합(예: Twin Marionettes 두 개체)
- 적 ATK는 저장하지만 전투에서는 쓰지 않는다.

## 다음 수집 대상

1. 적 행동/페이즈/콘텐츠 배율(공개 데이터 테이블, 필드 검증 후).
2. 그로기 지속 시간과 배율의 실제 공식.
3. 실측 전투 기록으로 적 수치와 피해 모델을 검증.

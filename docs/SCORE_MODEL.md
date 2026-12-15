# SCORE_MODEL

## 확인된 사실

- ZZZ 콘텐츠마다 점수 방식이 다르다. 시유 디펜스는 클리어 시간/등급, 데들리 어썰트는
  피해 기반 점수와 콘텐츠 배율을 쓴다.
- 프로젝트 지시서의 **1~65,000 범위는 어떤 공개 출처에서도 확인하지 못했다.**
  따라서 이 범위를 공식값으로 취급하지 않는다.

## 구조

```
ScoreRule {
  id, name,
  kind: 'damage' | 'time',
  maxScore,
  damagePerPoint,
  clearScore,
  timeBonusPerSecond,
  verified: false,
  source,
  notes
}
```

`scoreBattle(result, rule)` → `ScoreResult`:
- `score` (0 ~ maxScore)
- `breakdown[]`
- `verified`
- `notes`

시간형 점수는 `clearScore + max(0, timeLimit − time) × timeBonusPerSecond`다.
`time`은 사용 시간이므로 남은 시간을 다시 계산한다. 클리어하지 못하면 보너스는 0이다.

점수 계산은 전투 엔진과 분리되어 있어 규칙만 교체하면 된다.

## 현재 규칙 (모두 미검증)

| ID | 방식 | max | 상태 |
| --- | --- | --- | --- |
| `model.damage.v0` | 총 피해 / 1000 | 65,000 | placeholder |
| `model.time.v0` | 클리어 + 남은 시간 보너스 | 20,000 | placeholder |

데모(Lockspring Lv.70, 120초 제한)는 약 25초에 승리했다. 시간 점수는 클리어 15,000 +
남은 시간 × 100이다. 이는 모델이지 게임 점수가 아니며, 데모 결과는 실행 시점에 따라
달라질 수 있다. 정확히 제한 시간에 처치하면 남은 시간은 0이므로 보너스도 0이다.
제한 시간을 넘긴 처치는 `timeout`이라 클리어 점수가 없다.

## 강습전 점수 (구현됨, 커뮤니티 점수표)

전투 모드의 `ScoreRule`과 별도로 `src/score/assault.ts`가 강습전 피해 점수를 계산한다.

- 보스는 29칸 HP 바. 칸마다 HP 배율과 점수가 다르다.
- 총 피해 점수 60,000점: 1000×4, 1200×4, 1800×4, 2400×4, 2600×4, 2700×9.
- HP 배율 합 87,400. 칸 HP = 보스 HP × 배율 / 87,400.
- 피해가 칸 HP를 넘으면 점수를 받고 다음 칸으로 간다. 마지막 칸은 비율 지급.
- Trial 등급: B 6,000 / A 14,000 / S 20,000.
- 기믹 점수는 사용자 입력이며 합계는 60,000으로 제한한다.

출처는 공개 계산기/점수표 시트다. 공식 스코어식이 아니므로 `docs/DEADLY_ASSAULT.md`에
가정과 한계를 기록했다. `assault.json`의 29칸 표를 테스트로 고정했다.

## 실제 규칙을 넣는 방법

1. 콘텐츠별 공식/표를 출처와 함께 확보한다.
2. `ScoreRule`을 추가하고 `verified: true`, `source`에 URL을 넣는다.
3. 필요하면 `kind`를 확장한다(예: `phase`, `survival`).
4. 실측 기록 데이터셋을 만들어 예측 오차를 계산한다.

## 검증 데이터셋 (미구축)

필요한 필드:
- 콘텐츠 ID/버전
- 파티 구성(캐릭터/엔진/디스크)
- 실제 점수, 클리어 시간, 투자 금액
- 출처(스크린샷/영상/사용자 제공)

현재 없음. 다음 단계에서 수집 양식을 정하고 `BattleRecords`에 저장한다.

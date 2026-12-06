-- V76 — 참여 상태 쉬는 중(PAUSED)을 없앤다. 남은 PAUSED 행을 완료(COMPLETED) 또는 참여 중(ACTIVE)으로 바꾼다 (specs/study-participant/spec.md)
-- PAUSED 로 바꾸는 기능이 없어 행이 없을 것으로 보지만, 하나라도 남으면 ParticipantStatus 에서 값을 지운 뒤 그 행을 읽을 때 실패한다.
-- 끝난 스터디의 행은 V75 와 같은 조건(ENDED 이거나, OPEN · ONGOING 인데 END_AT 이 지났다)으로 COMPLETED 로 바꾼다.
-- 나머지(진행 중 · 작성 중 · 운영 종료)는 ACTIVE 로 바꾼다. 운영 종료(CLOSED)의 ACTIVE 행이 그대로 남는 것과 같다.
-- 이벤트를 내지 않으므로 여기서 COMPLETED 가 된 사람에게 완료 알림(N06)은 가지 않는다. PAUSED 행이 없으면 아무 행도 바꾸지 않는다.

UPDATE STUDY_PARTICIPANT p
    JOIN STUDY s ON s.ID = p.STUDY_ID
SET p.STATUS = 'COMPLETED'
WHERE p.STATUS = 'PAUSED'
  AND (s.STATUS = 'ENDED'
    OR (s.STATUS IN ('OPEN', 'ONGOING') AND s.END_AT IS NOT NULL AND s.END_AT <= UTC_TIMESTAMP(6)));

UPDATE STUDY_PARTICIPANT
SET STATUS = 'ACTIVE'
WHERE STATUS = 'PAUSED';

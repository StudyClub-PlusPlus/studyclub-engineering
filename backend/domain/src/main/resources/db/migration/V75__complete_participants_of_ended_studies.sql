-- V75 — 이미 끝난 스터디의 참여 중(ACTIVE) 명부를 완주(COMPLETED)로 (specs/study-participant/spec.md 「완주」)
-- 배포 뒤에는 완주 전환 스케줄러가 행마다 study_participant.completed 를 내며 바꾼다. 이미 끝난 스터디는 여기서 이벤트 없이 바꾼다 —
-- 옛 크루에게 완주 알림이 한꺼번에 가지 않게.
-- 끝남 판정은 Study.isEnded · StudyLifecycleQuery.ENDED_JPQL 과 같다: 작성 중(DRAFT)이 아니고, ENDED · CLOSED 이거나 END_AT 이 지났다.
-- END_AT 은 UTC 로 저장된다 (serverTimezone=UTC).

UPDATE STUDY_PARTICIPANT p
    JOIN STUDY s ON s.ID = p.STUDY_ID
SET p.STATUS = 'COMPLETED'
WHERE p.STATUS = 'ACTIVE'
  AND s.STATUS <> 'DRAFT'
  AND (s.STATUS IN ('ENDED', 'CLOSED') OR (s.END_AT IS NOT NULL AND s.END_AT <= UTC_TIMESTAMP(6)));

-- V75 — 이미 끝난 스터디의 명부(ACTIVE · PAUSED)를 완료(COMPLETED)로 (specs/study-participant/spec.md 「완료」)
-- 배포 뒤에는 완료 전환 스케줄러가 종료일이 지난 스터디를 ENDED 로 저장하면서 행마다 study_participant.completed 를 내며 바꾼다.
-- 이미 끝난 스터디는 여기서 이벤트 없이 바꾼다 — 옛 크루에게 알림이 한꺼번에 가지 않게. 그 스터디들의 STATUS 는 배포 뒤 스케줄러가
-- ENDED 로 저장하고, 바꿀 행이 남지 않아 이벤트도 내지 않는다.
-- 대상은 스케줄러(StudyParticipantRepository.findStudyIdsToComplete)와 같다: ENDED 이거나, OPEN · ONGOING 인데 END_AT 이 지났다.
-- 운영 종료(CLOSED)는 완료와 관계없어 빠진다. 작성 중(DRAFT)도 빠진다. END_AT 은 UTC 로 저장된다 (serverTimezone=UTC).

UPDATE STUDY_PARTICIPANT p
    JOIN STUDY s ON s.ID = p.STUDY_ID
SET p.STATUS = 'COMPLETED'
WHERE p.STATUS IN ('ACTIVE', 'PAUSED')
  AND (s.STATUS = 'ENDED'
    OR (s.STATUS IN ('OPEN', 'ONGOING') AND s.END_AT IS NOT NULL AND s.END_AT <= UTC_TIMESTAMP(6)));

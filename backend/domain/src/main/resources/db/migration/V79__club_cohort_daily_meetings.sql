-- V79 — 이미 만들어진 클럽 기수에 날마다 회차를 한 번 채워 넣는다 (specs/club-cohort/spec.md 「날마다 회차」, ZAPP #232)
-- 새 클럽 기수는 등록할 때 함께 만든다(StudyMeeting.clubDaily). 이 마이그레이션은 그 전에 만들어진 기수를 위한 것이다.
--
-- 대상: 프로그램 종류가 CLUB 이고 START_AT · END_AT 이 있으며, 일반 반(GROUP_TYPE = 'REGULAR')에 회차가 하나도 없는 기수
-- 회차: 기본 반(일반 반 중 ID 가 가장 작은 반)에 START_AT 의 날부터 마지막 진행일까지 하루 하나. 예정 시각은 그 날 0시(KST)
--   - 마지막 진행일 = END_AT 의 1초 앞을 KST 달력으로 본 날 (다음 달 1일 0시면 그 달 말일). DATETIME 은 소수초가 없어 1초 앞으로 본다
--   - 시각은 UTC 로 저장한다. KST 는 서머타임이 없어 +9시간 고정으로 계산한다(CONVERT_TZ 의 tz 테이블에 기대지 않는다)
-- 출석 행은 넣지 않는다 — 입력하지 않은 날은 「기록 없음」이다 (POL-0012)

-- 재귀 깊이 기본값(1000)을 넘는 긴 기간이 있어도 실패하지 않게 넉넉히 둔다
SET SESSION cte_max_recursion_depth = 10000;

INSERT INTO STUDY_MEETING (STUDY_GROUP_ID, SCHEDULED_AT, CREATED_AT, UPDATED_AT)
WITH RECURSIVE
    target AS (SELECT g.ID                                                   AS GROUP_ID,
                      DATE(DATE_ADD(s.START_AT, INTERVAL 9 HOUR))            AS FIRST_DAY,
                      DATE(DATE_ADD(DATE_SUB(s.END_AT, INTERVAL 1 SECOND), INTERVAL 9 HOUR)) AS LAST_DAY
               FROM STUDY s
                        JOIN STUDY_PROGRAM p ON p.ID = s.PROGRAM_ID
                        JOIN STUDY_GROUP g ON g.ID = (SELECT MIN(g2.ID)
                                                      FROM STUDY_GROUP g2
                                                      WHERE g2.STUDY_ID = s.ID
                                                        AND g2.GROUP_TYPE = 'REGULAR')
               WHERE p.STUDY_KIND = 'CLUB'
                 AND s.START_AT IS NOT NULL
                 AND s.END_AT IS NOT NULL
                 AND s.END_AT > s.START_AT
                 AND NOT EXISTS (SELECT 1
                                 FROM STUDY_MEETING m
                                          JOIN STUDY_GROUP mg ON mg.ID = m.STUDY_GROUP_ID
                                 WHERE mg.STUDY_ID = s.ID
                                   AND mg.GROUP_TYPE = 'REGULAR')),
    days AS (SELECT GROUP_ID, FIRST_DAY AS DAY, LAST_DAY
             FROM target
             UNION ALL
             SELECT GROUP_ID, DATE_ADD(DAY, INTERVAL 1 DAY), LAST_DAY
             FROM days
             WHERE DAY < LAST_DAY)
SELECT GROUP_ID,
       DATE_SUB(TIMESTAMP(DAY), INTERVAL 9 HOUR),
       UTC_TIMESTAMP(),
       UTC_TIMESTAMP()
FROM days
ORDER BY GROUP_ID, DAY;

-- V79 — 이미 만들어진 클럽 기수에 날마다 회차를 채워 넣는다 (specs/club-cohort/spec.md 「날마다 회차」, ZAPP #232)
-- 새 클럽 기수는 등록할 때 함께 만든다(StudyMeeting.clubDaily). 이 마이그레이션은 그 전에 만들어진 기수를 위한 것이다.
--
-- 대상: 프로그램 종류가 CLUB 이고 START_AT 이 있는 기수 (END_AT 은 보지 않는다 — 비어 있어도 된다)
-- 회차: 기본 반(일반 반 중 ID 가 가장 작은 반)에, START_AT 을 KST 로 본 달의 1일~말일 하루 하나. 예정 시각은 그 날 0시(KST)
--   - 시작이 달 중간이어도 1일부터 만든다. 시작 전 날은 화면에서 회색 칸이고 출석률에서 빠진다(코드가 판정한다)
--   - 그 반에 같은 날(KST)의 회차가 이미 있으면 그 날은 넣지 않는다 — 여러 번 돌려도 중복이 생기지 않는다
--   - 시각은 UTC 로 저장한다. KST 는 서머타임이 없어 +9시간 고정으로 계산한다(CONVERT_TZ 의 tz 테이블에 기대지 않는다)
-- 출석 행은 넣지 않는다 — 입력하지 않은 날은 「기록 없음」이다 (POL-0012)

INSERT INTO STUDY_MEETING (STUDY_GROUP_ID, SCHEDULED_AT, CREATED_AT, UPDATED_AT)
WITH RECURSIVE
    target AS (SELECT g.ID                                                     AS GROUP_ID,
                      DATE_FORMAT(DATE_ADD(s.START_AT, INTERVAL 9 HOUR), '%Y-%m-01') AS FIRST_DAY,
                      LAST_DAY(DATE_ADD(s.START_AT, INTERVAL 9 HOUR))          AS LAST_DAY
               FROM STUDY s
                        JOIN STUDY_PROGRAM p ON p.ID = s.PROGRAM_ID
                        JOIN STUDY_GROUP g ON g.ID = (SELECT MIN(g2.ID)
                                                      FROM STUDY_GROUP g2
                                                      WHERE g2.STUDY_ID = s.ID
                                                        AND g2.GROUP_TYPE = 'REGULAR')
               WHERE p.STUDY_KIND = 'CLUB'
                 AND s.START_AT IS NOT NULL),
    days AS (SELECT GROUP_ID, CAST(FIRST_DAY AS DATE) AS DAY, LAST_DAY
             FROM target
             UNION ALL
             SELECT GROUP_ID, DATE_ADD(DAY, INTERVAL 1 DAY), LAST_DAY
             FROM days
             WHERE DAY < LAST_DAY)
SELECT d.GROUP_ID,
       DATE_SUB(TIMESTAMP(d.DAY), INTERVAL 9 HOUR),
       UTC_TIMESTAMP(),
       UTC_TIMESTAMP()
FROM days d
WHERE NOT EXISTS (SELECT 1
                  FROM STUDY_MEETING m
                  WHERE m.STUDY_GROUP_ID = d.GROUP_ID
                    AND DATE(DATE_ADD(m.SCHEDULED_AT, INTERVAL 9 HOUR)) = d.DAY)
ORDER BY d.GROUP_ID, d.DAY;

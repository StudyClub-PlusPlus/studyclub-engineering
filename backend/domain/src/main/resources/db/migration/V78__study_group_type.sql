-- V78 — 킥오프를 회차 종류(STUDY_MEETING.MEETING_TYPE)에서 반 종류(STUDY_GROUP.GROUP_TYPE)로 옮긴다 (specs/study-meeting/spec.md)
-- 예전: 반마다 킥오프 회차 하나(MEETING_TYPE = 'KICKOFF'). 이제: 스터디마다 킥오프 반(GROUP_TYPE = 'KICKOFF') 하나, 그 반의 회차가 킥오프.
-- 번호는 V78 — develop 의 V77__create_calendar_connection 과 겹치지 않게 비워 둔다.
--
-- 기존 킥오프 회차 이관 (MEETING_TYPE 을 지우기 전에 한다):
--   1. 킥오프 회차가 있는 스터디마다 킥오프 반을 만든다
--   2. 스터디별 가장 이른 킥오프 회차(SCHEDULED_AT, 같으면 ID 작은 것)를 킥오프 반으로 옮긴다. 그 회차의 출석 · 회고는 그대로 둔다
--   3. 나머지 반의 킥오프 회차는 출석 · 회고와 함께 지운다 (회고 좋아요는 FK CASCADE)
-- 킥오프 회차가 없으면 반 종류 칸만 추가하고 컬럼을 지운다.

-- 반 종류 — 기존 반은 모두 일반 반이므로 DEFAULT 'REGULAR' 로 뒤채운다.
ALTER TABLE STUDY_GROUP ADD COLUMN GROUP_TYPE VARCHAR(16) NOT NULL DEFAULT 'REGULAR';

-- 1. 킥오프 반. 이름은 화면에 보이지 않는다. 같은 스터디에 이미 「킥오프」 반이 있으면(uk_study_group_study_name) 다른 이름을 쓴다.
INSERT INTO STUDY_GROUP (STUDY_ID, NAME, GROUP_TYPE, CREATED_AT, UPDATED_AT)
SELECT k.STUDY_ID,
       CASE
           WHEN EXISTS (SELECT 1 FROM STUDY_GROUP x WHERE x.STUDY_ID = k.STUDY_ID AND x.NAME = '킥오프')
               THEN '킥오프 (자동)'
           ELSE '킥오프'
       END,
       'KICKOFF',
       UTC_TIMESTAMP(6),
       UTC_TIMESTAMP(6)
FROM (SELECT DISTINCT g.STUDY_ID
      FROM STUDY_MEETING m
               JOIN STUDY_GROUP g ON g.ID = m.STUDY_GROUP_ID
      WHERE m.MEETING_TYPE = 'KICKOFF') k;

-- 2. 스터디별 가장 이른 킥오프 회차를 킥오프 반으로 옮긴다.
CREATE TEMPORARY TABLE V78_KICKOFF_KEEP
(
    MEETING_ID BIGINT NOT NULL PRIMARY KEY,
    STUDY_ID   BIGINT NOT NULL
);

INSERT INTO V78_KICKOFF_KEEP (MEETING_ID, STUDY_ID)
SELECT ranked.ID, ranked.STUDY_ID
FROM (SELECT m.ID,
             g.STUDY_ID,
             ROW_NUMBER() OVER (PARTITION BY g.STUDY_ID ORDER BY m.SCHEDULED_AT, m.ID) AS RN
      FROM STUDY_MEETING m
               JOIN STUDY_GROUP g ON g.ID = m.STUDY_GROUP_ID
      WHERE m.MEETING_TYPE = 'KICKOFF') ranked
WHERE ranked.RN = 1;

UPDATE STUDY_MEETING m
    JOIN V78_KICKOFF_KEEP keep ON keep.MEETING_ID = m.ID
    JOIN STUDY_GROUP kg ON kg.STUDY_ID = keep.STUDY_ID AND kg.GROUP_TYPE = 'KICKOFF'
SET m.STUDY_GROUP_ID = kg.ID,
    m.TITLE          = '킥오프';

-- 3. 남은 킥오프 회차(옮기지 않은 것)와 그 출석 · 회고를 지운다.
CREATE TEMPORARY TABLE V78_KICKOFF_DROP
(
    MEETING_ID BIGINT NOT NULL PRIMARY KEY
);

INSERT INTO V78_KICKOFF_DROP (MEETING_ID)
SELECT m.ID
FROM STUDY_MEETING m
WHERE m.MEETING_TYPE = 'KICKOFF'
  AND m.ID NOT IN (SELECT MEETING_ID FROM V78_KICKOFF_KEEP);

DELETE a FROM STUDY_ATTENDANCE a JOIN V78_KICKOFF_DROP d ON d.MEETING_ID = a.STUDY_MEETING_ID;
DELETE r FROM STUDY_MEETING_RETRO r JOIN V78_KICKOFF_DROP d ON d.MEETING_ID = r.MEETING_ID;
DELETE m FROM STUDY_MEETING m JOIN V78_KICKOFF_DROP d ON d.MEETING_ID = m.ID;

DROP TEMPORARY TABLE V78_KICKOFF_DROP;
DROP TEMPORARY TABLE V78_KICKOFF_KEEP;

-- 회차 종류 칸 — 킥오프는 반 종류로 판정하므로 필요 없다.
ALTER TABLE STUDY_MEETING DROP COLUMN MEETING_TYPE;

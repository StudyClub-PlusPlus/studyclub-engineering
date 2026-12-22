-- 디스코드 연결을 기수(STUDY)에서 프로그램(STUDY_PROGRAM)으로 옮긴다 (ZAPP #235).
--   클럽은 달이 바뀌어도 같은 카테고리 · 역할을 쓰는데, 연결이 첫 기수에 걸려 있으면 다음 달 기수의 신청자에게 역할이 붙지 않고
--   디스코드 출석이 지난 기수로 간다. 일반 스터디는 프로그램 하나에 기수 하나라 결과가 같다.
ALTER TABLE STUDY_DISCORD_LINK ADD COLUMN PROGRAM_ID BIGINT NULL;

UPDATE STUDY_DISCORD_LINK l
    JOIN STUDY s ON s.ID = l.STUDY_ID
SET l.PROGRAM_ID = s.PROGRAM_ID;

-- 기수가 지워졌는데 남은 행은 어느 프로그램인지 알 수 없다. 기수 삭제가 연결도 지워 왔으므로 보통은 없다
DELETE FROM STUDY_DISCORD_LINK WHERE PROGRAM_ID IS NULL;

-- 한 프로그램에 연결이 둘 이상이면(기존 클럽에 새 기수를 등록하며 카테고리를 또 만든 경우) 먼저 만든 연결만 남긴다.
-- 지운 행의 디스코드 카테고리 · 역할은 디스코드에 남는다
DELETE l
FROM STUDY_DISCORD_LINK l
    JOIN STUDY_DISCORD_LINK earlier ON earlier.PROGRAM_ID = l.PROGRAM_ID AND earlier.ID < l.ID;

ALTER TABLE STUDY_DISCORD_LINK MODIFY COLUMN PROGRAM_ID BIGINT NOT NULL;
ALTER TABLE STUDY_DISCORD_LINK DROP INDEX uk_study_discord_link_study;
ALTER TABLE STUDY_DISCORD_LINK DROP COLUMN STUDY_ID;
ALTER TABLE STUDY_DISCORD_LINK ADD CONSTRAINT uk_study_discord_link_program UNIQUE (PROGRAM_ID);

-- 이름(실명). NULL = 아직 받지 않은 개편 전 가입자. 필수는 온보딩 검증과 프로필 게이트가 지킨다 (specs/profile-fields).
ALTER TABLE ACCOUNT ADD COLUMN REAL_NAME VARCHAR(12) NULL;

-- 공고 열람 기록 (specs/study/spec.md 공고 열람 기록). 브라우저마다 UTC 하루 한 행.
CREATE TABLE STUDY_VIEW (
    ID         BIGINT      NOT NULL AUTO_INCREMENT,
    STUDY_ID   BIGINT      NOT NULL,
    VISITOR_ID VARCHAR(36) NOT NULL,
    VIEWER_KEY VARCHAR(36) NOT NULL,
    ACCOUNT_ID BIGINT      NULL,
    VIEW_DATE  DATE        NOT NULL,
    CREATED_AT DATETIME(6) NOT NULL,
    UPDATED_AT DATETIME(6) NOT NULL,
    PRIMARY KEY (ID),
    CONSTRAINT uk_study_view_visitor_date UNIQUE (STUDY_ID, VISITOR_ID, VIEW_DATE),
    INDEX idx_study_view_viewer (STUDY_ID, VIEWER_KEY),
    INDEX idx_study_view_account (ACCOUNT_ID)
);

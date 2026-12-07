-- V77 — 구글 캘린더 연동 (specs/calendar/spec.md · docs/erd/CALENDAR_CONNECTION.md)
-- 계정당 연동 한 건. ACCOUNT 는 다른 애그리거트라 FK 없음. 시각은 UTC.
CREATE TABLE CALENDAR_CONNECTION (
    ID                       BIGINT        NOT NULL AUTO_INCREMENT,
    ACCOUNT_ID               BIGINT        NOT NULL,
    STATUS                   VARCHAR(32)   NOT NULL,
    GOOGLE_SUBJECT           VARCHAR(255)      NULL,
    GOOGLE_EMAIL             VARCHAR(320)      NULL,
    CALENDAR_ID              VARCHAR(255)      NULL,
    CALENDAR_CREATING_SINCE  DATETIME(6)       NULL,
    REFRESH_TOKEN_ENC        VARBINARY(1024)   NULL,
    ENC_KEY_ID               VARCHAR(16)       NULL,
    CONNECTED_AT             DATETIME(6)       NULL,
    DISCONNECTED_AT          DATETIME(6)       NULL,
    CONNECT_COUNT            INT           NOT NULL DEFAULT 0,
    CONNECT_STARTED_AT       DATETIME(6)       NULL,
    ATTEMPT_RECONNECT        TINYINT(1)    NOT NULL DEFAULT 0,
    DISCONNECTING_SINCE      DATETIME(6)       NULL,
    LAST_SYNCED_AT           DATETIME(6)       NULL,
    LAST_ERROR_CODE          VARCHAR(40)       NULL,
    CREATED_AT               DATETIME(6)   NOT NULL,
    UPDATED_AT               DATETIME(6)   NOT NULL,
    PRIMARY KEY (ID),
    CONSTRAINT uk_calendar_connection_account UNIQUE (ACCOUNT_ID),
    INDEX idx_calendar_connection_status (STATUS)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;

CREATE TABLE CALENDAR_EVENT_LINK (
    ID                      BIGINT       NOT NULL AUTO_INCREMENT,
    CALENDAR_CONNECTION_ID  BIGINT       NOT NULL,
    STUDY_MEETING_ID        BIGINT       NOT NULL,
    GOOGLE_EVENT_ID         VARCHAR(64)  NOT NULL,
    SYNC_HASH               VARCHAR(64)  NOT NULL,
    STARTS_AT               DATETIME(6)  NOT NULL,
    CREATED_AT              DATETIME(6)  NOT NULL,
    UPDATED_AT              DATETIME(6)  NOT NULL,
    PRIMARY KEY (ID),
    CONSTRAINT fk_calendar_event_link_connection
        FOREIGN KEY (CALENDAR_CONNECTION_ID) REFERENCES CALENDAR_CONNECTION (ID),
    CONSTRAINT uk_calendar_event_link_connection_meeting
        UNIQUE (CALENDAR_CONNECTION_ID, STUDY_MEETING_ID),
    INDEX idx_calendar_event_link_meeting (STUDY_MEETING_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
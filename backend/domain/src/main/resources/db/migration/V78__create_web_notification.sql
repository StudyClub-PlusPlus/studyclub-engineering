-- V78 — 회원 웹 알림 (specs/web-notification/spec.md · POL-0013)
-- 4개 애그리거트 테이블. 다른 애그리거트(ACCOUNT·STUDY·STUDY_NOTICE·EVENT_MAIL 등)는 ID 참조뿐이라 FK 가 없다.

CREATE TABLE WEB_NOTIFICATION (
    ID                BIGINT       NOT NULL AUTO_INCREMENT,
    ACCOUNT_ID        BIGINT       NOT NULL,
    TYPE              VARCHAR(40)  NOT NULL,
    CATEGORY          VARCHAR(20)  NOT NULL,
    DEDUP_KEY         VARCHAR(160) NOT NULL,
    DISPATCH_ID       BIGINT       NULL,
    PAYLOAD           JSON         NOT NULL,
    CONTENT_ID        BIGINT       NULL,
    CONTENT_LINKED_AT DATETIME(6)  NULL,
    DELIVER_AT        DATETIME(6)  NOT NULL,
    EXPIRES_AT        DATETIME(6)  NOT NULL,
    READ_AT           DATETIME(6)  NULL,
    CREATED_AT        DATETIME(6)  NOT NULL,
    UPDATED_AT        DATETIME(6)  NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_account_dedup (ACCOUNT_ID, DEDUP_KEY),
    KEY idx_web_notification_account_id (ACCOUNT_ID, ID),
    KEY idx_web_notification_account_deliver (ACCOUNT_ID, DELIVER_AT, ID),
    KEY idx_web_notification_account_category_deliver (ACCOUNT_ID, CATEGORY, DELIVER_AT, ID),
    KEY idx_web_notification_account_read (ACCOUNT_ID, READ_AT, DELIVER_AT),
    KEY idx_web_notification_expires (EXPIRES_AT, ID),
    KEY idx_web_notification_type_deliver (TYPE, DELIVER_AT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE WEB_NOTIFICATION_DISPATCH (
    ID              BIGINT       NOT NULL AUTO_INCREMENT,
    TYPE            VARCHAR(40)  NOT NULL,
    SOURCE_KEY      VARCHAR(115) NOT NULL,
    RECIPIENT_MODE  VARCHAR(30)  NOT NULL,
    PAYLOAD         JSON         NOT NULL,
    STATUS          VARCHAR(20)  NOT NULL,
    DELIVER_AT      DATETIME(6)  NOT NULL,
    NEXT_ATTEMPT_AT DATETIME(6)  NOT NULL,
    LOCKED_AT       DATETIME(6)  NULL,
    ATTEMPT_COUNT   INT          NOT NULL DEFAULT 0,
    LAST_ERROR      VARCHAR(200) NULL,
    PROCESSED_AT    DATETIME(6)  NULL,
    CREATED_AT      DATETIME(6)  NOT NULL,
    UPDATED_AT      DATETIME(6)  NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_dispatch_source (TYPE, SOURCE_KEY),
    KEY idx_web_notification_dispatch_pending (STATUS, NEXT_ATTEMPT_AT, ID),
    KEY idx_web_notification_dispatch_cleanup (STATUS, UPDATED_AT, ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE WEB_NOTIFICATION_DISPATCH_RECIPIENT (
    ID          BIGINT      NOT NULL AUTO_INCREMENT,
    DISPATCH_ID BIGINT      NOT NULL,
    ACCOUNT_ID  BIGINT      NOT NULL,
    PAYLOAD     JSON        NULL,
    CREATED_AT  DATETIME(6) NOT NULL,
    UPDATED_AT  DATETIME(6) NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_dispatch_recipient (DISPATCH_ID, ACCOUNT_ID),
    KEY idx_web_notification_dispatch_recipient_account (ACCOUNT_ID),
    CONSTRAINT fk_web_notification_dispatch_recipient_dispatch
        FOREIGN KEY (DISPATCH_ID) REFERENCES WEB_NOTIFICATION_DISPATCH (ID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE WEB_NOTIFICATION_READ_ALL (
    ID                  BIGINT      NOT NULL AUTO_INCREMENT,
    ACCOUNT_ID          BIGINT      NOT NULL,
    IDEMPOTENCY_KEY     VARCHAR(36) NOT NULL,
    AS_OF               DATETIME(6) NOT NULL,
    SNAPSHOT_MAX_ID     BIGINT      NOT NULL,
    INCLUDES_MANAGEMENT TINYINT(1)  NOT NULL,
    CREATED_AT          DATETIME(6) NOT NULL,
    UPDATED_AT          DATETIME(6) NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_read_all_account_key (ACCOUNT_ID, IDEMPOTENCY_KEY),
    KEY idx_web_notification_read_all_created (CREATED_AT, ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- N14 누락 탐지(보정 작업)가 STUDY_MEETING 을 SCHEDULED_AT 범위로 읽는다. 기존 인덱스는 STUDY_GROUP_ID 로 시작한다.
CREATE INDEX idx_study_meeting_scheduled ON STUDY_MEETING (SCHEDULED_AT);

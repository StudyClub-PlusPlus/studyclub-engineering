# ERD — StudyClub 데이터 모델

백엔드 스쿼드 08/24 회의에서 통합한 ERD 의 **레포 정본**. 테이블당 md 1개, 변경은 PR 로.

**그림은 mermaid 로 관리한다** — 이미지(`.png`)를 두지 않는다. 이미지는 옆의 문서가 바뀌어도
같이 안 바뀌고, 무엇이 달라졌는지 diff 에 안 보이고, 고치려면 원본 도구를 가진 사람이 필요하다.
mermaid 는 PR diff 에 그대로 뜨고 GitHub 이 렌더한다.

> 원본은 drawio 통합본(김지윤) + 테이블 설계 표(김보아·박세은). 이 문서들은 그것을 옮기고 **상태값·전이·제약**을 붙인 것이다.
> 아직 회의에서 확정 안 된 항목은 각 문서 하단 **미확정** 에 모아 두었다 — 08/28 회의 안건.

## 규약 (제안 — 08/30 일 회의에서 확정)


| 항목        | 규칙                                                                                            | 예                             |
| --------- | --------------------------------------------------------------------------------------------- | ----------------------------- |
| 테이블·컬럼 이름 | **대문자 · snake_case · 단수**                                                                     | `STUDY_GROUP`, `ACCOUNT_ID`    |
| PK        | `ID BIGINT AUTO_INCREMENT`                                                                    |                               |
| FK        | `<참조테이블>_ID`                                                                                  | `PROGRAM_ID`, `ACCOUNT_ID`         |
| 시각        | `DATETIME` (UTC 저장, 표시 시 사용자 `TIME_ZONE` 적용)                                                  |                               |
| enum      | `VARCHAR(20)` 에 대문자 코드 문자열. 숫자 코드 대신 문자열 — 로그·쿼리에서 읽힌다                                        | `ACTIVE`, `CLOSED`            |
| 삭제        | 물리 삭제 대신 상태(`CLOSED`/`WITHDRAWN`) 또는 `REMOVED_AT`                                             |                               |

> **컬럼 대문자는 이 문서의 표기법이다 — 물리 컬럼은 소문자다.**
> MySQL 은 컬럼 식별자를 항상 대소문자 구분 없이 다루므로 `STATUS` 와 `status` 는 같은 컬럼이다.
> 실제로 갈리는 건 **테이블 이름뿐**이라(리눅스 `lower_case_table_names=0`) 테이블만 물리적으로
> 대문자로 고정한다 — [database-guide §테이블·컬럼 이름 규칙](../backend-development-guide/database-guide.md#테이블컬럼-이름-규칙)

drawio 의 `NUMBER`/`DATE` 는 도구 기본 타입이라 여기서는 **MySQL 8 타입**으로 옮겼다 (`BIGINT`/`INT`/`DATETIME`/`DATE`).

## 설계 원칙 (요구사항 정의에서)

1. **상태는 최대한 저장하지 않고 날짜·관계로 계산한다.** 모집중/마감은 `STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT`·`RECRUITMENT_CAPACITY` 로 판정. 저장하는 상태는 사람이 결정하는 것(승인/거절, 출석)만.
2. **삭제 대신 종료.** 스터디는 `CLOSED`, 참가자는 `WITHDRAWN`.
3. **한 사람 · 한 스터디 기준으로 전부 연결된다.** 신청 → 명부(참가자) → 회차 → 출석 → 마이페이지가 같은 `ACCOUNT_ID`·`STUDY_ID` 를 따라간다.
4. 비회원 공개 범위(목록·상세)와 로그인 사용자 범위(신청·출석·마이페이지)를 분리한다.

## 한눈에 보기 (관계도)

테이블과 연결만. 컬럼은 아래 [전체 ERD](#전체-erd-컬럼-포함) 또는 각 테이블 문서에.

```mermaid
erDiagram
  ACCOUNT |o--o{ NOTIFICATION : "수신 계정"
  ACCOUNT |o--o{ NOTIFICATION_TEMPLATE : "수정 관리자"
  NOTIFICATION_TEMPLATE ||--o{ NOTIFICATION : "문구"
  ACCOUNT ||--o{ WEB_PUSH_SUBSCRIPTION : "기기"
  WEB_PUSH_SUBSCRIPTION |o--o{ NOTIFICATION : "웹 푸시 수신처"
  STUDY_NOTICE ||--o{ STUDY_NOTICE_RECIPIENT : "받는 사람"
  STUDY_NOTICE |o..o{ NOTIFICATION : "메일 (REFERENCE_ID, FK 없음)"
  ACCOUNT ||--o{ ACCOUNT_IDENTITY : "로그인 수단"
  ACCOUNT ||--o{ ACCOUNT_CONSENT : "동의"
  ACCOUNT ||--o{ STORAGE_OBJECT : "올린 파일 (FK 없음)"
  ACCOUNT_LEAVE_REASON
  ACCOUNT |o..o{ ADMIN_AUDIT_LOG : "행위자·대상 (FK 없음)"
  ACCOUNT |o..o{ SITE_NOTICE : "작성한 캡틴 (FK 없음)"
  ACCOUNT |o..o{ FEEDBACK : "제출자·완료 처리자 (FK 없음)"
  FEEDBACK ||--o{ FEEDBACK_IMAGE : "첨부"
  ACCOUNT |o..o{ CLUB_EVENT : "등록한 캡틴 (FK 없음)"
  CLUB_EVENT ||--|{ CLUB_EVENT_CHANNEL : "참여 방식"
  CLUB_EVENT ||--o{ CLUB_EVENT_QUESTION : "신청 질문"
  CLUB_EVENT |o..o{ CLUB_EVENT_REGISTRATION : "신청 (FK 없음)"
  ACCOUNT |o..o{ CLUB_EVENT_REGISTRATION : "신청한 크루 (FK 없음)"
  CLUB_EVENT |o..o{ EVENT_MAIL : "운영자 메일 (FK 없음)"
  EVENT_MAIL ||--o{ EVENT_MAIL_RECIPIENT : "받는 사람"
  ACCOUNT |o..o{ EVENT_MAIL : "보낸 캡틴 (FK 없음)"
  ACCOUNT |o..o{ EVENT_MAIL_RECIPIENT : "받는 크루 (FK 없음)"
  CLUB_EVENT_REGISTRATION |o..o{ EVENT_MAIL_RECIPIENT : "받게 된 신청 (FK 없음)"
  NOTIFICATION_TEMPLATE |o..o{ EVENT_MAIL : "쓴 템플릿 (FK 없음)"
  EVENT_MAIL |o..o{ NOTIFICATION : "메일 (REFERENCE_ID, FK 없음)"
  CLUB_EVENT_REGISTRATION |o..o{ NOTIFICATION : "자동 메일 (REFERENCE_ID, FK 없음)"
  ACCOUNT |o..o| CALENDAR_CONNECTION : "구글 캘린더 연동 (FK 없음)"
  CALENDAR_CONNECTION ||--o{ CALENDAR_EVENT_LINK : "일정 대응"
  STUDY_MEETING |o..o{ CALENDAR_EVENT_LINK : "회차 (FK 없음)"
  STUDY_PROGRAM ||--o{ STUDY : "기수"
  STUDY ||--o{ STUDY_GROUP : "분반"
  STUDY_GROUP ||--o{ STUDY_MEETING : "회차"
  STUDY_MEETING ||--o{ STUDY_ATTENDANCE : "출석"
  ACCOUNT ||--o{ STUDY_ATTENDANCE : ""
  STUDY_PROGRAM ||--o| STUDY_DISCORD_LINK : "디스코드 연결 (없을 수 있음, 기수들이 같이 씀)"
  STUDY ||--o{ STUDY_RECRUITMENT : "모집"
  STUDY_RECRUITMENT ||--o{ STUDY_APPLICATION : "신청서"
  STUDY_RECRUITMENT ||--o{ STUDY_RECRUITMENT_ZONE : "모집 지역"
  ACCOUNT ||--o{ STUDY_APPLICATION : ""
  STUDY_GROUP ||--o{ STUDY_PARTICIPANT : "명부"
  ACCOUNT ||--o{ STUDY_PARTICIPANT : ""
  STUDY ||--o{ STUDY_REVIEW : "후기"
  ACCOUNT ||--o{ STUDY_REVIEW : ""
  STUDY_PROGRAM ||--o{ STUDY_BOOKMARK : "북마크"
  ACCOUNT ||--o{ STUDY_BOOKMARK : ""
  ACCOUNT ||--o{ STUDY_PROPOSAL : "제안"
  STUDY_PROPOSAL ||--o{ STUDY_PROPOSAL_INTEREST : "관심 표시"
  ACCOUNT ||--o{ STUDY_PROPOSAL_INTEREST : ""
  STUDY_MEETING |o..o{ STUDY_MEETING_RETRO : "회고 (FK 없음)"
  STUDY_MEETING_RETRO ||--o{ STUDY_MEETING_RETRO_LIKE : "공감"
```

## 전체 ERD (컬럼 포함)

위 관계도에 컬럼·키를 붙인 것. 이 다이어그램이 **예전 `erd-2026-08-24.png` 를 대신한다.**
타입 길이(`VARCHAR(255)` 등)와 제약·상태 전이는 각 테이블 문서가 정본이다 — 여기서는 구조만 본다.

```mermaid
erDiagram
  ACCOUNT |o--o{ NOTIFICATION : "수신 계정"
  ACCOUNT |o--o{ NOTIFICATION_TEMPLATE : "수정 관리자"
  NOTIFICATION_TEMPLATE ||--o{ NOTIFICATION : "문구"
  ACCOUNT ||--o{ WEB_PUSH_SUBSCRIPTION : "기기"
  WEB_PUSH_SUBSCRIPTION |o--o{ NOTIFICATION : "웹 푸시 수신처"
  STUDY_NOTICE ||--o{ STUDY_NOTICE_RECIPIENT : "받는 사람"
  STUDY_NOTICE |o..o{ NOTIFICATION : "메일 (REFERENCE_ID, FK 없음)"
  ACCOUNT |o..o{ ADMIN_AUDIT_LOG : "행위자·대상 (FK 없음)"
  ACCOUNT |o..o{ SITE_NOTICE : "작성한 캡틴 (FK 없음)"
  ACCOUNT ||--o{ STORAGE_OBJECT : "올린 파일 (FK 없음)"
  ACCOUNT |o..o{ FEEDBACK : "제출자·완료 처리자 (FK 없음)"
  FEEDBACK ||--o{ FEEDBACK_IMAGE : "첨부"
  ACCOUNT |o..o{ CLUB_EVENT : "등록한 캡틴 (FK 없음)"
  CLUB_EVENT ||--|{ CLUB_EVENT_CHANNEL : "참여 방식"
  CLUB_EVENT ||--o{ CLUB_EVENT_QUESTION : "신청 질문"
  CLUB_EVENT |o..o{ CLUB_EVENT_REGISTRATION : "신청 (FK 없음)"
  ACCOUNT |o..o{ CLUB_EVENT_REGISTRATION : "신청한 크루 (FK 없음)"
  CLUB_EVENT |o..o{ EVENT_MAIL : "운영자 메일 (FK 없음)"
  EVENT_MAIL ||--o{ EVENT_MAIL_RECIPIENT : "받는 사람"
  ACCOUNT |o..o{ EVENT_MAIL : "보낸 캡틴 (FK 없음)"
  ACCOUNT |o..o{ EVENT_MAIL_RECIPIENT : "받는 크루 (FK 없음)"
  CLUB_EVENT_REGISTRATION |o..o{ EVENT_MAIL_RECIPIENT : "받게 된 신청 (FK 없음)"
  NOTIFICATION_TEMPLATE |o..o{ EVENT_MAIL : "쓴 템플릿 (FK 없음)"
  EVENT_MAIL |o..o{ NOTIFICATION : "메일 (REFERENCE_ID, FK 없음)"
  CLUB_EVENT_REGISTRATION |o..o{ NOTIFICATION : "자동 메일 (REFERENCE_ID, FK 없음)"
  ACCOUNT |o..o| CALENDAR_CONNECTION : "구글 캘린더 연동 (FK 없음)"
  CALENDAR_CONNECTION ||--o{ CALENDAR_EVENT_LINK : "일정 대응"
  STUDY_MEETING |o..o{ CALENDAR_EVENT_LINK : "회차 (FK 없음)"
  NOTIFICATION {
    bigint ID PK
    varchar EVENT_TYPE
    varchar RECIPIENT_TYPE
    varchar RECIPIENT_VALUE
    bigint RECIPIENT_USER_ID
    bigint TEMPLATE_ID
    bigint REFERENCE_ID "STUDY_NOTICE.ID · EVENT_MAIL.ID · CLUB_EVENT_REGISTRATION.ID 등 (FK 없음)"
    bigint SENDER_ACCOUNT_ID "보낸 사람 ACCOUNT.ID (FK 없음)"
    json PAYLOAD
    varchar SUBJECT_TEMPLATE "템플릿 제목 원문 스냅샷 (행사 메일)"
    text BODY_TEMPLATE "템플릿 본문 원문 스냅샷 (행사 메일)"
    varchar STATUS
    datetime LOCKED_AT
    varchar ERROR_TYPE
    datetime SCHEDULED_AT
    datetime SENT_AT
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  STUDY_NOTICE {
    bigint ID PK
    bigint STUDY_ID
    bigint STUDY_GROUP_ID
    bigint SENDER_ACCOUNT_ID
    varchar TITLE
    text BODY
    boolean SEND_EMAIL
    boolean SEND_DISCORD
    varchar DISCORD_STATUS
    varchar DISCORD_SKIP_REASON
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  STUDY_NOTICE_RECIPIENT {
    bigint ID PK
    bigint NOTICE_ID FK
    bigint ACCOUNT_ID
    boolean DISCORD_MENTIONED
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  NOTIFICATION_TEMPLATE {
    bigint ID PK
    varchar EVENT_TYPE
    varchar CHANNEL
    varchar SUBJECT
    text BODY
    datetime UPDATED_AT
    bigint UPDATED_BY_ADMIN_ID
    datetime CREATED_AT
  }

  ACCOUNT {
    bigint   ID                PK
    varchar  EMAIL             UK "대표 이메일"
    varchar  NICKNAME          UK "화면 표시명"
    varchar  PROFILE_IMG_URL
    varchar  REAL_NAME            "이름(실명), NULL=개편 전 가입자"
    varchar  JOB_TITLE            "SWE, PM … 또는 직접 입력"
    char     COUNTRY_CODE         "ISO 3166-1 alpha-2"
    varchar  CITY
    varchar  REGION_GROUP         "KR / NA / ETC"
    varchar  SYSTEM_ROLE          "MEMBER / ADMIN"
    varchar  TIME_ZONE            "IANA"
    varchar  ADMIN_DISPLAY_TIME_ZONE "백오피스 헤더 IANA"
    varchar  DISCORD_ID        UK "snowflake"
    varchar  DISCORD_HANDLE
    varchar  DISCORD_NICKNAME     "스터디클럽 서버 별명. 없으면 신청 시 필수 입력"
    datetime ONBOARDING_COMPLETED_AT    "온보딩 완료 시각"
    datetime ACTIVATED_AT               "첫 스터디 · 행사 신청 시각"
    varchar  ACTIVATION_ACTION          "STUDY_APPLIED / EVENT_APPLIED"
  }

  ACCOUNT_IDENTITY {
    bigint   ID                PK
    bigint   ACCOUNT_ID           FK
    varchar  ISSUER               "GOOGLE / APPLE / EMAIL(테스트 로그인)"
    varchar  PROVIDER_ACCOUNT_ID     "OAuth sub (EMAIL 은 정규화 메일)"
    varchar  PROVIDER_EMAIL       "OAuth 제공자 이메일. ACCOUNT.EMAIL 과 다를 수 있음"
    datetime LAST_LOGIN_AT
    varchar  PASSWORD_HASH        "EMAIL 수단만"
  }

  ACCOUNT_CONSENT {
    bigint   ID                PK
    bigint   ACCOUNT_ID           FK
    varchar  CONSENT_TYPE         "MARKETING / TERMS_OF_SERVICE / PRIVACY_POLICY / PRIVACY_ADDITIONAL / THIRD_PARTY_TRANSFER"
    boolean  AGREED
    datetime AGREED_AT
    varchar  CONSENT_VERSION      "동의한 약관 버전"
  }

  ACCOUNT_LEAVE_REASON {
    bigint   ID                PK
    varchar  REASON               "NO_DESIRED_STUDY / PARTICIPATION_BURDEN / OTHER. NULL 이면 사유 미선택. ACCOUNT 와 잇지 않는다"
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  STORAGE_OBJECT {
    bigint   ID                PK
    bigint   ACCOUNT_ID           "올린 사람 (FK 없음)"
    varchar  PURPOSE              "PROFILE / STUDY_THUMBNAIL / FEEDBACK"
    varchar  PROVIDER             "S3 / R2"
    varchar  OBJECT_KEY        UK "gigs/profiles/<UUID>.webp"
    varchar  CONTENT_TYPE
    bigint   SIZE
    varchar  STATUS               "PENDING / ATTACHED / DELETING"
    datetime ATTACHED_AT
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  ADMIN_AUDIT_LOG {
    bigint   ID                PK
    bigint   ACTOR_ACCOUNT_ID     "행위한 캡틴. FK 없음"
    varchar  ACTION               "EMAIL_REVEAL / ROLE_CHANGE"
    bigint   TARGET_ACCOUNT_ID    "대상 회원. FK 없음"
    varchar  BEFORE_VALUE         "ROLE_CHANGE 의 변경 전 SYSTEM_ROLE"
    varchar  AFTER_VALUE          "ROLE_CHANGE 의 변경 후 SYSTEM_ROLE"
    varchar  ACTOR_IP              "검증된 접속 주소"
    bigint   PARTICIPANT_ID
    varchar  PARTICIPANT_ROLE       "행위 직전 역할"
    varchar  REASON
    varchar  RETENTION_POLICY       "적용 규칙·버전"
    datetime EXPIRES_AT             "저장한 만료 시각; 역할 미상은 NULL"
    datetime CREATED_AT           "행위 시각"
    datetime UPDATED_AT
  }

  SITE_NOTICE {
    bigint   ID                PK "게시 순서"
    varchar  TITLE
    text     BODY                 "서식 없는 글"
    bigint   AUTHOR_ACCOUNT_ID    "등록한 캡틴. FK 없음"
    datetime REMOVED_AT           "소프트 삭제. NULL = 게시 중"
    datetime CREATED_AT           "게시 시각"
    datetime UPDATED_AT           "마지막 수정"
  }

  FEEDBACK {
    bigint   ID                PK
    bigint   ACCOUNT_ID           "제출자 (FK 없음)"
    varchar  TYPE                 "QUESTION / IDEA / BUG"
    varchar  TITLE
    varchar  CONTENT              "평문 2000자"
    varchar  BROWSER              "Chrome 141 · macOS"
    int      VIEWPORT_WIDTH
    int      VIEWPORT_HEIGHT
    varchar  STATUS               "NEW / SEEN / DONE — DONE 은 회신으로만"
    bigint   DONE_BY_ACCOUNT_ID   "첫 회신 캡틴 (FK 없음)"
    varchar  REPLY_CONTENT
    datetime REPLIED_AT           "첫 회신 시각"
    varchar  RETENTION_POLICY       "적용 규칙·버전"
    datetime EXPIRES_AT             "저장한 만료 시각"
    varchar  ADMIN_MEMO           "캡틴 전용"
    datetime CREATED_AT           "접수 시각"
    datetime UPDATED_AT
  }

  FEEDBACK_IMAGE {
    bigint   ID                PK
    bigint   FEEDBACK_ID          FK
    bigint   STORAGE_OBJECT_ID    "업로드 행 (FK 없음)"
    int      DISPLAY_ORDER
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CLUB_EVENT {
    bigint   ID                     PK
    varchar  TITLE
    varchar  SUMMARY
    text     DESCRIPTION              "평문 5000자"
    varchar  TIME_ZONE                "행사 기준 IANA 시간대"
    datetime STARTS_AT
    datetime ENDS_AT                  "NULL = 시작일 다음 날 00:00"
    datetime DEADLINE_AT
    varchar  CONFIRMATION             "AUTO / REVIEW"
    varchar  STATUS                   "PUBLISHED / CLOSED / CANCELLED"
    datetime PUBLISHED_AT
    bigint   VERSION                  "저장마다 +1"
    bigint   CREATED_BY               "등록한 캡틴 (FK 없음)"
    varchar  CREATE_IDEMPOTENCY_KEY   "UK (CREATED_BY, KEY)"
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CLUB_EVENT_CHANNEL {
    bigint   ID                PK
    bigint   CLUB_EVENT_ID        FK
    varchar  CHANNEL              "ONLINE / OFFLINE"
    int      CAPACITY
    varchar  LOCATION             "오프라인 장소"
    varchar  ONLINE_URL           "온라인 링크 (로그 금지)"
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CLUB_EVENT_QUESTION {
    bigint   ID                PK
    bigint   CLUB_EVENT_ID        FK
    varchar  QUESTION_KEY         "questionId, 행사 안 유일"
    varchar  LABEL
    varchar  TYPE                 "TEXT / TEXTAREA / RADIO / CHECKBOX"
    boolean  REQUIRED
    json     OPTIONS
    int      SORT_ORDER
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CALENDAR_CONNECTION {
    bigint   ID                       PK
    bigint   ACCOUNT_ID               "UK, FK 없음"
    varchar  STATUS                   "PENDING / CONNECTED / DISCONNECTING / DISCONNECT_UNCONFIRMED / DISCONNECTED / REVOKED / FAILED"
    varchar  GOOGLE_SUBJECT
    varchar  GOOGLE_EMAIL             "연동 중에만 (PII)"
    varchar  CALENDAR_ID
    datetime CALENDAR_CREATING_SINCE  "캘린더 생성 선점"
    varbinary REFRESH_TOKEN_ENC       "AES-256-GCM"
    varchar  ENC_KEY_ID
    datetime CONNECTED_AT
    datetime DISCONNECTED_AT
    int      CONNECT_COUNT
    datetime CONNECT_STARTED_AT       "시도 식별자"
    boolean  ATTEMPT_RECONNECT
    datetime DISCONNECTING_SINCE
    datetime LAST_SYNCED_AT
    varchar  LAST_ERROR_CODE
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CALENDAR_EVENT_LINK {
    bigint   ID                       PK
    bigint   CALENDAR_CONNECTION_ID   FK
    bigint   STUDY_MEETING_ID         "FK 없음"
    varchar  GOOGLE_EVENT_ID          "scmtg(또는 scmtr+순번) + base32hex"
    varchar  SYNC_HASH
    datetime STARTS_AT
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  CLUB_EVENT_REGISTRATION {
    bigint   ID                     PK
    bigint   CLUB_EVENT_ID            "행사 (FK 없음)"
    bigint   ACCOUNT_ID               "신청한 크루 (FK 없음)"
    varchar  CHANNEL                  "ONLINE / OFFLINE"
    varchar  STATUS                   "PENDING / CONFIRMED / DECLINED / CANCELLED"
    varchar  CANCEL_REASON            "CANCELLED 일 때만"
    datetime STATUS_CHANGED_AT
    bigint   STATUS_CHANGED_BY        "캡틴 · 본인, 시스템이면 NULL"
    varchar  APPLICANT_TIME_ZONE      "신청 당시 프로필 시간대"
    json     QUESTIONS_SNAPSHOT       "신청 당시 질문 사본"
    json     ANSWERS_SNAPSHOT
    varchar  SUBMIT_IDEMPOTENCY_KEY   "UK (ACCOUNT_ID, KEY)"
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  EVENT_MAIL {
    bigint     ID                 PK
    bigint     CLUB_EVENT_ID        "행사 (FK 없음)"
    varchar    TYPE                 "ANNOUNCEMENT / CANCELLATION"
    varchar    AUDIENCE             "ALL / ONLINE / OFFLINE / CANCELLED_ACTIVE"
    bigint     TEMPLATE_ID          "쓴 템플릿 (FK 없음)"
    varchar    SUBJECT              "공통 제목"
    mediumtext BODY                 "공통 본문 (nickname 은 원문)"
    varchar    FORMAT               "HTML / TEXT"
    text       NOTICE               "운영진 안내 내용"
    varchar    DISPLAY_TIME_ZONE
    int        RECIPIENT_COUNT
    bigint     SENDER_ACCOUNT_ID    "보낸 캡틴 (FK 없음)"
    varchar    IDEMPOTENCY_KEY      "UK (SENDER_ACCOUNT_ID, KEY)"
    datetime   CREATED_AT
    datetime   UPDATED_AT
  }

  EVENT_MAIL_RECIPIENT {
    bigint   ID                PK
    bigint   EVENT_MAIL_ID     FK
    bigint   ACCOUNT_ID          "받는 크루 (FK 없음)"
    bigint   REGISTRATION_ID     "받게 된 신청 (FK 없음)"
    varchar  CHANNEL             "ONLINE / OFFLINE"
    datetime CREATED_AT
    datetime UPDATED_AT
  }

  STUDY_PROGRAM {
    bigint   ID                PK
    varchar  TITLE
    varchar  STUDY_KIND           "STUDY / CLUB"
  }

  STUDY {
    bigint   ID                 PK
    bigint   PROGRAM_ID            "→ STUDY_PROGRAM 참조"
    varchar  TITLE
    varchar  ONE_LINE_SUMMARY     "한 줄 소개"
    text     DESCRIPTION
    varchar  CATEGORY             "AI, BACKEND, PAPER …"
    varchar  THUMBNAIL_URL
    varchar  STATUS               "DRAFT / OPEN / ONGOING / ENDED / CLOSED"
    json     APPLICATION_FORM     "이 기수 신청 폼 질문 정의"
    json     CURRICULUM           "주차별 커리큘럼"
    datetime START_AT
    datetime END_AT               "NULL 이면 끝나지 않음"
    varchar  DISCORD_CHANNEL_URL
    varchar  DRIVE_URL
    varchar  SCHEDULE              "운영 일정 요약"
  }

  STUDY_GROUP {
    bigint   ID                 PK
    bigint   STUDY_ID              "→ STUDY 참조"
    varchar  NAME                  "목요일반"
    varchar  GROUP_TYPE            "KICKOFF · REGULAR (기본)"
    time     START_AT              "분반 정규 시작 시각"
    varchar  TIMEZONE              "IANA"
    int      CAPACITY              "분반 정원"
    varchar  RULES                 "스터디 규칙 (500자)"
  }

  STUDY_MEETING {
    bigint   ID                 PK
    bigint   STUDY_GROUP_ID        "→ STUDY_GROUP 참조"
    datetime SCHEDULED_AT          "예정 시각 (UTC)"
    datetime START_AT              "실제 시작"
    datetime END_AT                "실제 종료"
    varchar  TITLE                 "표시용 제목 (50자)"
    varchar  SERIES_ID             "반복 묶음 ID (UUID)"
    bigint   PRESENTER1_PARTICIPANT_ID "발표자1 → STUDY_PARTICIPANT"
    bigint   PRESENTER2_PARTICIPANT_ID "발표자2 → STUDY_PARTICIPANT"
  }

  STUDY_RECRUITMENT {
    bigint   ID                   PK
    bigint   STUDY_ID                "→ STUDY 참조"
    varchar  TITLE
    text     DESCRIPTION
    datetime START_AT
    datetime RECRUIT_DEADLINE_AT     "계획된 모집 마감"
    int      RECRUITMENT_CAPACITY    "NULL 이면 제한 없음"
    varchar  RECRUITMENT_TZ_MODE     "unset · all · selected"
  }

  STUDY_RECRUITMENT_ZONE {
    bigint   ID                   PK
    bigint   STUDY_RECRUITMENT_ID    "→ STUDY_RECRUITMENT (논리 FK)"
    varchar  TIME_ZONE               "정본 IANA"
  }

  STUDY_APPLICATION {
    bigint   ID                 PK
    bigint   ACCOUNT_ID            FK
    bigint   RECRUITMENT_ID        "STUDY_RECRUITMENT 참조"
    json     FORM_ANSWER
  }

  STUDY_PARTICIPANT {
    bigint   ID                 PK
    bigint   ACCOUNT_ID            FK
    bigint   STUDY_GROUP_ID        "→ STUDY_GROUP 참조"
    bigint   STUDY_ID              "→ STUDY 참조 (비정규화)"
    varchar  STATUS                "ACTIVE / WITHDRAWN / COMPLETED / DELETED"
    varchar  PARTICIPANT_ROLE      "MEMBER / LEADER"
    datetime JOINED_AT             "편입 시각"
    datetime LEFT_AT               "참여 종료 시각. WITHDRAWN·DELETED 일 때만"
  }

  STUDY_PARTICIPANT_GROUP_MOVE {
    bigint   ID                 PK
    bigint   PARTICIPANT_ID        "→ STUDY_PARTICIPANT (FK 없음)"
    bigint   FROM_GROUP_ID         "옛 반 (FK 없음 — 반을 지워도 남김)"
    varchar  FROM_GROUP_NAME       "그때 이름"
    bigint   TO_GROUP_ID           "새 반 (FK 없음)"
    varchar  TO_GROUP_NAME         "그때 이름"
    bigint   MOVED_BY_ACCOUNT_ID   "옮긴 캡틴 — 응답에 안 냄"
    datetime MOVED_AT
  }

  STUDY_MEETING_RETRO {
    bigint   ID                 PK
    bigint   MEETING_ID            "→ STUDY_MEETING (FK 없음)"
    bigint   PARTICIPANT_ID        "→ STUDY_PARTICIPANT (FK 없음), 회차·참여자 유일"
    varchar  GOOD                  "1~500자"
    varchar  IMPROVE               "1~500자"
    varchar  FEELING               "0~500자, 빈 문자열 = 안 남김"
    datetime UPDATED_AT            "작성일로 보인다"
  }

  STUDY_MEETING_RETRO_LIKE {
    bigint   ID                 PK
    bigint   RETRO_ID           FK "→ STUDY_MEETING_RETRO"
    varchar  SECTION               "GOOD · IMPROVE · FEELING"
    bigint   ACCOUNT_ID            "누른 사람 (FK 없음)"
  }

  STUDY_ATTENDANCE {
    bigint   ID                 PK
    bigint   ACCOUNT_ID            FK
    bigint   STUDY_ID              "→ STUDY 참조 (비정규화 — 기수별 집계용)"
    bigint   STUDY_GROUP_ID        "→ STUDY_GROUP 참조 (비정규화 — 분반별 집계용)"
    bigint   STUDY_MEETING_ID      "→ STUDY_MEETING 참조 (FK 없음 — 회차 삭제 시 앱이 지운다)"
    varchar  STATUS                "PRESENT / LATE / EXCUSED / ABSENT"
  }

  STUDY_DISCORD_LINK {
    bigint   ID                 PK
    bigint   PROGRAM_ID            "→ STUDY_PROGRAM (FK 없음)"
    varchar  DISCORD_STUDY_ID      "카테고리 snowflake (문자열)"
    varchar  DISCORD_ROLE_ID       "역할 snowflake (문자열)"
  }

  STUDY_REVIEW {
    bigint   ID                 PK
    bigint   ACCOUNT_ID            FK
    bigint   STUDY_ID              "→ STUDY 참조 (정본 — 어느 기수 후기인지)"
    bigint   STUDY_PROGRAM_ID      "→ STUDY_PROGRAM 참조 (비정규화 — 상세 페이지 전체 후기 조회용)"
    text     CONTENT
  }

  STUDY_BOOKMARK {
    bigint   ID                 PK
    bigint   ACCOUNT_ID            FK
    bigint   STUDY_ID           FK "→ STUDY"
  }

  STUDY_PROPOSAL {
    bigint   ID                 PK
    bigint   PROPOSER_ACCOUNT_ID   FK
    text     CONTENT
    datetime PROPOSED_AT          "희망 시작 시기"
    varchar  STATUS                "OPEN / ACCEPTED / REJECTED / CLOSED"
  }

  STUDY_PROPOSAL_INTEREST {
    bigint   ID                 PK
    bigint   PROPOSAL_ID        FK
    bigint   ACCOUNT_ID            FK
  }

  ACCOUNT ||--o{ ACCOUNT_IDENTITY                : "로그인 수단"
  ACCOUNT ||--o{ ACCOUNT_CONSENT                  : "동의"
  ACCOUNT ||--o{ STUDY_APPLICATION       : "신청"
  ACCOUNT ||--o{ STUDY_PARTICIPANT       : "명부"
  ACCOUNT ||--o{ STUDY_ATTENDANCE              : "출석"
  ACCOUNT ||--o{ STUDY_REVIEW            : "후기"
  ACCOUNT ||--o{ STUDY_BOOKMARK          : "북마크"
  ACCOUNT ||--o{ STUDY_PROPOSAL          : "제안"
  ACCOUNT ||--o{ STUDY_PROPOSAL_INTEREST : "관심 표시"

  STUDY_PROGRAM         ||--o{ STUDY               : "기수"
  STUDY_PROGRAM         ||--o{ STUDY_BOOKMARK       : "북마크"
  STUDY_PROGRAM         ||--o{ STUDY_REVIEW         : "전체 후기 조회 (비정규화)"

  STUDY                 ||--o{ STUDY_GROUP           : "분반"
  STUDY_PROGRAM         ||--o| STUDY_DISCORD_LINK    : "디스코드 연결 (없을 수 있음, 기수들이 같이 씀)"
  STUDY                 ||--o{ STUDY_RECRUITMENT     : "모집"
  STUDY_RECRUITMENT     ||--o{ STUDY_APPLICATION     : "신청서"
  STUDY                 ||--o{ STUDY_REVIEW          : "후기"

  STUDY_GROUP           ||--o{ STUDY_MEETING         : "회차"
  STUDY_GROUP           ||--o{ STUDY_PARTICIPANT     : "소속"
  STUDY_GROUP           ||--o{ STUDY_ATTENDANCE      : "분반별 집계"

  STUDY_MEETING         ||--o{ STUDY_ATTENDANCE      : "회차 출석"
  STUDY_MEETING         |o..o{ STUDY_MEETING_RETRO   : "회고 (FK 없음)"
  STUDY_MEETING_RETRO   ||--o{ STUDY_MEETING_RETRO_LIKE : "공감"
  STUDY_PROPOSAL        ||--o{ STUDY_PROPOSAL_INTEREST : "나도"

  STUDY_APPLICATION     ||..o| STUDY_PARTICIPANT       : "승인 시 생성"
  STUDY_PARTICIPANT     ||--o{ STUDY_PARTICIPANT_GROUP_MOVE : "반 이동 기록"
  STUDY_PROPOSAL        ||..o| STUDY_PROGRAM           : "채택 시 승격"
```

## 테이블

분석 개인정보: [ACCOUNT_ANALYTICS](./ACCOUNT_ANALYTICS.md). 회원당 분석 설정·삭제 진행을 한 행에 저장하며, 계정과 외래키를 두지 않는다.


| 영역  | 테이블                                                     | 한 줄                    | 저장하는 상태                              |
| --- | ------------------------------------------------------- | ---------------------- | ------------------------------------ |
| 회원  | [ACCOUNT](./ACCOUNT.md)                                    | 회원 프로필                 | `SYSTEM_ROLE`                        |
| 회원  | [ACCOUNT_IDENTITY](./ACCOUNT_IDENTITY.md)                               | 소셜 로그인 수단 (구글 → 애플 확장) | —                                    |
| 회원  | [EMAIL_SIGNUP_CODE](./EMAIL_SIGNUP_CODE.md) | 테스트 로그인 가입 코드 | — |
| 회원  | [ACCOUNT_CONSENT](./ACCOUNT_CONSENT.md)                                  | 회원 동의                 | —                                    |
| 회원  | [ACCOUNT_LEAVE_REASON](./ACCOUNT_LEAVE_REASON.md)                        | 탈퇴 사유 집계 (계정과 잇지 않음) | —                              |
| 회원  | [ADMIN_AUDIT_LOG](./ADMIN_AUDIT_LOG.md)                                  | 운영 감사 로그 — 이메일 보기·권한 변경 (ID 만) | —                              |
| 회원  | [SESSION](./SESSION.md)                                 | 발급 토큰 (**Redis 캐시** — DB 테이블 아님) | — |
| 회원  | [STORAGE_OBJECT](./STORAGE_OBJECT.md)                   | 올린 이미지 파일 — 주인·용도·저장소 위치·연결 여부 | `STATUS` |
| 스터디 | [STUDY_PROGRAM](./STUDY_PROGRAM.md)                     | 스터디/클럽 정체성             | `STUDY_KIND`                                    |
| 스터디 | [STUDY](./STUDY.md)                                     | 기수/회차 — 실제 운영 인스턴스     | `STATUS` |
| 스터디 | [STUDY_GROUP](./STUDY_GROUP.md)                         | 분반 (요일·시간대별)           | —                                    |
| 스터디 | [STUDY_MEETING](./STUDY_MEETING.md)                     | 회차 (분반의 N번째 모임)        | —                                    |
| 모집  | [STUDY_RECRUITMENT](./STUDY_RECRUITMENT.md)             | 모집 회차 — 기수의 모집 기간/조건   | —                                    |
| 모집  | [STUDY_RECRUITMENT_ZONE](./STUDY_RECRUITMENT_ZONE.md)   | 모집 회차가 고른 모집 지역(IANA)    | —                                    |
| 모집  | [STUDY_APPLICATION](./STUDY_APPLICATION.md)             | 신청서 (폼 스냅샷 + 답변)       | `STATUS`                             |
| 모집  | [STUDY_PARTICIPANT](./STUDY_PARTICIPANT.md)             | 명부 — 분반에 소속된 사람        | `STATUS`, `PARTICIPANT_ROLE`         |
| 모집  | [STUDY_PARTICIPANT_GROUP_MOVE](./STUDY_PARTICIPANT_GROUP_MOVE.md) | 반 이동 기록 — 옛 반 · 새 반 이름과 시각 | —                                    |
| 운영  | [STUDY_ATTENDANCE](./STUDY_ATTENDANCE.md)                           | 회차별 출석                 | `STATUS`                             |
| 운영  | [STUDY_MEETING_RETRO](./STUDY_MEETING_RETRO.md)                     | 미팅 회고 — 참여자가 남긴 좋았던 점·개선할 점·소감 | —                           |
| 운영  | [STUDY_MEETING_RETRO_LIKE](./STUDY_MEETING_RETRO_LIKE.md)           | 회고 공감 — 회고 × 문항 × 계정 한 줄 | —                                 |
| 운영  | [STUDY_DISCORD_LINK](./STUDY_DISCORD_LINK.md)           | 프로그램 ↔ 디스코드 카테고리·역할 ID | —                                    |
| 반응  | [STUDY_REVIEW](./STUDY_REVIEW.md)                       | 후기                     | —                                    |
| 반응  | [STUDY_BOOKMARK](./STUDY_BOOKMARK.md)                   | 북마크                    | —                                    |
| 반응  | [STUDY_VIEW](./STUDY_VIEW.md)                           | 공고 열람 — 「조회 N명」      | —                                    |
| 제안  | [STUDY_PROPOSAL](./STUDY_PROPOSAL.md)                   | "이런 스터디 열어주세요"         | `STATUS`                             |
| 제안  | [STUDY_PROPOSAL_INTEREST](./STUDY_PROPOSAL_INTEREST.md) | 제안에 "나도"               | —                                    |

| 알림 | [NOTIFICATION](./NOTIFICATION.md) | 알림 발송 이력 | `STATUS`, `ERROR_TYPE` |
| 알림 | [NOTIFICATION_TEMPLATE](./NOTIFICATION_TEMPLATE.md) | 이벤트별 메일 문구 | — |
| 알림 | [WEB_PUSH_SUBSCRIPTION](./WEB_PUSH_SUBSCRIPTION.md) | 기기별 웹 푸시 구독 | — |
| 알림 | [STUDY_NOTICE](./STUDY_NOTICE.md) | 반 공지 발송 기록 (메일 결과는 NOTIFICATION, 디스코드 결과는 여기) | `DISCORD_STATUS` |
| 알림 | [STUDY_NOTICE_RECIPIENT](./STUDY_NOTICE_RECIPIENT.md) | 반 공지를 받는 사람 (공지 한 건에 한 사람 한 행) | — |
| 공지 | [SITE_NOTICE](./SITE_NOTICE.md) | 사이트 전체 공지 — 콘솔이 쓰고 사이트가 읽는다 | `REMOVED_AT` (소프트 삭제) |
| 문의 | [FEEDBACK](./FEEDBACK.md) | 문의·오류 신고 — 크루가 보내고 콘솔이 처리 · 회신 | `STATUS` |
| 문의 | [FEEDBACK_IMAGE](./FEEDBACK_IMAGE.md) | 문의 첨부 이미지 (최대 3장) | — |
| 행사 | [CLUB_EVENT](./CLUB_EVENT.md) | 캡틴이 등록하는 크루 행사 — 등록 즉시 공개 | `STATUS` (표시 상태는 계산) |
| 행사 | [CLUB_EVENT_CHANNEL](./CLUB_EVENT_CHANNEL.md) | 행사 참여 방식(온라인·오프라인)별 정원·장소·링크 | — |
| 행사 | [CLUB_EVENT_QUESTION](./CLUB_EVENT_QUESTION.md) | 행사 신청 질문 (현재 질문, 신청은 사본을 따로 둔다) | — |
| 행사 | [CLUB_EVENT_REGISTRATION](./CLUB_EVENT_REGISTRATION.md) | 행사 신청 — 크루 신청 · 본인 취소 · 운영진 처리가 함께 쓴다 (재신청은 새 행) | `STATUS`, `CANCEL_REASON` |
| 행사 | [EVENT_MAIL](./EVENT_MAIL.md) | 행사 운영자 메일(안내 · 취소 안내) 발송 기록 — 메일 이력 탭 (메일 결과는 NOTIFICATION) | — |
| 행사 | [EVENT_MAIL_RECIPIENT](./EVENT_MAIL_RECIPIENT.md) | 행사 메일을 받는 사람 (메일 한 건에 한 사람 한 행) | — |
| 연동 | [CALENDAR_CONNECTION](./CALENDAR_CONNECTION.md) | 계정의 구글 캘린더 연동 — 전용 캘린더 ID · 암호화한 리프레시 토큰 · 진행 상태 | `STATUS` |
| 연동 | [CALENDAR_EVENT_LINK](./CALENDAR_EVENT_LINK.md) | 연동별 회차 ↔ 구글 일정 대응 (보낸 내용의 해시) | — |


## ERD 추가·변경 절차

**테이블을 하나 추가하면 문서 1개를 만들고 mermaid 2곳을 고친다.** 셋 중 하나라도 빠지면
그림과 문서가 갈라지고, 갈라진 순간부터 아무도 어느 쪽을 믿을지 모른다.


| #   | 무엇을                             | 어디를                             |
| --- | ------------------------------- | ------------------------------- |
| 1   | **문서 1개 추가**                    | `docs/erd/<TABLE>.md` — 아래 템플릿  |
| 2   | **mermaid ①** — 관계선 추가          | README [§한눈에 보기](#한눈에-보기-관계도)   |
| 3   | **mermaid ②** — 엔티티 블록 + 관계선 추가 | README [§전체 ERD](#전체-erd-컬럼-포함) |
| 4   | 표에 한 줄 추가                       | README [§테이블](#테이블)             |


**컬럼만 바꿀 때**는 2곳 — 해당 테이블 문서 + §전체 ERD 의 그 엔티티 블록.
(관계가 안 바뀌면 §한눈에 보기는 그대로 둔다.)

### 왜 mermaid 가 두 개인가

역할이 다르다. **§한눈에 보기**는 처음 오는 사람이 3초 만에 구조를 잡는 지도라 관계선만 있고,
**§전체 ERD**는 컬럼까지 붙은 참조본이다. 후자를 한눈에 보기용으로 쓰기엔 너무 크고,
전자를 참조본으로 쓰기엔 정보가 없다. 그래서 둘 다 두고, 대신 **둘을 같이 고치는 것을 규칙으로 박는다.**

### 테이블 문서 템플릿

```markdown
# <TABLE> — <한 줄>

<이 테이블이 무엇이고 왜 있는지 2~3줄. 다른 테이블과 헷갈리는 지점이 있으면 여기서 가른다>

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ... | | | |

## 관계
- N : 1 [<TABLE>](./<TABLE>.md)

## 상태 — STATUS
<값 표 + 전이가 있으면 mermaid stateDiagram-v2. 없으면 "없음" 이라고 쓴다>

## 제약
- `UNIQUE(...)`
- 인덱스 `(...)`

## 미확정
- <확정 안 된 것. 없으면 섹션 생략>
```

- **상태값은 저장하는 것만 표에 쓴다.** 날짜로 계산하는 상태는 "저장하지 않음 — 시각으로 계산"으로 따로 (예: [SESSION](./SESSION.md), [STUDY_MEETING](./STUDY_MEETING.md))
- 이름·타입은 위 [규약](#규약-제안--0830-일-회의에서-확정)을 따른다

### 셀프 체크

PR 올리기 전에 레포 루트에서:

```bash
for t in $(ls docs/erd/*.md | grep -v README | xargs -n1 basename | sed 's/\.md$//'); do
  grep -q "^  $t {" docs/erd/README.md || echo "§전체 ERD 누락: $t"
  sed -n '/## 한눈에 보기/,/## 전체 ERD/p' docs/erd/README.md | grep -q "\b$t\b" || echo "§한눈에 보기 누락: $t"
  grep -q "\[$t\](./$t.md)" docs/erd/README.md || echo "§테이블 표 누락: $t"
done
```

출력이 없으면 통과. **mermaid 가 실제로 렌더되는지는 PR 의 Files changed 미리보기로 확인한다**
(GitHub 이 렌더한다). 로컬에서 보려면 `npx @mermaid-js/mermaid-cli -i <파일>.mmd -o out.svg`.

### 코드와의 관계

ERD 는 **설계 합의**고, 실제 스키마의 정본은 마이그레이션(`backend/api/src/main/resources/db/migration/V*.sql`)이다.
ERD 를 바꿨다고 스키마가 바뀌지 않는다 — 구현할 때 마이그레이션을 따로 쓴다.
규칙은 [`../backend-development-guide/database-guide.md`](../backend-development-guide/database-guide.md).

## 미확정 (08/28 안건)

- **신청 폼** — `STUDY.APPLICATION_FORM` + `STUDY_APPLICATION.FORM_ANSWER` JSON 으로 갈지, `STUDY_QUESTION`+`STUDY_APPLICATION_ANSWER` 테이블로 갈지(표 설계).
- **STUDY_PROGRAM.CATEGORY** — 코드값(drawio)인지 `STUDY_CATEGORY` 테이블 FK(표 설계)인지.
- **회차 알림 자동화·디스코드 명령어 출석** — 스키마 영향 없음. 봇 쪽 결정.

**해결됨 — 기수(기수)**: 클럽 N기는 새 STUDY_PROGRAM 행이 아니라 별도 테이블
[STUDY](./STUDY.md) 로 낸다. `STUDY_PROGRAM` 은 `ID`·`TITLE`·`STUDY_KIND` 만 갖는 identity anchor 이고,
기수마다 달라지는 모든 속성(`TITLE`·`ONE_LINE_SUMMARY`·`DESCRIPTION`·`CATEGORY`·
`THUMBNAIL_URL`·`STATUS`·`CURRICULUM`·
`START_AT`/`END_AT`·`DISCORD_CHANNEL_URL`·`DRIVE_URL`)은
전부 STUDY 로 이동했다.

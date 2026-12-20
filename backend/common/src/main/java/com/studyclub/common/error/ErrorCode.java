package com.studyclub.common.error;

/**
 * 에러 응답의 {@code errorCode} 정본.
 *
 * <p>프론트는 <b>사람이 읽는 메시지가 아니라 이 코드로 분기</b>한다. 메시지는 문구가 바뀌고 번역되지만 코드는 계약이다. 새 코드를 추가할 때는 프론트가 실제로 분기할
 * 이유가 있을 때만 추가한다 — 코드가 늘어나면 프론트의 switch 도 같이 늘어난다.
 *
 * <p>HTTP 상태는 여기서 한 번만 정한다. 컨트롤러/서비스는 상태 코드를 신경 쓰지 않고 {@link BusinessException} 에 ErrorCode 만 넘긴다.
 */
public enum ErrorCode {

    /** 요청 형식·검증 실패 (@Valid, 필수 파라미터 누락 등) */
    INVALID_INPUT(400, "입력값이 올바르지 않습니다."),
    /** 소셜 로그인 제공자가 이메일을 안 줬거나 소유 확인이 안 됨 → 가입 불가. 프론트가 일반 400 과 다른 안내 화면으로 분기 */
    SOCIAL_LOGIN_EMAIL_REQUIRED(400, "확인된 이메일이 있는 계정으로만 가입할 수 있습니다."),
    /** 참여 중단 대상에 호출자 자신이 들어 있음 — 스스로 그만두는 길은 따로다 (specs/study-participant) */
    CANNOT_WITHDRAW_SELF(400, "자기 자신의 참여는 여기서 중단할 수 없습니다."),
    /** 인증 없음 / 토큰 무효·만료 */
    UNAUTHORIZED(401, "인증이 필요합니다."),
    /** 인증은 됐으나 권한 없음 */
    FORBIDDEN(403, "권한이 없습니다."),
    /** 온보딩(약관·닉네임·타임존)을 아직 완료하지 않은 회원이 회원 전용 기능을 호출함 */
    ONBOARDING_REQUIRED(403, "온보딩을 완료해야 합니다."),
    /** 온보딩은 마쳤지만 이름 · 직군 · 거주 지역이 비어 있는 회원이 프로필 완성이 필요한 기능을 호출함 (보충 입력 화면으로 간다) */
    PROFILE_REQUIRED(403, "프로필을 완성해야 합니다."),
    /** 백오피스 로그인인데 계정이 없음 → 만들지 않고 "먼저 서비스에서 로그인" 안내. FORBIDDEN 뒤에 둘 것 (fromStatus 는 첫 403 을 씀) */
    SIGNUP_REQUIRED(403, "먼저 서비스에서 로그인해 계정을 만들어 주세요."),
    /** 디스코드 연동인데 스터디클럽 디스코드 서버(길드) 멤버가 아님. 온보딩은 「나중에 연동하기」로, 신청은 가입 안내로 화면이 분기 */
    DISCORD_NOT_IN_GUILD(403, "스터디클럽 디스코드 서버에 먼저 들어와 주세요."),
    /**
     * 최고 관리자(env SUPER_ADMIN_EMAILS)인 캡틴을 내리려 함 — env 를 고쳐야만 바뀐다 (specs/admin-users/spec.md 「최고
     * 관리자」)
     */
    SUPER_ADMIN_LOCKED(403, "최고 관리자입니다. 서버 설정(SUPER_ADMIN_EMAILS)을 고쳐야 바뀝니다."),
    /** 최고 관리자가 아닌 캡틴이 다른 캡틴을 내리려 함 */
    NOT_SUPER_ADMIN(403, "캡틴을 크루로 내리는 것은 최고 관리자만 할 수 있습니다."),
    /** 리소스 없음 */
    NOT_FOUND(404, "요청한 리소스를 찾을 수 없습니다."),
    /** 비즈니스 규칙 위반 (중복, 마감된 스터디에 신청 등) */
    CONFLICT(409, "요청을 처리할 수 없는 상태입니다."),
    /** 캡틴이 자기 자신의 계정 권한을 바꾸려 함. 화면이 그 줄의 배지를 잠그는 이유와 같은 어휘다 (specs/admin-users/spec.md) */
    CANNOT_CHANGE_OWN_ROLE(409, "자기 역할은 스스로 바꿀 수 없습니다. 다른 캡틴에게 요청하세요."),
    /** 마지막 캡틴을 크루로 내리려 함 — 백오피스에 아무도 못 들어오게 되는 길을 막는다 */
    LAST_ADMIN_REQUIRED(409, "마지막 캡틴입니다. 먼저 다른 캡틴을 세우세요."),
    /** 진행 중인 스터디의 담당 캡틴을 크루로 내리려 함 — 담당을 먼저 넘긴다. 메시지에 스터디 제목을 붙인다 (specs/admin-users/spec.md) */
    OWNS_STUDY(409, "담당 중인 스터디가 있습니다. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꿔 주세요."),
    /** 캡틴(ADMIN)이 아닌 계정을 담당 캡틴으로 지정하려 함 (specs/study-group/spec.md 「담당 캡틴 바꾸기」) */
    OWNER_CAPTAIN_NOT_ADMIN(409, "캡틴만 담당 캡틴이 될 수 있습니다."),
    /** 참여 중인 스터디가 있는데 디스코드 연결을 해제하려 함. 마이페이지가 「내 스터디 확인하기」 안내로 분기 (specs/profile-edit/spec.md) */
    DISCORD_UNLINK_BLOCKED(409, "참여 중인 스터디가 있어 디스코드 연결을 해제할 수 없습니다."),
    /** 이 스터디에서 참여 중단(WITHDRAWN)된 사람이 다시 신청함. 화면은 신청 버튼을 「참여 중단됨」으로 바꾼다 (specs/study-application) */
    STUDY_WITHDRAWN(409, "참여 중단된 스터디는 다시 신청할 수 없어요."),
    /** 신청 폼이 없거나 질문이 0개 — publish 차단. FE 가 별도 안내 화면으로 분기 */
    APPLICATION_FORM_REQUIRED(409, "신청 폼을 먼저 연결하세요."),
    /** 신청서를 쓰는 동안 캡틴이 신청 폼 질문을 고침. 화면은 폼을 다시 읽고 바뀌지 않은 질문의 답만 남긴다 (specs/study-application) */
    APPLICATION_FORM_CHANGED(409, "신청 폼이 변경되었습니다. 변경된 질문을 확인해 주세요."),
    /** 처음 보는 (issuer, sub) 인데 같은 이메일 계정이 이미 있음 → 새 계정 안 만들고 연결 유도. 프론트가 별도 안내 화면으로 분기 */
    ACCOUNT_LINK_REQUIRED(409, "같은 이메일의 계정이 이미 있습니다. 기존 방식으로 로그인 후 연결해 주세요."),
    /** 시작한 회차(예정 시각 경과 또는 디스코드가 먼저 엶)를 고치거나 지우려 함. 화면이 그 줄을 「시작함」 으로 바꾸도록 분기 */
    MEETING_ALREADY_STARTED(409, "이미 시작한 회차입니다."),
    /** 회고를 쓰거나 공감을 보내려는데 회차가 아직 끝나지 않음 */
    RETRO_NOT_OPEN(409, "미팅이 끝나면 회고를 쓸 수 있어요."),
    /** 회고 작성·수정 요청이 기한 뒤에 들어옴 — 기한은 다음 정규 회차 시작, 마지막 회차는 종료+7일 */
    RETRO_CLOSED(409, "작성 기한이 지나 저장하지 못했어요."),
    /** 비어 있는 소감 문항에 공감을 누르려 함 */
    EMPTY_SECTION(409, "내용이 없는 항목에는 공감할 수 없어요."),
    /** 분반의 다른 회차와 같은 날. 화면이 날짜 칸 아래에 이유를 적도록 분기 — 다른 사람이 방금 만든 회차는 화면 사전 검증으로 알 수 없다 */
    MEETING_DATE_CONFLICT(409, "같은 날에 이미 회차가 있습니다."),
    /**
     * 회차 예정 시각이 스터디 종료일(END_AT)과 같거나 뒤다. 회차 화면은 종료일을 받지 않아 미리 막지 못한다 — 이 코드면 errorMessage 를 그대로 보인다
     */
    MEETING_AFTER_STUDY_END(400, "스터디 종료일 전으로만 회차를 잡을 수 있습니다."),
    /** 킥오프(0회차)를 지우려 함. 화면은 킥오프에 삭제 버튼을 두지 않으므로, 오면 목록을 다시 불러온다 */
    KICKOFF_NOT_DELETABLE(409, "킥오프는 지울 수 없습니다."),
    /** 탈퇴(DELETED) 밖의 명부 행이나 출석 행이 있는 반을 지우려 함. 화면은 반 카드의 삭제 버튼을 비활성화하므로, 오면 명단을 다시 불러온다 */
    GROUP_NOT_EMPTY(409, "소속 크루가 있어 반을 삭제할 수 없습니다."),
    /**
     * 기본 반(스터디의 첫 반)을 지우려 함 — 신청자가 들어가는 반이라 명부가 비어 있어도 지울 수 없다. 화면은 기본 반에 삭제 버튼을 두지 않으므로, 오면 명단을 다시
     * 불러온다
     */
    DEFAULT_GROUP_NOT_DELETABLE(409, "기본 반은 삭제할 수 없습니다."),
    /**
     * 하차·탈퇴한 명부 행을 수정하려 함 (네비게이터 지정·반 이동·참여 중단) — 활성(ACTIVE) 행만 바꿀 수 있다. 화면은 해당 행을 잠그므로, 오면 명단을 다시
     * 불러온다
     */
    PARTICIPANT_NOT_ACTIVE(409, "활성 상태의 크루만 변경할 수 있습니다."),
    /**
     * 반 · 역할 한 번에 바꾸기 뒤 한 반의 활성 네비게이터(LEADER)가 2명을 넘는다. 이번 요청으로 네비게이터가 새로 들어가는 반만 센다. 화면은 명단을 다시
     * 불러오고, 반 편성안은 「명단이 바뀌었습니다」를 보인다
     */
    NAVIGATOR_LIMIT_EXCEEDED(409, "네비게이터는 반마다 2명까지입니다."),
    /** 크루가 신청한 발표자 칸이 그 사이 찼다 (선착순). 화면은 「방금 다른 크루가 N회차 발표자K로 신청했습니다」 를 보이고 표를 다시 그린다 */
    PRESENTER_SLOT_TAKEN(409, "다른 크루가 먼저 신청했습니다."),
    /** 같은 회차의 다른 발표자 칸에 이미 내가 있다 — 한 회차에 한 칸. 화면은 목록을 다시 불러온다 */
    PRESENTER_ALREADY_ASSIGNED(409, "이 회차에는 이미 발표자로 들어가 있습니다."),
    /** 내가 들어간 칸이 아닌데 빼려 함 (그 사이 네비게이터가 바꿨다). 화면은 목록을 다시 불러온다 */
    PRESENTER_NOT_ME(409, "내가 신청한 칸이 아닙니다."),
    /** 스터디가 끝났다(ENDED·CLOSED) — 명부 · 회차를 더 바꾸지 않는다 */
    STUDY_ENDED(409, "끝난 스터디입니다."),
    /** 시작일(START_AT)이 지난 스터디를 비공개로 내리려 함 — 저장된 STATUS 가 OPEN 이어도 */
    STUDY_ALREADY_STARTED(409, "시작한 스터디는 비공개로 바꿀 수 없습니다."),
    /** 종료(ENDED)로 저장되지 않은 스터디를 운영 종료하려 함. 화면은 운영 종료 버튼을 잠그고 같은 이유를 보인다 (specs/study 「운영 종료」) */
    STUDY_NOT_ENDED(409, "종료된 스터디만 운영 종료할 수 있습니다."),
    /** 그 프로그램에 더 최신 기수가 있는 기수를 운영 종료하려 함 (docs/erd/STUDY.md 「채널 삭제와 CLOSED」) */
    STUDY_NOT_LATEST_COHORT(409, "가장 최신 기수만 운영 종료할 수 있습니다."),
    /** 이미 운영 종료(CLOSED)한 스터디 — 두 번 누름 */
    STUDY_ALREADY_CLOSED(409, "이미 운영 종료한 스터디입니다."),
    /** 이미 마감된 모집을 즉시 마감하려 함 — 마감일이 지났거나 정원이 찼다 (specs/study-recruit-status 「즉시 마감」) */
    RECRUITMENT_ALREADY_CLOSED(409, "이미 마감된 모집입니다."),
    /** 모집이 열려 있는데 추가 모집을 열려 함. 마감일 · 정원은 정보 탭에서 바꾼다 (specs/study-recruit-status 「추가 모집」) */
    RECRUITMENT_STILL_OPEN(409, "모집이 아직 열려 있습니다. 마감일과 정원은 정보 탭에서 바꾸세요."),
    /** 작성 중(DRAFT) 스터디의 모집을 열거나 닫으려 함 — 공개가 곧 모집 시작이다 */
    STUDY_NOT_PUBLISHED(409, "공개한 스터디만 모집을 열거나 닫을 수 있습니다."),
    /** 스터디 공지를 너무 자주 보냈다 — 같은 반 직전 발송 1분 안, 또는 하루 한도 (specs/study-notice). 화면은 보내기를 끄고 사유를 보여 준다 */
    STUDY_NOTICE_RATE_LIMITED(429, "공지를 너무 자주 보냈습니다. 잠시 뒤에 다시 보내 주세요."),
    /** 회신 없이 문의를 완료로 바꾸려 함 — 완료는 회신으로만 된다. 화면은 「완료」를 막고 같은 문구를 보인다 (specs/feedback/spec.md) */
    FEEDBACK_REPLY_REQUIRED(409, "답변을 작성한 후 완료할 수 있어요."),
    /** 회신한 문의의 상태를 바꾸려 함 — 회신 뒤에는 완료로 고정된다. 화면은 드롭다운을 잠그므로, 오면 상세를 다시 불러온다 */
    FEEDBACK_ALREADY_ANSWERED(409, "답변한 문의는 상태를 바꿀 수 없어요."),
    /** 취소한 행사를 고치려 함. 화면은 입력을 남긴 채 조회 전용으로 다시 그린다 (specs/event/spec.md 「행사 수정」) */
    EVENT_CANCELLED(409, "취소된 행사는 수정할 수 없습니다."),
    /** 저장된 값 기준으로 이미 끝난 행사를 고치려 함. 수정으로 즉시 종료되는 요청은 400 이다 */
    EVENT_ENDED(409, "종료된 행사는 수정할 수 없습니다."),
    /** 상세에서 받은 버전이 저장된 버전과 다르다 — 다른 캡틴이 먼저 저장했거나 상태가 바뀌었다. 화면은 입력 유지 + 다시 불러오기 */
    EVENT_VERSION_CONFLICT(409, "다른 캡틴이 먼저 저장했거나 행사 상태가 바뀌었습니다. 최신 정보를 다시 불러와 주세요."),
    /** 이미 시작한 행사의 시작 시각을 현재 이후로 옮기려 함. 화면은 시작 시각 입력란에 안내한다 */
    EVENT_START_LOCKED(409, "이미 시작한 행사는 시작 시각을 현재 이후로 옮길 수 없습니다."),
    /** 행사 시작 후 확정 방식을 바꾸려 함. 화면은 확정 방식 입력란에 안내한다 */
    EVENT_ALREADY_STARTED(409, "행사가 시작된 뒤에는 확정 방식을 바꿀 수 없습니다."),
    /** 신청 마감이 지난 행사를 다시 열려 함. 화면은 행사 정보 탭에서 마감을 미래로 고치라고 안내한다 (specs/event-status) */
    EVENT_REOPEN_DEADLINE_PASSED(409, "신청 마감 시간이 지나 모집을 다시 열 수 없습니다."),
    /** 확인 대기·참가 확정 신청이 남은 참여 방식을 없애려 함. 화면은 기존 신청을 먼저 정리하라고 안내한다 */
    CHANNEL_IN_USE(409, "신청자가 있는 참여 방식은 없앨 수 없습니다."),
    /** 새 정원이 그 방식의 확인 대기 + 참가 확정 수보다 작다. 화면은 정원 입력란에 안내한다 */
    CAPACITY_BELOW_OCCUPIED(409, "정원을 현재 신청 인원보다 작게 바꿀 수 없습니다."),
    /**
     * 지금 신청 상태로는 그 처리를 할 수 없다 — 다른 캡틴이 먼저 처리 · 크루가 먼저 취소 · 종료 자동 전환이 먼저 돎. 화면은 신청을 다시 읽는다
     * (specs/event-participant · specs/event-registration)
     */
    EVENT_REGISTRATION_STATUS_NOT_ALLOWED(409, "현재 신청 상태에서는 처리할 수 없습니다."),
    /** 사이트 신청 — 수동 모집 마감 · 신청 마감 시각 · 행사 시작. 화면은 신청 창을 닫고 상세를 다시 읽는다 (specs/event-registration) */
    EVENT_REGISTRATION_CLOSED(409, "모집이 마감된 행사입니다."),
    /** 사이트 신청 — 계정 이메일이 비었거나 형식이 틀림. 화면은 계정 이메일 확인을 안내한다 */
    EVENT_APPLICANT_EMAIL_INVALID(409, "계정 이메일을 확인한 뒤 다시 신청해 주세요."),
    /** 사이트 신청 — 이 행사에 확인 대기 · 참가 확정 신청이 이미 있음. 화면은 내 신청 내역을 다시 읽는다 */
    EVENT_ALREADY_REGISTERED(409, "이미 신청한 행사입니다. 내 신청 내역을 확인해 주세요."),
    /** 사이트 신청 — 이 행사에서 참가 불가 처리된 이력이 있음. 화면은 재신청 제한을 안내한다 */
    EVENT_REGISTRATION_DECLINED(409, "참가 불가 처리된 행사는 다시 신청할 수 없습니다."),
    /** 사이트 신청 — 고른 참여 방식의 정원이 참. 화면은 입력을 남기고 다른 방식을 안내한다 */
    EVENT_CHANNEL_FULL(409, "선택한 참여 방식의 정원이 찼습니다."),
    /** 사이트 신청 — 작성 중 신청 질문이 바뀜. 화면은 최신 질문으로 다시 그리고 바뀌지 않은 질문의 답만 남긴다 */
    EVENT_QUESTIONS_CHANGED(409, "신청 질문이 변경되었습니다. 변경된 질문을 확인해 주세요."),
    /** 본인 취소 — 신청 마감 시각이 지남. 화면은 운영진 문의를 안내한다 */
    EVENT_SELF_CANCEL_CLOSED(409, "신청 마감 후에는 운영진에게 취소를 요청해 주세요."),
    /** 행사 취소 안내 메일 — 취소되지 않은 행사. 화면은 작성 창을 닫고 상세를 다시 읽는다 (specs/event-mail) */
    EVENT_NOT_CANCELLED(409, "취소된 행사에만 취소 안내 메일을 보낼 수 있습니다."),
    /** 행사 안내 · 취소 안내 메일 — 그 조건의 템플릿이 없음. 화면은 템플릿 등록을 안내한다 */
    EVENT_MAIL_TEMPLATE_MISSING(409, "등록된 행사 메일 템플릿이 없습니다."),
    /** 행사 메일 보내기 — 미리보기에서 받은 템플릿과 지금 쓸 템플릿이 다름. 화면은 미리보기를 다시 부른다 */
    EVENT_MAIL_TEMPLATE_CHANGED(409, "메일 템플릿이 바뀌었습니다. 미리보기를 다시 확인해 주세요."),
    /** 행사 메일 보내기 — 받는 사람 0명. 신청 상태가 바뀌면 성공할 수 있다 */
    EVENT_MAIL_NO_RECIPIENTS(409, "메일을 받을 사람이 없습니다."),
    /** stage 테스트 로그인 — 코드가 틀림. 메시지에 남은 횟수가 있다. 화면은 코드 칸에 빨간 테두리 (specs/stage-email-login) */
    EMAIL_CODE_WRONG(400, "코드가 맞지 않아요."),
    /** stage 테스트 로그인 — 코드가 만료 · 이미 씀 · 5번 틀림 · 없음. 화면은 확인 버튼을 끄고 「코드 다시 받기」 만 남긴다 */
    EMAIL_CODE_EXPIRED(400, "코드가 만료됐어요. 새 코드를 받아 주세요."),
    /** 웹 알림 — 이어보기 커서의 스냅샷이 1시간을 넘었거나 미래. 화면은 첫 20건부터 다시 조회한다 (specs/web-notification) */
    NOTIFICATION_SNAPSHOT_EXPIRED(400, "알림 목록을 처음부터 다시 불러와 주세요."),
    /** 웹 알림 — 운영 종류(MANAGEMENT)를 캡틴이 아닌 계정이 요청함. 화면은 종류 필터를 「전체 종류」로 되돌린다 */
    NOTIFICATION_CATEGORY_NOT_ALLOWED(403, "볼 수 없는 알림 종류입니다."),
    /** 웹 알림 — 없음 · 남의 알림 · 90일 경과 · 1년 만료 · 역할 범위 밖. 존재 여부를 흘리지 않으려고 한 코드로 응답한다 */
    NOTIFICATION_NOT_FOUND(404, "알림을 찾을 수 없습니다."),
    /** 웹 알림 — 원문을 줄 수 없음(원본 삭제 · 수신 기록 없음 · 본인 메일 행 없음 · 취소메일 미연결). 읽음 상태는 유지한다 */
    NOTIFICATION_CONTENT_UNAVAILABLE(404, "알림 원문을 불러올 수 없습니다."),
    /** 웹 알림 — 같은 Idempotency-Key 재시도인데 첫 시도 뒤 역할 범위가 바뀜. 화면은 키를 버리고 개수·필터를 갱신한다 */
    NOTIFICATION_READ_ALL_SCOPE_CHANGED(409, "알림 범위가 바뀌었어요. 다시 확인해 주세요."),
    /** 짧은 시간에 같은 요청을 반복함 (문의 제출 rate limit). 화면은 입력을 남긴 채 같은 문구를 보인다 */
    TOO_MANY_REQUESTS(429, "잠시 후 다시 시도해 주세요."),
    /** 캘린더 OAuth state 가 만료·변조됐거나 로그인 계정과 다름 (specs/calendar) */
    CALENDAR_AUTHORIZATION_INVALID(400, "캘린더 연동 인증이 유효하지 않습니다."),
    /** 동의 화면에서 캘린더 권한을 끔 (specs/calendar) */
    CALENDAR_SCOPE_MISSING(400, "캘린더 권한이 필요합니다."),
    /** 이미 연동 완료 (specs/calendar) */
    CALENDAR_ALREADY_CONNECTED(409, "이미 캘린더가 연동되어 있습니다."),
    /** 연동·해제 작업이 진행 중 (specs/calendar) */
    CALENDAR_OPERATION_IN_PROGRESS(409, "캘린더 연동 작업이 진행 중입니다."),
    /** 해제 폐기 결과를 확인하지 못함 — 토큰은 남김 (specs/calendar) */
    CALENDAR_DISCONNECT_UNCONFIRMED(503, "캘린더 연동 해제를 완료했는지 확인하지 못했습니다."),
    STUDY_COPY_THUMBNAIL_CHANGED(409, "원본 썸네일이 변경되었습니다. 원본 썸네일을 다시 선택해 주세요."),
    STUDY_COPY_THUMBNAIL_FAILED(503, "원본 썸네일을 복사할 수 없습니다."),
    /** 외부 연동 실패 (구글 OAuth 미설정 등) */
    EXTERNAL_SERVICE_ERROR(503, "외부 서비스와 통신하지 못했습니다."),
    /** 회원 시간대 후보 집계 실패 — 빈 집계와 다르다. 화면은 이전 후보를 두고 재시도를 보인다 (specs/timezone §6) */
    TIME_ZONE_CANDIDATES_UNAVAILABLE(503, "회원 시간대 후보를 불러오지 못했습니다."),
    /** 예상하지 못한 서버 오류. 내부 사정은 절대 메시지에 담지 않는다 */
    INTERNAL_ERROR(500, "서버 오류가 발생했습니다.");

    private final int status;
    private final String defaultMessage;

    ErrorCode(int status, String defaultMessage) {
        this.status = status;
        this.defaultMessage = defaultMessage;
    }

    public int status() {
        return status;
    }

    public String defaultMessage() {
        return defaultMessage;
    }

    /**
     * 프레임워크가 던진 예외(HTTP 상태만 아는 것)를 우리 코드로 되돌린다. 매핑되는 코드가 없으면 4xx 는 {@link #INVALID_INPUT}, 그 외는
     * {@link #INTERNAL_ERROR}.
     */
    public static ErrorCode fromStatus(int status) {
        for (ErrorCode code : values()) {
            if (code.status == status) {
                return code;
            }
        }
        return status >= 400 && status < 500 ? INVALID_INPUT : INTERNAL_ERROR;
    }
}

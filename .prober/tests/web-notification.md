# 회원 웹 알림: 생성·조회·읽음·탈퇴 (BE)

대상: `GET·PUT·POST /api/me/notifications` (ST-056, [스펙](../../specs/web-notification/spec.md)). 화면(프론트)은 별도 작업이라 이 문서는 API 와 DB 로 확인한다. stage 의 테스트 계정만 쓰고, `web-notification.enabled`(`WEB_NOTIFICATION_ENABLED=true`)가 켜져 있어야 한다. 토큰·이메일 등 실제 회원 정보는 결과에 적지 않는다. 화면 절차(배지·팝업·`?notification=` 처리)는 프론트가 붙은 뒤 추가한다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| WEBNOTI-01 | 캡틴이 스터디에 공지를 보내고(수신자 3명, 채널 디스코드만 선택) 수신자 계정으로 목록 조회 | 수신자 3명 각 `STUDY_NOTICE` 1건, 미선택 회원 0건. 공지 원문 조회 200 |
| WEBNOTI-02 | 같은 계정에 `PATCH …/participants` 로 반 이동 후 같은 요청을 한 번 더 | `STUDY_GROUP_CHANGED` 1건. 재저장은 추가 없음 |
| WEBNOTI-03 | 회차 3개를 한 번에 등록 | 그 분반 `ACTIVE` 명부에 `MEETINGS_ADDED` 1건(`count` 3). 같은 날짜로 다시 등록하면 409, 알림 없음 |
| WEBNOTI-04 | 행사 신청 확정·참가 불가·취소를 각각 처리 | 신청자에게 유형별 1건씩. 본인이 취소한 신청은 `cause=SELF` |
| WEBNOTI-05 | 행사 전체 취소 → 본인에게 취소 안내 메일 접수 | 취소 직후 `EVENT_CANCELLED`(`action.type=NAVIGATE`). 메일 접수 뒤 같은 알림 ID 가 `POPUP_EVENT_MAIL` 로 바뀌고 `readAt`·`deliverAt` 은 그대로. 메일을 또 보내도 최초 메일 유지 |
| WEBNOTI-06 | 알림 목록 60건 이상 계정으로 `limit=20` 이어보기 | 3페이지, `totalCount` 일정. 첫 조회 뒤 생긴 알림은 이어보기에 안 섞임. 1시간 지난 커서는 400 `NOTIFICATION_SNAPSHOT_EXPIRED` |
| WEBNOTI-07 | `PUT …/{id}/read` 를 두 번 호출 | 두 번 다 200, 응답의 `readAt` 은 최초 값 그대로. 남의 알림 ID 는 404 |
| WEBNOTI-08 | `POST …/read-all` 을 같은 `Idempotency-Key` 로 두 번, 사이에 새 알림 1건 생성 | 최초 범위만 읽음. 새 알림은 안 읽음. 같은 키로 재시도하는 사이 계정의 역할 범위(캡틴 해제 등)가 바뀌면 409 `NOTIFICATION_READ_ALL_SCOPE_CHANGED`. 재현: 캡틴 계정으로 첫 호출 → 같은 키로 재호출 전에 캡틴 역할을 해제 |
| WEBNOTI-09 | 일반 회원이 `category=MANAGEMENT` 요청 | 403 `NOTIFICATION_CATEGORY_NOT_ALLOWED`. 캡틴은 `availableCategories` 에 운영 포함 |
| WEBNOTI-10 | 신청서 제출 후 담당 캡틴 계정으로 조회·읽음. 백오피스(`bo_`) 토큰으로 `PUT …/read` | `STUDY_APPLICATION_RECEIVED` 1건(`action.type=ADMIN_TAB`). 읽음 호출 성공 |
| WEBNOTI-11 | 알림이 있는 회원이 탈퇴(`DELETE /api/me`) | 그 회원의 알림·대기 수신자·모두 읽음 행 즉시 삭제. 다른 회원 알림은 그대로. 공지 원문의 작성자명은 `탈퇴한 회원` |
| WEBNOTI-12 | 발생 건을 `FAILED` 로 만들어(전달 5회 실패 재현) 확인 | `FAILED` 로 바뀔 때 ERROR 운영 알람 한 번만. `PENDING` 으로 되돌리면 누락 회원만 보충, 이미 받은 회원은 중복 없음 |
| WEBNOTI-13 | 이름을 바꾼 스터디의 이전 알림 조회 | 알림의 스터디명은 생성 당시 이름 그대로 |
| WEBNOTI-14 | 스테이지 CORS · 쿠키: 백오피스 도메인에서 N24 알림 `PUT …/read` | 로그인 쿠키로 성공, 오리진 거절 없음 (스펙 A50) |
| WEBNOTI-15 | 모집 전 킥오프 등록·수정 후 공개. 이후 미래 킥오프 시간을 변경하거나 기존 킥오프가 없는 공개 스터디에서 처음 등록 | 초안·공개만으로는 0건. 공개 후 실제 등록·변경은 저장 당시와 전달 직전 모두 참여 중인 회원에게 각 1건. 반 이동자는 포함하고 중단자·뒤늦게 합류한 회원은 제외. 공통 일정에 분반명 없음 |
| WEBNOTI-16 | 클럽의 일별 회차 생성·출결 변경·회고 예약 보정 후 8월 기수 완주 처리. 같은 완주를 재처리 | N08~N14 발생 건 0건. 완료한 사용자마다 N06 1건. `cohortMonth`는 `2026-08`, 분반명 없음 |
| WEBNOTI-17 | 킥오프와 일반 회차 출결을 정정하고 전달 전에 한 명은 참여 중단, 다른 한 명은 완주 | 중단한 회원은 캡틴이어도 알림 0건. 본인 출석 탭을 볼 수 있는 회원은 변경한 회차마다 1건. 킥오프 출결에는 변경 당시 소속 일반 분반명 표시 |
| WEBNOTI-18 | 모두 읽음 최초 범위를 저장한 뒤 실제 변경 전 캡틴 권한 해제. 별도로 같은 권한에서 90일이 지난 행과 뒤늦게 저장된 행으로 재시도 | 권한이 달라진 요청은 409, 읽음 변경 0건. 같은 권한에서 재시도해도 90일 경과분과 최초 대상 밖의 행은 그대로 유지 |
| WEBNOTI-19 | 문의를 작성한 회원이 탈퇴한 후 담당자가 첫 공개 답변 저장 | 답변은 정상 저장. N22 발생 건·수신자·웹 알림·알림용 제목 사본이 생기지 않음 |

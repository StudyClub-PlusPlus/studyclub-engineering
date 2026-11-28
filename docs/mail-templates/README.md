# 메일 템플릿 시안

알림 메일 문구의 **정본은 DB**(`NOTIFICATION_TEMPLATE`)다. 시안 HTML 은 **playground 안**
[`proto/mail/templates/`](../../frontend/apps/playground/src/proto/mail/templates/) 에 두고, 디자이너는 playground 「운영 콘솔 → 알림 → 알림 템플릿」(`/proto/console/notifications/templates`)의 추가·수정 팝업에서 HTML 을 고치며 미리 본다.
웰컴메일 시안은 오너 승인 후 `V38__user_registered_email_html.sql` 로 적용했다(아래 「적용」).

| 템플릿 | 언제 | 제목 | 치환 변수 | 시안 원본 |
|---|---|---|---|---|
| `USER_REGISTERED` · `EMAIL` | 회원가입 직후 즉시 | `[StudyClub] 회원가입을 환영합니다` | `{{nickname}}` | [user-registered-email.html](../../frontend/apps/playground/src/proto/mail/templates/user-registered-email.html) |
| `STUDY_NOTICE` · `EMAIL` | 네비게이터가 반 공지를 보낼 때 | `[StudyClub] {{studyTitle}} 공지` | `{{studyTitle}}` `{{groupName}}` `{{senderName}}` `{{title}}` `{{body}}` | [study-notice-email.html](../../frontend/apps/playground/src/proto/mail/templates/study-notice-email.html) |
| `FEEDBACK_REPLIED` · `EMAIL` | 문의에 첫 답변을 등록할 때 (수정은 제외) | `[StudyClub] 문의에 답변이 등록됐어요` | `{{nickname}}` `{{feedbackUrl}}` | [feedback-replied-email.html](../../frontend/apps/playground/src/proto/mail/templates/feedback-replied-email.html) |
| `STUDY_APPLICATION_RECEIVED` · `EMAIL` | 새 스터디 신청 접수 시 담당 캡틴에게 (본인 신청 제외) | `[StudyClub] {{studyTitle}}에 새 신청이 도착했어요` | `{{studyTitle}}` `{{applicationsUrl}}` | [study-application-received-email.html](../../frontend/apps/playground/src/proto/mail/templates/study-application-received-email.html) |
| `EVENT_ANNOUNCEMENT` · `EMAIL` | 운영진이 행사 참가 확정자에게 안내 메일을 보낼 때 | `[StudyClub] {{eventTitle}} 안내` | `{{nickname}}` `{{eventTitle}}` `{{channel}}` `{{eventSchedule}}` `{{participation}}` `{{notice}}` (`{{notice}}` 필수) | [event-announcement-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-announcement-email.html) |
| `EVENT_CANCELLATION` · `EMAIL` | 운영진이 행사 취소 뒤 취소 안내 메일을 보낼 때 | `[StudyClub] {{eventTitle}} 행사 취소 안내` | `{{nickname}}` `{{eventTitle}}` `{{notice}}` (`{{notice}}` 필수) | [event-cancellation-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-cancellation-email.html) |
| `EVENT_REGISTRATION_CONFIRMED` · `EMAIL` | 행사 참가가 확정될 때 (자동 확정 접수 · 운영진 확정 · 확정 방식 전환) | `[StudyClub] {{eventTitle}} 참가가 확정되었습니다` | `{{nickname}}` `{{eventTitle}}` `{{eventSchedule}}` `{{channel}}` `{{participation}}` | [event-registration-confirmed-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-registration-confirmed-email.html) |
| `EVENT_REGISTRATION_PENDING` · `EMAIL` | 운영진 확인 방식 행사에 신청이 접수될 때 | `[StudyClub] {{eventTitle}} 신청이 확인 대기 중입니다` | `{{nickname}}` `{{eventTitle}}` `{{eventSchedule}}` `{{channel}}` | [event-registration-pending-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-registration-pending-email.html) |
| `EVENT_REGISTRATION_DECLINED` · `EMAIL` | 운영진 참가 불가 · 행사 종료 자동 전환 | `[StudyClub] {{eventTitle}} 참가 결과를 안내드립니다` | `{{nickname}}` `{{eventTitle}}` `{{eventSchedule}}` `{{channel}}` | [event-registration-declined-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-registration-declined-email.html) |
| `EVENT_REGISTRATION_CANCELLED` · `EMAIL` | 운영진 개별 취소 · 크루 본인 취소 (행사 전체 취소는 제외) | `[StudyClub] {{eventTitle}} 신청이 취소되었습니다` | `{{nickname}}` `{{eventTitle}}` `{{eventSchedule}}` `{{channel}}` | [event-registration-cancelled-email.html](../../frontend/apps/playground/src/proto/mail/templates/event-registration-cancelled-email.html) |

- 시안 원본은 `{{nickname}}` 이 그대로 있는 **DB 에 들어갈 본문**이다. 제목·치환 변수는 위 표를 참고한다
- 행사 여섯 조건은 표의 변수만 쓸 수 있다. 서버가 템플릿을 저장할 때 다른 변수 · 괄호 안 공백(`{{ notice }}`) · 빠진 `{{notice}}` 를 거절한다 ([event-mail 「템플릿 검증」](../../specs/event-mail/spec.md#템플릿-검증-notification-스펙에-더한다))
- 추가·수정 팝업의 **본문 편집 → 미리보기**로 HTML 을 확인한다. 치환 변수는 예시 값으로 바꾸지 않고 원문 그대로 표시한다. 회원가입·문의 회신 시안은 기본 예시로 불러오며, 다른 시안은 본문 편집 칸에 붙여 넣어 확인할 수 있다
- 프로토에서 추가·저장한 템플릿은 브라우저에 보존된다. 실제 서비스에 반영할 HTML은 본문 편집 칸에서 복사해 시안 파일에 옮긴다. 브라우저 저장은 DB 반영이 아니다
- 삭제한 기본 템플릿도 삭제 상태를 보존하며, 새로고침 때 자동으로 복구하지 않는다. 같은 조건의 템플릿을 직접 추가하면 다시 사용할 수 있다
- playground 는 DB 를 읽지 않는다. DB 에 지금 무엇이 있는지는 백오피스 「알림 템플릿」에서 본다

행사 안내는 알림 템플릿에 공통 HTML 프레임 하나를 등록하고, 행사 상세의 **안내 메일 보내기**에서 운영진이 내용만 입력한다. `{{notice}}`에 그 내용이 들어가며 참여 안내보다 먼저 표시한다. 행사 작성창은 등록된 첫 행사 안내 템플릿을 자동 사용한다. 작성창·이력의 미리보기에는 행사명·작성 내용·일정·대상별 참여 안내를 채우고 `{{nickname}}`만 원문으로 표시하며 참가자를 선택하지 않는다. 알림 템플릿 관리 자체의 미리보기는 모든 변수를 원문으로 유지한다. 워드마크·인사말·푸터는 공통 틀에 두고, 보내기를 누를 때 행사명·일정·참여 안내·닉네임을 채운 이력을 생성한다. 서버 구현과 여섯 조건의 기본 템플릿은 [event-mail 스펙](../../specs/event-mail/spec.md)과 `V70__event_mail_templates.sql` 이 맡는다 (아래 「행사 메일 적용」). 행사 여섯 조건은 같은 조건의 템플릿이 여럿이어도 ID 가 가장 작은 한 건만 쓴다.

문의 회신 시안은 가입메일의 카드·버튼 디자인을 사용한다. 답변 본문·첨부 이미지·캡틴 메모는 메일에 넣지 않고, 로그인 후 해당 문의의 답변을 확인하도록 안내한다. `{{feedbackUrl}}` 은 `NOTIFICATION_SITE_BASE_URL` 과 `/ko/my/feedbacks/{id}` 로 만든 전체 URL 이다. `V52__feedback_replied_email.sql` 이 같은 HTML을 등록하고, 첫 회신 트랜잭션에서 알림을 예약한다.

행사 취소 시에는 취소 직전 확인 대기·참가 확정 신청자를 저장한다. 취소 안내 작성창을 닫거나 새로고침해도 빨간색 **취소 안내 메일 보내기** 버튼으로 같은 대상에게 다시 안내할 수 있다. 기존 개별 취소·참가 불가 신청자는 포함하지 않는다.

개별 자동 알림과 운영진 안내의 개인별 본문은 신청자 프로필 시간대로 일정을 표시한다. 시간대가 없는 이전 신청은 행사 기준 시간대를 사용한다. 운영진의 공통 미리보기는 운영자 프로필 시간대를 사용하며, 개인별 본문은 생성 당시 값을 보존한다.

## 제목 규칙

모든 알림 메일 제목은 **`[StudyClub] 무엇`** 이다.

| 좋다 | 나쁘다 | 왜 |
|---|---|---|
| `[StudyClub] 회원가입을 환영합니다` | `StudyClub에 오신 걸 환영합니다` | 받은편지함 목록에서 보낸 곳이 맨 앞에 와야 한다 |
| `[StudyClub] DDIA 2판 신청이 접수됐어요` | `[StudyClub] 안내` | 「무엇」은 열기 전에 내용을 알 수 있게 — 스터디 이름 같은 구체값을 넣는다 |
| `[StudyClub] 내일 20:30 첫 모임이 있어요` | `[StudyClub] 🔔 중요!! 꼭 확인` | 이모지·느낌표·「중요」 는 스팸 점수를 올린다 |

- 대괄호 안은 서비스 이름 **`StudyClub` 고정** — 기능명(`[출석]`)·환경명(`[stage]`)을 넣지 않는다
- 「무엇」은 40자 안 · 마침표 없음 · 해요체/합니다체는 본문과 맞춘다
- 치환 변수(`{{studyTitle}}` 등)는 「무엇」 안에만 쓴다 — 제목은 이스케이프하지 않는 텍스트다
- HTML 본문의 `<title>` 도 제목과 같은 문자열로 둔다

## 본문 — 가입메일을 기준으로 쓴다

새 메일은 **[user-registered-email.html](../../frontend/apps/playground/src/proto/mail/templates/user-registered-email.html) 를 복사해서** 시작한다 — 같은 폴더에 새 파일을 두고 위 시안 목록에 제목·치환 변수·파일 링크를 추가한다. HTML 은 알림 템플릿 팝업에 붙여 넣어 미리 본다. 구조를 새로 짜지 않는다.

```
워드마크 (ink, 18px 굵게)  ← 그대로
┌ 카드 (상단 4px primary 줄) ┐
│ 라벨 (primary, 13px)       │ ← 「회원가입 완료」 처럼 이 메일의 종류
│ 제목 (ink, 24px, 굵게)      │ ← 인사 + 핵심 한 줄
│ 본문 (secondary, 16px)      │
│ [버튼 하나] (primary, 16px) │ ← 행동은 하나만. 두 번째는 본문 링크로
│ ─ 구분선 ─                  │
│ 문의 · 서명 (14px)          │
└────────────────────────────┘
수신 사유 고지 (12px)        ← 그대로, 내용만 이 메일에 맞게
```

- preheader(받은편지함 미리보기 문구, 숨김 div)를 반드시 채운다 — 비워 두면 본문 첫 줄이 미리보기로 나간다
- 버튼은 표 셀로 그린 버튼만 쓴다(이미지 버튼 금지)
- 트랜잭션 메일(가입·신청·출석)에는 홍보 문구를 넣지 않는다

## 시안 규칙 (메일 클라이언트 호환)

- 표(`<table>`) 레이아웃 · 모든 스타일 인라인 · 폭 600px(좁은 화면은 100%). `<style>` 블록에 기대지 않는다 — 네이버 메일·일부 Gmail 뷰가 지운다
- 글꼴은 웹폰트를 쓰지 않는다: `-apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', '맑은 고딕', 'Noto Sans KR', sans-serif`
- 색은 디자인 토큰(`frontend/packages/design/tokens.css`)의 값을 그대로 옮긴다 — primary `#5267D8`, ink `#282A43`, secondary `#626476`, border `#E2E1E9`, 바탕 `#F5F7FF`
- 로고는 이미지 대신 글자 워드마크 — 이미지 차단이 기본인 메일함에서도 보인다
- 라이트 고정(`color-scheme: light`)

## 적용 (2026-10-16 · V38)

HTML 본문은 아래 세 가지와 **같이** 나가야 깨지지 않는다 — 한 PR 에 넣었다. 규칙 정본은 [notification 스펙 §본문 형식](../../specs/notification/spec.md#본문-형식--html--텍스트-대체본).

1. **발송기 multipart** — `SesMailClient` 는 본문이 `<` 로 시작하면 `Body.html` + `Body.text`(태그를 걷은 대체본, `MailBody.toPlainText`)를 보낸다
2. **치환 값 HTML 이스케이프** — `NotificationTemplateRenderer` 가 HTML 템플릿이면 `& < > " '` 를 이스케이프해서 끼운다
3. **백오피스 템플릿 상세** — HTML 본문은 샌드박스 iframe 으로 보여 준다(텍스트 본문은 기존 `<pre>`)

- **stage 는 Flyway 가 꺼져 있다**(Hibernate `update`). V38 이 돌지 않으므로 같은 본문을 손으로 한 번 넣는다 — stage 에는 V14 시딩도 안 돌아
  행 자체가 없으므로 "없으면 INSERT, 있으면 UPDATE" 로 쓴다
- 새 템플릿을 HTML 로 만들 때도 같은 순서다: playground `templates/` 에 시안 → 알림 템플릿 팝업의 미리보기로 확인 → `V{n}` 마이그레이션(작은따옴표는 두 번)

## 행사 메일 적용 (V70)

- 행사 메일 여섯 조건(`EVENT_ANNOUNCEMENT` · `EVENT_CANCELLATION` · `EVENT_REGISTRATION_PENDING` · `_CONFIRMED` · `_DECLINED` · `_CANCELLED`)의 첫 템플릿은 `backend/notification/src/main/resources/db/migration/V70__event_mail_templates.sql` 이 넣는다. 제목은 위 표, 본문은 표의 시안 HTML 과 같다
- 스키마는 앞 번호가 맡는다: `V68__create_event_mail.sql`(domain, `EVENT_MAIL` · `EVENT_MAIL_RECIPIENT`) · `V69__notification_template_snapshot.sql`(notification, `NOTIFICATION.SUBJECT_TEMPLATE` · `BODY_TEMPLATE`)
- 각 조건은 같은 조건의 `EMAIL` 템플릿이 이미 있으면 넣지 않는다(`INSERT … SELECT … WHERE NOT EXISTS`). 운영에서 고친 문구를 덮어쓰지 않는다
- **stage 는 Flyway 가 꺼져 있다.** 테이블 · 컬럼은 Hibernate(`update`)가 만들고, 템플릿은 코드를 배포한 뒤 V70 SQL 을 손으로 한 번 실행한다. 같은 조건 템플릿이 있으면 건너뛰므로 두 번 실행해도 중복되지 않는다
- 시안을 고치면 시안 파일 → 알림 템플릿 팝업 미리보기 → 새 `V{n}` 마이그레이션 순서다. 이미 적용한 V70 파일은 고치지 않는다

## 문의 회신 배포

- `NOTIFICATION_SITE_BASE_URL` 을 명시하면 그 주소가 우선한다. 없으면 기존 `APP_ENV` 에 따라 로컬(`local`, 미설정 포함) `http://localhost:4700`, stage `https://stage.studyclub.life`, 운영(`production`) `https://studyclub.life` 를 사용한다. 다른 환경 이름은 주소를 명시해야 한다. 프로토의 localhost:4713 주소를 넣지 않는다.
- #373 문의 구현을 포함한다. 운영 `main`의 최신 버전 V49 다음으로 V50(복수 템플릿) · V51(문의 테이블) · V52(회신 메일 시드)를 적용한다. 운영에 포함되지 않았던 V46·V47·V48의 번호를 정리한 것으로, 이미 배포된 V1~V45·V49 파일은 바꾸지 않는다.
- 이전 PR 버전의 V46·V47·V48을 **로컬 Flyway DB에 직접 적용했다면**, 새 번호로 실행하기 전에 해당 로컬 DB의 적용 이력을 확인한다. 기존 파일의 이름 변경만으로 그 DB의 이력이 바뀌지는 않는다. stage는 Flyway를 사용하지 않아 적용 이력 변경이 필요 없다.
- Flyway 를 쓰는 환경은 V50·V51·V52를 적용한다. stage 는 Hibernate 가 문의 테이블을 만들고, `backend/notification/src/main/resources/db/migration/V52__feedback_replied_email.sql` 을 한 번 실행해 템플릿을 등록한다. 또는 백오피스 알림 템플릿에서 「문의 회신」 조건으로 같은 제목·HTML을 등록한다. 기존 문의 회신 템플릿이 있으면 중복 등록하거나 덮어쓰지 않는다.
- HTML과 기존 메일 클라이언트의 일반 텍스트 대체본을 함께 보낸다. 과거 문의를 대상으로 알림을 생성하는 작업은 없다.

### 스터디 신청 알림 적용

- 새 조건은 `STUDY_APPLICATION_RECEIVED`다. 수신자는 현재 담당 캡틴이며 신청자 개인정보는 넣지 않는다. 가입메일의 카드·버튼 구조를 사용한다.
- `{{applicationsUrl}}`은 공용 설정 `app.back-office-base-url` + `/studies/{studyId}?tab=crew`다. `BACK_OFFICE_BASE_URL` 환경변수로 지정하며 로그인 허용 주소 목록은 사용하지 않는다. stage는 `https://back-office-stage.studyclub.life`, 운영은 `https://back-office.studyclub.life`다. 로컬 Docker Compose는 `http://localhost:4701`을 기본으로 주입한다.
- `V72__study_application_received_email.sql`이 시안과 같은 HTML을 등록한다. 기존 같은 조건이 있으면 덮어쓰거나 추가하지 않는다. 과거 신청은 발송하지 않는다.
- stage는 Flyway off다. 배포 후 **스터디 신청 알림** 조건으로 제목과 시안 HTML을 백오피스에서 한 번 등록하거나 V72을 수동 적용한다. 기존 조건이 있으면 중복 등록하지 않는다.
- 템플릿을 지워도 신청은 계속 접수된다. 개별 로그와 운영 WARN을 확인한다. 같은 조건에 여러 템플릿을 등록하면 모두 발송한다.

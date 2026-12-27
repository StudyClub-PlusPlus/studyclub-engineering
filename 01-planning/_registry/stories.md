# Story 레지스트리 (SoT)

> Story 의 **유일한 마스터**. PRD 는 이 표의 투영이다.
> 행을 삭제하지 않는다 — 폐기는 상태를 `폐기`로 바꾸고 비고에 사유를 적는다.

<!-- NUMBER LEDGER — 모든 ID의 단일 발급처. 수동 편집 금지(에이전트가 갱신). -->
| prefix | next |
|---|---|
| ST | 59 |
| EP | 1 |
| FN | 1 |
| IA | 48 |
| SRC | 1 |
| POL | 14 |

<!--
발급 절차: next 값을 읽어 ID 를 만들고, 같은 커밋에서 next 를 +1 한다.
단조 증가 — 폐기된 번호를 회수하지 않는다.
-->

## Stories

> 2026-10-06 `planning/` 의 PRD 를 이 폴더로 옮기며 노션 유저스토리 전체를 등재했다. PRD 칸이 빈 행은 아직 기획서가 없다.
>
> **상태 칸은 비워 둔다** — 기획완료·개발중·배포완료는 문서로 확인할 수 없는 값이라 적지 않는다.
> 채울 수 있는 것은 PRD 파일이 실재하는지와 프로토가 떠 있는지 둘뿐이다.
>
> **화면** — 어느 페이지가 어떤 Story 를 구현하는지는 [IA 「페이지별 유저스토리」](informationarchitecture.md#페이지별-유저스토리)에 있다.
>
> **Spec 칸** — 이 Story 를 구현하는 `specs/{도메인}/spec.md`. 개발은 이 행에서 PRD · 프로토 · Spec 으로 갈라져 들어간다.
> 스펙 쪽은 머리의 `Story PRD:` 로 거꾸로 가리킨다. 스토리 없는 인프라 스펙(관측·이벤트·인가 가드 등)은 여기 없다.

| ID | 정규문장 | Actor | PRD | 프로토 | Spec | 상태 | 비고 |
|---|---|---|---|---|---|---|---|
| ST-001 | 캡틴은 스터디를 등록할 수 있다. | 캡틴 | [PRD](../stories/study-create/PRD.md) | [콘솔 › 스터디](https://playground.studyclub.life/proto/console/studies) | [study](../../specs/study/spec.md) · [discord-study-link](../../specs/discord-study-link/spec.md) | | |
| ST-002 | 캡틴은 운영 현황을 한 화면에서 볼 수 있다. | 캡틴 | [PRD](../stories/console-dashboard/PRD.md) | [콘솔 › 대시보드](https://playground.studyclub.life/proto/console) | [dashboard](../../specs/dashboard/spec.md) · [attendance](../../specs/attendance/spec.md) | | 집계·API 는 주현님 명세(PR #90)와 맞춘다 |
| ST-003 | 캡틴은 개별 스터디의 운영 현황을 볼 수 있다. | 캡틴 | [PRD](../stories/study-detail/PRD.md) | [콘솔 › 스터디 상세](https://playground.studyclub.life/proto/console/studies/1) | [study](../../specs/study/spec.md) | | |
| ST-004 | 캡틴은 등록된 스터디를 수정·삭제할 수 있다. | 캡틴 | [PRD](../stories/study-edit/PRD.md) | [콘솔 › 정보 탭](https://playground.studyclub.life/proto/console/studies/1) | [study](../../specs/study/spec.md) | | 수정은 네비게이터도 가능 |
| ST-005 | 크루는 Google 계정으로 로그인하고 온보딩을 마칠 수 있다. | 크루 | [PRD](../stories/crew-google-login-onboarding/PRD.md) | [로그인](https://playground.studyclub.life/proto/core/ko/login) | [auth-google-login](../../specs/auth-google-login/spec.md) · [user-onboarding](../../specs/user-onboarding/spec.md) | | |
| ST-006 | 크루는 스터디를 키워드로 검색하고 카테고리별로 나눠 볼 수 있다. | 크루 | [PRD](../stories/crew-browse-studies/PRD.md) | [스터디 목록](https://playground.studyclub.life/proto/core/ko/studies) | [study](../../specs/study/spec.md) · [study-recruit-status](../../specs/study-recruit-status/spec.md) | | 노션 스토리 2건(키워드 검색 · 카테고리별 보기)을 한 PRD 로 |
| ST-007 | 크루는 스터디 상세 정보를 볼 수 있다. | 크루 | [PRD](../stories/crew-view-study-detail/PRD.md) | [스터디 상세](https://playground.studyclub.life/proto/core/ko/studies/1) | [study](../../specs/study/spec.md) | | |
| ST-008 | 크루는 스터디 신청 폼을 제출할 수 있다. | 크루 | [PRD](../stories/crew-submit-application/PRD.md) | [스터디 상세 › 신청하기](https://playground.studyclub.life/proto/core/ko/studies/1) | [study-application](../../specs/study-application/spec.md) | | ZAPP #220 — 2026-11-21 회의 사용성 제보로 스터디 소개 접기와 완료 창의 다음 길 둘을 반영 |
| ST-009 | 크루는 참여 중인 스터디를 모아 볼 수 있다. | 크루 | [PRD](../stories/crew-joined-studies/PRD.md) | [내 스터디](https://playground.studyclub.life/proto/core/ko/my/joined) | [my-studies](../../specs/my-studies/spec.md) | | |
| ST-010 | 크루는 스터디별 출석 기록을 볼 수 있다. | 크루 | [PRD](../stories/crew-view-attendance-record/PRD.md) | [내 스터디 › 스터디 일정 › 출석](https://playground.studyclub.life/proto/core/ko/my/joined) | [attendance](../../specs/attendance/spec.md) | | 스터디 일정 출석 탭의 크루 보기 |
| ST-011 | 크루는 발표자를 신청할 수 있다. | 크루 | [PRD](../stories/crew-apply-presenter/PRD.md) | [내 스터디 › 스터디 일정](https://playground.studyclub.life/proto/core/ko/my/joined) | [study-meeting](../../specs/study-meeting/spec.md) | | |
| ST-012 | 크루는 프로필을 수정할 수 있다. | 크루 | [PRD](../stories/crew-edit-profile/PRD.md) | [마이페이지](https://playground.studyclub.life/proto/core/ko/my) | [profile-edit](../../specs/profile-edit/spec.md) · [user-onboarding](../../specs/user-onboarding/spec.md) | | |
| ST-013 | 크루는 회원에서 탈퇴할 수 있다. | 크루 | [PRD](../stories/crew-leave/PRD.md) | [회원 탈퇴](https://playground.studyclub.life/proto/core/ko/my/leave) | [user-leave](../../specs/user-leave/spec.md) | | |
| ST-014 | 크루는 이용약관과 개인정보처리방침을 확인할 수 있다. | 크루 | [PRD](../stories/crew-view-terms-privacy/PRD.md) | [이용약관](https://playground.studyclub.life/proto/core/ko/terms) | | | |
| ST-015 | 네비게이터는 스터디 회차를 등록할 수 있다. | 네비게이터 | [PRD](../stories/navigator-register-sessions/PRD.md) | [내 스터디 › 스터디 일정](https://playground.studyclub.life/proto/core/ko/my/joined) | [study-meeting](../../specs/study-meeting/spec.md) | | 일정 · 출석 · 규칙 · 킥오프 |
| ST-016 | 네비게이터는 스터디별 공지를 등록할 수 있다. | 네비게이터 | [PRD](../stories/navigator-study-notice/PRD.md) | [내 스터디 › 스터디 일정 › 공지](https://playground.studyclub.life/proto/core/ko/my/joined) | [study-notice](../../specs/study-notice/spec.md) | | 「등록」은 반 팀원에게 메일·디스코드로 **보내는 것**으로 정했다 ([POL-0010](policies/POL-0010-study-notice.md)). 멤버가 읽는 공지 목록은 없다 |
| ST-017 | 네비게이터는 스터디별 출석 상태를 수정할 수 있다. | 네비게이터 | [PRD](../stories/navigator-edit-attendance/PRD.md) | [내 스터디 › 스터디 일정 › 출석](https://playground.studyclub.life/proto/core/ko/my/joined) | [attendance](../../specs/attendance/spec.md) · [discord-attendance](../../specs/discord-attendance/spec.md) | | |
| ST-018 | 네비게이터는 참여자를 스터디에서 제명할 수 있다. | 네비게이터 | [PRD](../stories/navigator-withdraw-participant/PRD.md) | [내 스터디 › 스터디 일정 › 출석](https://playground.studyclub.life/proto/core/ko/my/joined) | [study-participant](../../specs/study-participant/spec.md) · [attendance](../../specs/attendance/spec.md) | | 화면은 「참여 중단」 — 하차·제명을 가르지 않는다. 되돌리지 않는다 |
| ST-019 | 캡틴은 백오피스에 접근할 수 있다. | 캡틴 |  |  | | 폐기 | Story 가 아니다 — 화면에서 하는 일이 아니라 모든 콘솔 화면에 걸리는 조건이다. 접근 판정은 [POL-0001](policies/POL-0001-roles.md), 로그인 흐름·에러는 [back-office-login](../../specs/back-office-login/spec.md) 소관 |
| ST-020 | 캡틴은 등록한 스터디를 공개할 수 있다. | 캡틴 | [PRD](../stories/captain-publish-study/PRD.md) | [콘솔 › 스터디](https://playground.studyclub.life/proto/console/studies) | [study](../../specs/study/spec.md) | | |
| ST-021 | 캡틴은 기존 스터디를 재등록할 수 있다(기수제). | 캡틴 | [PRD](../stories/captain-reregister-cohort/PRD.md) | [콘솔 › 스터디 상세(클럽) › 다음 달 기수 만들기](https://playground.studyclub.life/proto/console/studies/11) | [study](../../specs/study/spec.md) · [club-cohort](../../specs/club-cohort/spec.md) | | 클럽은 버튼 하나로 다음 달 기수 · 이어서 참여(ST-045 합침) (POL-0012) |
| ST-022 | 캡틴은 모든 스터디의 리스트를 볼 수 있다. | 캡틴 | [PRD](../stories/captain-list-all-studies/PRD.md) | [콘솔 › 스터디](https://playground.studyclub.life/proto/console/studies) | [study](../../specs/study/spec.md) · [study-recruit-status](../../specs/study-recruit-status/spec.md) | | |
| ST-023 | 캡틴은 스터디 신청용 폼을 작성할 수 있다. | 캡틴 | [PRD](../stories/captain-application-form/PRD.md) | [콘솔 › 스터디 상세 › 신청 폼](https://playground.studyclub.life/proto/console/studies/1) | [study-application](../../specs/study-application/spec.md) | | |
| ST-024 | 캡틴은 스터디 신청서 결과를 모아볼 수 있다. | 캡틴 | [PRD](../stories/captain-application-results/PRD.md) | [콘솔 › 스터디 상세 › 신청 결과](https://playground.studyclub.life/proto/console/studies/1) | [study-application](../../specs/study-application/spec.md) | | |
| ST-025 | 캡틴은 스터디 신청자를 보고 반을 결정할 수 있다. | 캡틴 | [PRD](../stories/captain-assign-classes/PRD.md) | [콘솔 › 스터디 상세 › 신청자](https://playground.studyclub.life/proto/console/studies/1) | [study-group](../../specs/study-group/spec.md) | | |
| ST-026 | 캡틴은 개별 스터디의 참석자를 볼 수 있다. | 캡틴 | [PRD](../stories/captain-view-attendees/PRD.md) | [콘솔 › 스터디 상세 › 신청자](https://playground.studyclub.life/proto/console/studies/1) | [study-group](../../specs/study-group/spec.md) · [admin-users](../../specs/admin-users/spec.md) | | |
| ST-027 | 캡틴은 스터디별 출석명부를 볼 수 있다. | 캡틴 | [PRD](../stories/captain-view-attendance-roster/PRD.md) | [콘솔 › 스터디 상세 › 출석](https://playground.studyclub.life/proto/console/studies/1) | [attendance](../../specs/attendance/spec.md) | | |
| ST-028 | 캡틴은 전체 회원 리스트를 조회할 수 있다. | 캡틴 | [PRD](../stories/captain-list-users/PRD.md) | [콘솔 › 유저](https://playground.studyclub.life/proto/console/users) | [admin-users](../../specs/admin-users/spec.md) | | |
| ST-029 | 캡틴은 유저에게 서로 다른 역할과 권한을 줄 수 있다. | 캡틴 | [PRD](../stories/captain-grant-roles/PRD.md) | [콘솔 › 유저](https://playground.studyclub.life/proto/console/users) | [admin-users](../../specs/admin-users/spec.md) | | |
| ST-030 | 캡틴은 알림 템플릿을 추가, 수정, 삭제할 수 있다. | 캡틴 | [PRD](../stories/notification-template/PRD.md) | [콘솔 › 알림 › 알림 템플릿](https://playground.studyclub.life/proto/console/notifications/templates) | [notification](../../specs/notification/spec.md) | | 프로토는 보기·추가·수정·삭제. 수정·삭제 API 는 미구현 |
| ST-031 | 캡틴은 알림 발송 이력을 볼 수 있다. | 캡틴 |  |  | | 폐기 | ST-030 에 합쳤다가 다시 갈랐다 — 지금은 ST-032 |
| ST-032 | 캡틴은 알림 발송 이력을 조회할 수 있다. | 캡틴 | [PRD](../stories/notification-history/PRD.md) | [콘솔 › 알림 › 발송 이력](https://playground.studyclub.life/proto/console/notifications) | [notification](../../specs/notification/spec.md) | | 실패 건 재발송 포함 |
| ST-033 | 캡틴은 스터디클럽 웹사이트에 공지를 올릴 수 있다. | 캡틴 | [PRD](../stories/captain-post-notice/PRD.md) | [콘솔 › 공지](https://playground.studyclub.life/proto/console/notices) | [site-notice](../../specs/site-notice/spec.md) | | 스터디별 공지(ST-016)와 다르다 |
| ST-034 | 크루는 스터디클럽 공지를 확인할 수 있다. | 크루 | [PRD](../stories/crew-view-notices/PRD.md) | [사이트 › 공지](https://playground.studyclub.life/proto/core/ko/notices) | [site-notice](../../specs/site-notice/spec.md) | | 비로그인 방문자도 본다. ST-033 과 같은 데이터 |
| ST-035 | 크루는 캡틴에게 문의/오류신고를 제출할 수 있다. | 크루 | [PRD](../stories/crew-submit-feedback/PRD.md) | [사이트 › 내 문의](https://playground.studyclub.life/proto/core/ko/my/feedbacks) | | | 로그인 필수. 스펙 없음 — API·테이블부터 |
| ST-036 | 캡틴은 유저가 제출한 문의/오류신고를 조회할 수 있다. | 캡틴 | [PRD](../stories/captain-view-feedbacks/PRD.md) | [콘솔 › 문의·오류 신고](https://playground.studyclub.life/proto/console/feedbacks) | | | 상태 · 회신 · 캡틴 전용 메모. 회신 알림은 알림 조건 「문의 회신」 |
| ST-037 | 캡틴은 행사를 등록하고 신청자의 참가를 확정할 수 있다. | 캡틴 | [PRD](../stories/captain-manage-events/PRD.md) | 행사 목록·운영 시안 | [event](../../specs/event/spec.md) · [event-status](../../specs/event-status/spec.md) · [event-participant](../../specs/event-participant/spec.md) · [event-mail](../../specs/event-mail/spec.md) | | 플레이그라운드 검토 단계. event 는 등록·수정·목록·상세, event-status 는 모집 마감·재모집·행사 취소, event-participant 는 참가자 처리·종료 자동 전환·탈퇴 처리(신청 테이블은 공통 신청 PR #516, V62), event-mail 은 안내·취소 안내 메일·이력·행사 알림 템플릿·재발송 검증. 후속 셋은 스펙확정(plan·tasks 작성, 구현 전) |
| ST-038 | 크루는 행사에 신청하고 참가 확정 상태를 확인할 수 있다. | 크루 | [PRD](../stories/crew-apply-event/PRD.md) | 행사 목록·신청 시안 | [event-registration](../../specs/event-registration/spec.md) | | 플레이그라운드 검토 단계. 스펙은 사이트 목록·상세·신청·본인 취소·내 행사(스펙작성중, PR #508 리뷰 반영) |
| ST-039 | 크루는 미팅이 끝나면 회고를 남기고 같은 반 회고에 공감할 수 있다. | 크루 | [PRD](../stories/crew-write-meeting-retro/PRD.md) | 스터디 일정 › 회고 시안 | [meeting-retro](../../specs/meeting-retro/spec.md) | | ZAPP 기획 「스터디 미팅 회고」. 소감(S-03) · 👍(F-06)는 기획 항목에 반영(11-21 승인). 보기 전환(S-04) 삭제와 F-01~F-04 수정은 승인 대기(#123). core-front 화면 · API 연결(#120 · #125) |
| ST-040 | 네비게이터는 반의 회차별 회고 작성 현황을 볼 수 있다. | 네비게이터 | [PRD](../stories/navigator-view-meeting-retros/PRD.md) | 스터디 일정 › 회고 시안 | [meeting-retro](../../specs/meeting-retro/spec.md) | | 담당 캡틴도 같은 화면 (회고는 쓰지 않음) |
| ST-041 | 캡틴은 백오피스에서 스터디 미팅 회고를 모아 볼 수 있다. | 캡틴 | [PRD](../stories/captain-collect-meeting-retros/PRD.md) | 콘솔 › 회고 시안 | [meeting-retro](../../specs/meeting-retro/spec.md) | | 열람 전용. 보류(12-01) — 필요한지 정하기 전이라 프로토에만, 백오피스 앱 · API 개발 안 함 |
| ST-042 | 캡틴은 종료된 스터디를 복제해 새 스터디를 등록할 수 있다. | 캡틴 | [PRD](../stories/captain-reuse-ended-study/PRD.md) | 콘솔 › 스터디 등록·상세 | [study](../../specs/study/spec.md) | | ENDED · CLOSED |
| ST-043 | 캡틴은 클럽 기수의 월간 출석부를 입력할 수 있다. | 캡틴 | [PRD](../stories/captain-club-monthly-attendance/PRD.md) | [콘솔 › 스터디 상세(클럽) › 출석](https://playground.studyclub.life/proto/console/studies/11?tab=attendance) | [club-cohort](../../specs/club-cohort/spec.md) · [attendance](../../specs/attendance/spec.md) | | 구글 시트와 같은 날짜 판 — 캡틴 입력 |
| ST-044 | 크루는 클럽 기수의 출석 판을 볼 수 있다. | 크루 | [PRD](../stories/crew-my-club/PRD.md) | [사용자 사이트 › 스터디 일정(클럽)](https://playground.studyclub.life/proto/core/ko/my/joined/11/schedule) | [club-cohort](../../specs/club-cohort/spec.md) | | 캡틴 출석부와 같은 판 · 보기만. 탭은 출석 · 공지 |
| ST-045 | 캡틴은 지난 기수를 끝까지 마친 참여자를 다음 기수로 이어 받을 수 있다. | 캡틴 | [PRD](../stories/captain-carry-over-club-members/PRD.md) | | | | **ST-021 에 합침** (2026-11-29) — 다음 달 기수 창의 「이어서 참여」 |
| ST-046 | 캡틴은 신청자의 참여 가능 요일로 자동 제안된 반 편성안을 확인하고 적용할 수 있다. | 캡틴 | [PRD](../stories/captain-suggest-classes/PRD.md) | [콘솔 › 스터디 상세 › 신청자 › 반 편성안 만들기](https://playground.studyclub.life/proto/console/studies/1) | [study-group](../../specs/study-group/spec.md) | | ZAPP #145. 기획 · 프로토는 R1, 구현은 R2. 편성은 규칙만으로 하고 LLM 보조는 ZAPP #166 결정 뒤. ST-025 참여 가능 시간 표의 후속 — 같은 가능 시간 가정([share 12-02](../../docs/share/2026-12-02-workday-availability.md)) |
| ST-047 | 캡틴은 AI 가 만든 회차 일정안을 확인하고 한 번에 등록할 수 있다. | 캡틴 |  |  | [study-meeting](../../specs/study-meeting/spec.md) | | R1 · ZAPP #151. 번호만 먼저 받았다 |
| ST-048 | 캡틴은 스터디를 등록할 때 AI 로 썸네일과 상세 설명 초안을 만들 수 있다. | 캡틴 |  |  | [study](../../specs/study/spec.md) | | R1 · ZAPP #163. 번호만 먼저 받았다 |
| ST-049 | 캡틴은 스터디의 모집과 진행을 따로 켜고 끌 수 있다. | 캡틴 |  | [콘솔 › 스터디 상세 머리 › 모집 즉시 마감 · 추가 모집 열기](https://playground.studyclub.life/proto/console/studies/1) | [study-recruit-status](../../specs/study-recruit-status/spec.md) | 스펙작성중 | R1 · ZAPP #147 · 결정 #D20. 2026-12-11 구현 — 진행은 날짜, 모집은 마감일 · 정원 + 즉시 마감 · 추가 모집(새 회차). 사이트 「시작 예정」 탭. ST-050 · ST-051 의 전제 |
| ST-050 | 크루는 이미 시작한 스터디에 중간에 신청해 참여할 수 있다. | 크루 |  |  | [study-application](../../specs/study-application/spec.md) · [attendance](../../specs/attendance/spec.md) | | R1 · ZAPP #104. 번호만 먼저 받았다. ST-049 다음 |
| ST-051 | 캡틴은 진행 중인 스터디에 회원을 초대할 수 있다. | 캡틴 |  |  | | | R1 추후 고려 · ZAPP #148. 번호만 먼저 받았다. ST-050 다음 |
| ST-052 | 네비게이터는 회차 상세 페이지에서 주간 진행을 이끌 수 있다. | 네비게이터 | [PRD](../stories/navigator-lead-meeting/PRD.md) | [내 스터디 › 회차 상세](https://playground.studyclub.life/proto/core/ko/my/joined) | [study-meeting](../../specs/study-meeting/spec.md) · [meeting-retro](../../specs/meeting-retro/spec.md) | | R1 · ZAPP #149. 1차는 목표(회차 제목) · 출석 |
| ST-053 | 크루는 끝난 스터디에 전체 후기를 남기고 다른 크루의 후기를 볼 수 있다. | 크루 |  |  | | | R1 · ZAPP #106. 번호만 먼저 받았다 |
| ST-054 | 크루는 관심 있는 스터디를 찜하고 모아 볼 수 있다. | 크루 |  |  | [study-bookmark](../../specs/study-bookmark/spec.md) | | R1 · ZAPP #105. 번호만 먼저 받았다. 화면은 IA-012 찜한 스터디 |
| ST-055 | 크루는 하고 싶은 스터디를 제안하고 다른 제안에 관심을 더할 수 있다. | 크루 |  |  | | | R1 · ZAPP #150. 번호만 먼저 받았다. 수요 확인 목록 포함 — 범위는 작업 시작 때 문의 |
| ST-056 | 크루는 내 알림을 확인하고 관련 내용을 열어 볼 수 있다. | 크루 | [PRD](../stories/crew-read-notifications/PRD.md) | 헤더 알림 · 내 알림함 | | | [POL-0013](policies/POL-0013-web-notification.md) · [인수 기준](../stories/crew-read-notifications/acceptance.md). Playground 프로토(39개 예시). 공통 킥오프·클럽 기수·오프라인 모두 읽음·필터 복귀 기준 반영 |
| ST-057 | 캡틴은 개별 회원의 상세 정보와 활동 이력을 조회할 수 있다. | 캡틴 | [PRD](../stories/captain-view-user-detail/PRD.md) | [콘솔 › 유저 상세](https://playground.studyclub.life/proto/console/users/alex) | [admin-users](../../specs/admin-users/spec.md) | | 유저 목록 이름 클릭 → 상세(프로필 · 직군/지역 · 스터디/클럽 · 행사 · 문의 · 권한 변경). 회고는 익명 정책으로 제외, 알림 이력 · 타 화면 진입 연결은 2차 |
| ST-058 | 캡틴은 사이트 헤더 프로필 메뉴에서 백오피스를 새 탭으로 열 수 있다. | 캡틴 | [PRD](../stories/captain-open-backoffice/PRD.md) | [사용자 사이트 › 헤더 프로필 메뉴](https://playground.studyclub.life/proto/core/ko/login?scenario=captain) | | | 접근 판정은 백오피스(POL-0001). 새 API 없음 |

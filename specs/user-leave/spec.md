# 회원 탈퇴 API Spec

> 웹 알림 삭제 연동([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md)): 탈퇴 시 개인 웹 알림과 전용 스냅샷을 즉시 삭제하고 회고 예약(`N14`)의 수신 대상에서 제외한다. 기존 운영용 이메일 발송 이력·감사 기록의 비식별화·보관 규칙은 유지한다.

> ERD: [ACCOUNT](../../docs/erd/ACCOUNT.md), [ACCOUNT_IDENTITY](../../docs/erd/ACCOUNT_IDENTITY.md), [ACCOUNT_CONSENT](../../docs/erd/ACCOUNT_CONSENT.md), [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md), [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md), [STUDY_REVIEW](../../docs/erd/STUDY_REVIEW.md), [STUDY_PROPOSAL](../../docs/erd/STUDY_PROPOSAL.md), [STUDY_PROPOSAL_INTEREST](../../docs/erd/STUDY_PROPOSAL_INTEREST.md), [STUDY_BOOKMARK](../../docs/erd/STUDY_BOOKMARK.md), [NOTIFICATION](../../docs/erd/NOTIFICATION.md)
> Story PRD: [회원 탈퇴](../../01-planning/stories/crew-leave/PRD.md)
> 프로토타입: `frontend/apps/playground/src/app/(proto)/proto/core/[locale]/my/leave` (`/proto/core/ko/my/leave`)
> 관련: [user-onboarding/spec.md](../user-onboarding/spec.md) — 완료 뒤 같은 계정 재가입은 온보딩 흐름 그대로 탄다. [notification/spec.md](../notification/spec.md) — NOTIFICATION 스냅샷 비식별화가 이 스펙과 맞물린다. [study-application/spec.md](../study-application/spec.md) — FORM_ANSWER.discordNickname 비식별화가 이 스펙과 맞물린다. `frontend/apps/playground/src/proto/core/lib/legal.ts` — 이용약관 제11조·개인정보처리방침 제4·9조 (법령상 보존 근거). [POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md) — 회원 데이터와 탈퇴 정책 (이 스펙과 같은 내용의 기획 정본). [feedback/spec.md](../feedback/spec.md#탈퇴-때) — 문의 첨부 이미지 파기가 이 스펙과 맞물린다.
> 생성일: 2026-09-19
> 갱신: 2026-10-31 — 문의 첨부 이미지는 탈퇴 때 파기하고, 문의 행은 첫 답변일부터 1년(미답변은 접수일부터 1년)까지만 보관한다 ([결정](../../docs/share/2026-10-31-feedback-retention.md))
> 상태: 스펙작성중

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| DELETE | `/api/me` | 로그인한 본인 계정을 즉시·영구 삭제 (탈퇴) | O | 구현완료 |
| GET | `/api/me/studies` | `specs/my-studies/spec.md` 가 정본인 기존 엔드포인트. 응답의 `relation`·`participantRole` 을 탈퇴 화면의 크루·네비게이터 목록에 재사용 | O | 구현완료 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

---

## 개요

마이페이지(내 정보 수정 맨 아래)에서 진입하는 지면형(모달 아님) 화면. 탈퇴 안내 → 탈퇴 사유(선택) →
역할별 진행 중인 스터디 안내 → (네비게이터로 맡은 스터디가 있으면 재확인) → 탈퇴 → 즉시 처리 → 홈.

- **유예 없음.** 탈퇴 요청이 성공하면 그 요청 안에서 계정과 관련 데이터가 바로 사라진다. "탈퇴 예약 후 N일 뒤 삭제" 같은 중간 상태는 두지 않는다.
- **막지 않는다.** 네비게이터(맡은 스터디의 `LEADER`)여도 서버는 탈퇴를 거부하지 않는다. 프론트가 한 번 더 확인만 받는다 — [정책 근거](#네비게이터-경고--왜-막지-않는가).
- **요청자를 가리지 않는다.** `SYSTEM_ROLE=ADMIN` 도 동일하게 처리한다. 최초 ADMIN 계정은 SQL 로 세우기로 되어 있어 캡틴이 0명이 되어도 복구 가능하다 — 별도 "마지막 관리자" 가드를 두지 않는다.
- **재가입 가능.** `ACCOUNT`·`ACCOUNT_IDENTITY` 를 물리 삭제하므로 같은 구글 계정으로 다시 로그인하면 `(ISSUER, sub)` 미존재 + 동일 이메일 없음(이메일도 같이 지워졌으므로) 경로를 타 신규 가입으로 이어진다([user-onboarding](../user-onboarding/spec.md) 그대로).

## 공통 사항

- **accountId**: 요청 파라미터가 아닌 JWT 의 Security Context(`authentication.getPrincipal()`)에서 추출한다. 다른 계정을 지정해서 지울 수 없다.
- **`@RequireOnboarding` 를 걸지 않는다.** 온보딩을 마치지 못한 계정도 스스로를 지울 수 있어야 한다 — "모든 탈퇴 요청을 그대로 처리한다"는 정책과, 온보딩 중단자가 계정을 영영 못 지우는 상태를 막기 위해서다.
- **500**: 모든 엔드포인트는 예기치 않은 서버 오류 시 `500 INTERNAL_ERROR` 를 반환할 수 있다.

---

## DELETE /api/me

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/me`
- **인증**: 필요 (온보딩 완료 여부 무관)
- **설명**: 로그인한 본인 계정을 사유(선택)와 함께 즉시 삭제한다. 되돌릴 수 없다.

### Request Body

```jsonc
{
  "reason": "NO_DESIRED_STUDY" // 선택. 생략하거나 null 이면 사유 없이 탈퇴
}
```

| 필드 | 타입 | 필수 | 제약 |
|------|------|------|------|
| reason | string \| null | 아니오 | `NO_DESIRED_STUDY` \| `PARTICIPATION_BURDEN` \| `OTHER` 중 하나. 그 외 값(자유 문장 포함)은 `400 INVALID_INPUT` |

- 자유 입력 사유 칸은 없다 — 집계용이라 정해진 값 셋 중 하나만 받는다.
- 사유는 **계정과 잇지 않고** 별도로 쌓는다 — [데이터 모델](#데이터-모델-변경) 참고.

### 처리 순서 (한 트랜잭션)

1. JWT principal 로 accountId 확인. 없으면 `401 UNAUTHORIZED`.
2. `reason` 값이 정해진 셋에 없으면 `400 INVALID_INPUT`.
3. `ACCOUNT` 조회. 없으면(이미 탈퇴 처리됨 — 중복 요청 등) `404 NOT_FOUND`.
4. 아래를 **한 트랜잭션**으로 처리한다 — 하나만 지워지고 하나는 남는 중간 상태를 두지 않는다:
   - `ACCOUNT_LEAVE_REASON` 1행 insert (`reason`, `createdAt=now`). accountId 는 담지 않는다.
   - `ACCOUNT_IDENTITY` WHERE `ACCOUNT_ID=accountId` 전부 물리 삭제 (로그인 수단 파기 — 이 삭제가 빠지면 재가입 시 `UNIQUE(ISSUER, PROVIDER_ACCOUNT_ID)` 에 걸려 [완료 기준 6](#완료-기준)이 깨진다).
   - **행사 신청 (애플 연결 해제 뒤, 아래 `NOTIFICATION` 비식별보다 먼저)**: `CLUB_EVENT_REGISTRATION` WHERE `ACCOUNT_ID=accountId` 의 `CLUB_EVENT_ID` 를 상태와 관계없이 모아 그 `CLUB_EVENT` 행들을 ID 오름차순으로 쓰기 잠금한다. 그중 `STATUS ≠ CANCELLED` 이고 종료 전(`now < effectiveEndsAt`)인 행사의 `PENDING`·`CONFIRMED` 신청을 `STATUS=CANCELLED`·`CANCEL_REASON=ACCOUNT_DELETED`·`STATUS_CHANGED_BY=NULL` 로 조건부 갱신한다 — 자리를 돌려준다. 도메인 이벤트 · 자동 메일은 없다. 종료·취소된 행사의 신청과 끝난(`DECLINED`·`CANCELLED`) 이력은 그대로 둔다. 잠금 순서는 언제나 `ACCOUNT` → `CLUB_EVENT` 다 (신청 제출도 같은 순서라 교착이 없고, 행사 목록을 고른 뒤 새 신청이 끼어들지 않는다). 애플 연결 해제는 외부 호출이라 그 뒤에 행사 행을 잠근다 — 애플 응답을 기다리는 동안 같은 행사의 다른 회원 신청이 막히지 않게 (PR #516 리뷰). 행사 잠금을 먼저 잡아 두므로 행사 잠금 아래에서 메일을 예약하던 요청은 이미 커밋해 아래 비식별에 걸리거나, 탈퇴가 끝난 뒤 계정이 없음을 보고 예약하지 않는다 — [event-registration 「탈퇴할 때」](../event-registration/spec.md#탈퇴할-때).
   - **웹 알림 (행사 신청 취소 뒤)**: `WEB_NOTIFICATION` · `WEB_NOTIFICATION_DISPATCH_RECIPIENT`(미처리 건의 이 회원 행) · `WEB_NOTIFICATION_READ_ALL` 의 `ACCOUNT_ID=accountId` 를 물리 삭제한다. 개인 알림이라 비식별이 아니라 즉시 삭제다. 이미 만들어진 발생 건은 전달 시점에 계정이 없으면 건너뛴다 ([web-notification](../web-notification/spec.md)). `N14`는 회차별 예약을 유지하고 탈퇴 회원을 전달 대상에서 뺀다. 탈퇴 후 첫 회신을 저장해도 `N22` 발생 건과 수신자 행, 제목 사본은 새로 만들지 않는다.
   - `REFRESH_TOKEN` WHERE `ACCOUNT_ID=accountId` 전부 물리 삭제 (발급된 refresh token 무효화 — 탈퇴 후 남은 token 으로 새 access token 을 발급받는 경로를 차단한다).
   - `STUDY_PARTICIPANT` WHERE `ACCOUNT_ID=accountId` 전부 `STATUS=DELETED` + `LEFT_AT=now` 로 전환 (물리 삭제 아님 — 지우면 `STUDY_ATTENDANCE` 가 갈 곳을 잃어 출석률 집계에서 전체 이력이 빠진다). 이 사람이 맡고 있던 네비게이터 자리가 사라진다. 공동 네비게이터가 없었다면 그 스터디는 네비게이터가 없는 상태가 되고, 있었다면 그 사람만 남는다 — 어느 쪽이든 시스템은 구분하지 않고 똑같이 처리한다.
   - `STUDY_BOOKMARK` WHERE `ACCOUNT_ID=accountId` 전부 물리 삭제 (관심 표시 파기).
   - `STUDY_PROPOSAL_INTEREST` WHERE `ACCOUNT_ID=accountId` 전부 물리 삭제 (관심 표시 파기).
   - `NOTIFICATION` WHERE `RECIPIENT_USER_ID=accountId` 인 행의 `RECIPIENT_VALUE`·`PAYLOAD.nickname` 을 비식별 처리한다(행은 유지, 발송 이력 자체는 지우지 않는다). `STATUS=PENDING` 인 행은 추가로 `CANCELLED` 로 전환한다 — [알림 비식별화](#알림-비식별화) 참고.
   - `STUDY_PROPOSAL` WHERE `PROPOSER_ACCOUNT_ID=accountId` AND `STATUS=OPEN` → `STATUS=CLOSED` 로 전환한다. `CONTENT`·`PROPOSED_AT` 은 그대로 둔다. `ACCEPTED`/`REJECTED`/이미 `CLOSED` 인 행은 이미 종결 상태라 건드리지 않는다 — [STUDY_PROPOSAL 처리](#study_proposal-처리--기존-상태-전이-재사용) 참고.
   - `STUDY_APPLICATION` WHERE `ACCOUNT_ID=accountId` 인 행의 `FORM_ANSWER.discordNickname` 을 고정 마스킹 값으로 치환한다(`availableDays`·`scheduleAgreed`·`answers` 는 그대로 둔다). 행 자체는 지우지 않는다 — [STUDY_APPLICATION 의 FORM_ANSWER.discordNickname](#study_application-의-form_answerdiscordnickname) 참고.
   - `FEEDBACK` WHERE `ACCOUNT_ID=accountId` 의 `FEEDBACK_IMAGE` 를 모아, 가리키는 `STORAGE_OBJECT` 를 `DELETING` 으로 바꾸고 `FEEDBACK_IMAGE` 행을 물리 삭제한다 (문의 첨부 이미지 파기). `FEEDBACK` 행 자체는 보유 기간까지 남긴다. 탈퇴가 보유 기간을 늘리지는 않는다 — [문의·오류 신고 스펙 「탈퇴 때」](../feedback/spec.md#탈퇴-때).
   - `ACCOUNT_CONSENT` WHERE `ACCOUNT_ID=accountId` 전부 물리 삭제 (동의 이력 파기). Flyway 스키마에는 `fk_account_consent_account ... ON DELETE CASCADE` 가 있지만, stage(Hibernate `ddl-auto: update`)·테스트(H2)는 FK 없이 스키마를 만들어 cascade 에 기댈 수 없으므로 코드가 명시적으로 지운다.
   - `ACCOUNT` 행 삭제 (프로필 파기). 지우기 전에 `PROFILE_IMG_URL` 을 읽어 둔다.
   - `STUDY_ATTENDANCE`·`STUDY_REVIEW`·(방금 `discordNickname` 만 마스킹한) `STUDY_APPLICATION`·(방금 `CLOSED` 로 바뀐) `STUDY_PROPOSAL` 은 이 이상 **행 자체를 더 건드리지 않는다.** 이들의 `ACCOUNT_ID`/`PROPOSER_ACCOUNT_ID` 는 FK 가 아니라 인덱스뿐이라(`database-guide.md` 외래키 정책) DB 무결성 오류 없이 그대로 남고, 참조할 `ACCOUNT` 행 자체가 없어져 더는 사람으로 되짚을 수 없다 — 이것으로 "개인을 식별할 수 없도록 처리한 뒤 남긴다"가 성립한다. 별도 컬럼 변경(NULL 처리 등)이 필요 없다. 조회 계층은 이 ID 로 `ACCOUNT` 조회가 실패하면 "탈퇴한 회원"으로 표시한다(신규 요구사항 — 기존에 이런 실패 케이스를 다루지 않았다면 이번에 추가).
5. 같은 트랜잭션 안에서 읽어 둔 `PROFILE_IMG_URL` 이 우리가 올린 사진(공개 주소 접두어로 시작)이면 그 `STORAGE_OBJECT` 행을 `DELETING` 으로 바꾼다. 이 계정의 연결 안 된(`PENDING`) 업로드도 전부 `DELETING` 으로. 구글 사진 주소·`null` 이면 건너뛴다. 4 에서 `DELETING` 으로 바꾼 문의 첨부 이미지도 같이 지운다. **커밋 뒤** `DELETING` 행의 S3 파일과 행을 지운다 — [프로필 사진 스펙](../profile-image/spec.md) 의 업로드 서비스를 그대로 부른다. 지우기에 실패해도 탈퇴는 성공으로 답한다. 행이 `DELETING` 으로 남아 정리 배치가 다음 일일 실행에서 다시 지운다. S3 호출은 트랜잭션 밖이다 — 외부 호출 동안 DB 잠금을 잡지 않는다.
6. `204 No Content`.

### 발급된 토큰은 서버가 무효화하지 못한다 — 알려진 한계

`docs/erd/SESSION.md` 는 "Redis 에 세션을 두고 `REMOVED_AT` 으로 즉시 무효화한다"는 **설계**지만,
아직 구현되지 않았다 — 백엔드 어디에도 Redis 관련 코드가 없다. 실제로는 `JwtService` 가 발급하는
access(7일)·refresh(30일) 토큰 모두 서명 검증만 하는 순수 stateless JWT 라, 서버가 특정 토큰을
콕 집어 무효화할 방법이 없다. 즉 **탈퇴 처리 후에도 이미 발급된 access 토큰은 자연 만료(최장 7일)까지
서명 검증만으로 계속 통과한다** — `GET /api/me` 등 계정 조회 API 는 `ACCOUNT` 행이 없으면
`404`/`401` 로 응답하니 실질적인 오남용 범위는 제한적이지만, 이론적으로는 남는다.

다만 **refresh 는 막는다** — `POST /auth/refresh` 는 refresh 토큰의 서명·만료를 검증한 뒤 `ACCOUNT` 행이
아직 있는지도 확인하고, 없으면 `401 UNAUTHORIZED` 로 거절한다. 그래서 탈퇴 후 access 토큰(7일)이 만료되면
30일짜리 refresh 로 새 access 를 받아 세션을 이어 가는 길은 없다.

이는 이 기능만의 문제가 아니라 현재 인증 구조 전체의 특성이라 `DELETE /api/me` 혼자서 새로
풀지 않는다 — `SESSION`(Redis) 이 실제로 구현되는 시점에 이 엔드포인트도 그 무효화 로직을 같이
호출하도록 후속 작업한다.

- **프론트가 할 수 있는 것**: 탈퇴 성공 직후 로그인 중인 **이 브라우저**에서는 즉시 로그아웃 상태로
  만든다. `frontend/apps/core-front/src/features/auth/auth.ts` 의 `logout()`(localStorage 사용자 정보 제거 +
  `POST /api/auth/logout` 으로 httpOnly 쿠키 제거)을 탈퇴 성공 콜백에서 그대로 호출한다 — 새 로직을
  만들지 않고 로그아웃과 동일한 정리를 재사용한다. 단, 이건 "이 브라우저의 흔적 정리"일 뿐 다른
  기기에 남아 있는 토큰이나 탈취된 토큰까지 막지는 못한다.
- **이 브라우저에 남은 회원별 데이터도 지운다**: `logout()` 은 세션(`sc_user`)만 지우므로, 탈퇴 성공 시
  `lib/me.ts` 의 `clearMyLocalData()` 로 디스코드 핸들·관심·신청·지역·표시 이름·출석 기록(`sc_discord`,
  `sc_bookmarks`, `sc_applications`, `sc_region`, `sc_display_name`, `sc_my_attendance`)을 함께 지운다.
  데모 시드 키는 남긴다(지우면 다음 미리보기 진입 때 더미가 다시 채워진다).
- **이미 탈퇴된 계정(`404 NOT_FOUND`)은 정리 경로로 처리한다**: 서버는 끝났는데 응답만 못 받았거나 다른
  탭에서 먼저 탈퇴한 경우 토큰이 남은 사용자가 재시도해도 영원히 정리되지 않으므로, 프론트는 이 응답을
  오류로 막지 않고 성공과 같이 `logout()` + 로컬 데이터 정리 후 홈으로 보낸다.

### Response — 204

바디 없음.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | `INVALID_INPUT` | `reason` 이 정해진 값 셋에 없음 |
| 401 | `UNAUTHORIZED` | 토큰 없음 또는 만료 |
| 404 | `NOT_FOUND` | accountId 에 해당하는 `ACCOUNT` 없음 (이미 탈퇴 처리됨 — 중복 클릭·동시 요청 등) |
| 500 | `INTERNAL_ERROR` | 예기치 않은 서버 오류 |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/profile/ProfileCard.tsx` — 카드 밖 아래에 탈퇴 진입 링크. (최초 구현 당시에는 `components/ProfileDialog.tsx` "내 정보 수정" 모달(현재 이름·거주지역 편집) 콘텐츠 맨 아래, footer 위에 탈퇴 진입 링크 추가. `/my/page.tsx` 의 "내 정보 수정" 버튼이 이미 로그아웃 버튼 바로 옆에 있으므로, 그 버튼 자체나 그 옆이 아니라 **버튼을 눌러 연 모달 안**에 둬야 PRD 의 "헤더 메뉴에 두면 로그아웃 옆에서 잘못 눌린다"는 경고를 지킨다)
- `frontend/apps/core-front/src/app/[locale]/my/leave/page.tsx` — 신규 탈퇴 화면 (프로토타입과 같은 경로 패턴). 모달이 아닌 별도 지면이다 — 이 모달에서 링크를 누르면 모달이 닫히고 이 경로로 이동한다
- `frontend/apps/core-front/src/features/auth/auth.ts` — `deleteAccount(reason)` 가 `DELETE /api/me` 를 부른다
- 참고 UX: `frontend/apps/playground/src/app/(proto)/proto/core/[locale]/my/leave/page.tsx` (구 프로토타입 — 맡은 스터디가 있으면 막는 옛 정책이라 본 스펙과 화면 구성이 다르다. 안내 문구·레이아웃만 참고하고 "막는다" 로직은 가져오지 않는다)

---

## GET /api/me/studies

> **2026-10-01 갱신 — 이 섹션은 더 이상 정본이 아니다.** 원래는 당시 유일했던 목업 기반
> `ParticipantHubController#getParticipantHubOverview` 응답(`ParticipatingStudySummary`)에
> `participantRole`·`isActiveNavigator` 필드를 얹는 안이었다. 그런데 이 스펙 작성 이후 별도
> PR(#157/#159, `specs/my-studies/spec.md`)이 이 엔드포인트를 명부·회차·출석 기반 **실데이터**
> 응답(`MyStudy`, `relation` 필드 포함)으로 완전히 갈아끼웠고 `isActiveNavigator` 필드 자체가
> 없다 — 두 PR 이 같은 엔드포인트를 독립적으로 확장하면서 생긴 충돌이다. 아래는 그 실데이터 응답에
> 맞춰 "맡은 진행 중인 스터디" 판정을 다시 얹은 결과만 남긴다. 원래 안(별도 `isActiveNavigator`
> 필드를 서버가 내려주는 것)과 달리 지금은 **프론트가** `relation`·`participantRole` 조합으로
> 판정한다 — 아래 [프론트 판정 로직](#프론트-판정-로직) 참고.

크루로 참여 중인 스터디와 네비게이터로 맡은 스터디는 `GET /api/me/studies`(`specs/my-studies/spec.md`)가
이미 내려주는 `items[].relation`·`items[].participantRole` 로 판정한다. 한 번 조회해 두 목록으로 나누며 새 필드를 추가하지 않는다.

### 프론트 판정 로직

```ts
// frontend/apps/core-front/src/features/account/repository.ts: getLeaveStudies()
const crewStudies = items.filter((s) => s.relation === 'ONGOING' && s.participantRole === 'MEMBER');
const navigatorStudies = items.filter((s) => s.relation === 'ONGOING' && s.participantRole === 'LEADER');
```

- `relation === 'ONGOING'` — 회차가 이미 시작됐고(`STUDY.START_AT <= now`) 명부 상태가
  `ACTIVE`(`MyStudyQueryService.relation()`). `UPCOMING`(시작 전)은 빠져도 멈출 게 없고,
  `COMPLETED`·`WITHDRAWN` 은 이미 끝났다 — [네비게이터 경고 정책](#네비게이터-경고--왜-막지-않는가)과
  같은 기준이다. 원래 안의 `STUDY.STATUS=OPEN` 대신 실제 시작일을 쓰는 점만 다르고 의도는 같다.
- `participantRole = MEMBER` 는 크루 안내, `LEADER` 는 네비게이터 안내 대상이다. 역할이 `null`인 캡틴 전용 항목은 두 목록에서 제외한다.
- 계정의 전역 권한이나 `captain` 값으로 크루 참여를 제외하지 않는다. 캡틴도 해당 스터디에서 `MEMBER`로 참여하고 있으면 크루 안내를 본다.
- 판정을 프론트에 둔 이유: 서버가 `isActiveNavigator` 를 따로 계산해 내려주려면 `my-studies` 응답에
  이 기능 전용 필드를 또 얹어야 하는데, 이미 있는 `relation` 이 사실상 같은 정보를 담고 있어
  중복이다. "서버가 판정을 끝낸 불린 하나만 본다"는 원래 설계 의도보다, 이미 있는 필드를 재사용해
  엔드포인트 하나로 두 PR 의 요구를 다 만족시키는 쪽을 택했다.

### 후속 — `STUDY.STATUS` 전환 기능이 생기면 (PR #141 리뷰, 2026-10-02)

지금 `relation` 을 쓰는 건 `STUDY.STATUS` 가 아직 생성 시점의 `DRAFT` 에서 바뀌는 기능이 없어서다
(`Study.java` 에 이 값을 바꾸는 메서드 자체가 없다) — `STUDY.STATUS=OPEN` 을 조건으로 쓰면 지금은
어떤 스터디도 통과하지 못해 경고가 영원히 안 뜬다.

`relation` 은 "개인 참여 상태 + 시작일"로 **내 스터디 화면의 탭**(시작 전·참여 중·완료·하차)을
분류하는 값이라, **스터디 자체의 운영 상태**와는 의미가 다르다 — 운영자가 스터디를 명시적으로
종료 처리해도 `relation` 은 그걸 모른다(날짜만 본다).

**`STUDY.STATUS` 가 실제로 전환되는 기능이 구현되면**, 탈퇴 경고 조건을 아래로 바꾼다:

```
STUDY.STATUS = ONGOING
  AND STUDY_PARTICIPANT.STATUS = ACTIVE
  AND STUDY_PARTICIPANT.PARTICIPANT_ROLE = LEADER
```

`relation` 하나만 보는 지금 방식과 달리, 스터디 운영 상태(`STUDY.STATUS`)와 개인 참여 상태를
둘 다 확인해야 정확하다 — `STUDY.STATUS` 는 스터디 하나에 값이 하나뿐이라 특정 참가자가 이미
`WITHDRAWN`/`COMPLETED` 로 빠졌는지 혼자서는 구분하지 못하기 때문이다.

### `@RequireOnboarding` 과의 관계

`ParticipantHubController` 는 클래스 전체에 `@RequireOnboarding` 이 걸려 있어, 온보딩 미완료
계정이 이 API 를 부르면 `403 ONBOARDING_REQUIRED` 다. 반면 `DELETE /api/me` 는 온보딩 여부와
무관하게 호출 가능하다([공통 사항](#공통-사항)) — 그대로 두면 온보딩 미완료 계정의 탈퇴 화면이 이
API 를 불렀을 때 403 을 받는 모순처럼 보인다.

실제로는 문제가 안 된다 — [user-onboarding spec](../user-onboarding/spec.md#회원-전용-api-공통-규칙)의
"회원 전용 API 공통 규칙"에 따라 신청·참여 자체가 온보딩 완료 계정만 가능하므로, 온보딩 미완료
계정은 애초에 `STUDY_PARTICIPANT` 행을 가질 수 없다 — "맡은 스터디"가 구조적으로 존재하지 않는다.
이 엔드포인트의 `@RequireOnboarding` 은 그대로 둔다.

**프론트는 이 API 를 조건 없이 호출한다** — "지금 이 계정이 온보딩을 완료했는가"를 먼저 판단해서
호출 여부를 정하려면, 그 판단에 쓸 데이터를 프론트가 어딘가에서 이미 들고 있어야 하는데
(예: `GET /api/me` 를 별도로 먼저 불러서 `onboardingCompletedAt` 을 확인) 지금 core-front 에는
그런 판단을 추가하지 않고, 기존 탈퇴 화면처럼 **403 응답은 확인된 빈 목록으로 처리**한다.
네트워크 오류·401·5xx·응답 형식 오류는 빈 목록과 구분한 `unknown`이다. 이때는 스터디 목록을
확인하지 못했다는 안내와 「다시 확인」 버튼을 보여주고, 재조회에 성공할 때까지 탈퇴를 비활성화한다.

### 역할별 안내 화면

- 노란색 박스 안에 **역할과 개수 → 스터디 이름 목록 → 안내문** 순서로 표시한다. 크루 박스 다음에 네비게이터 박스를 둔다.
- 크루: 「크루로 참여 중인 스터디 N개」 / 「담당 네비게이터에게 탈퇴 사실을 알리고, 참여 중단을 요청해 주시기 바랍니다.」
- 네비게이터: 「네비게이터로 맡은 스터디 N개」 / 「담당 캡틴에게 탈퇴 사실을 알리고, 스터디 인계 방법을 상의해 주시기 바랍니다.」
- 목록이 없는 역할의 박스는 숨긴다. 두 역할이 있으면 두 박스, 둘 다 없으면 박스를 표시하지 않는다. 시작 전·참여 종료 항목은 위 판정 기준에 따라 제외한다.
- 「내 스터디 확인하기」 링크는 표시하지 않는다.
- 크루에게 별도 재확인이나 참여 중단 완료·담당자 승인을 요구하지 않는다. 네비게이터의 기존 「그래도 탈퇴하시겠습니까?」 재확인은 유지한다.

### Error Responses

기존과 동일. 필드 추가는 하위 호환(additive)이라 에러 조건은 바뀌지 않는다.

---

## 데이터 모델 변경

### 신규 — `ACCOUNT_LEAVE_REASON`

계정과 잇지 않고 사유만 쌓는 집계 전용 테이블. `ACCOUNT_ID` 컬럼 자체를 두지 않는다 — 계정이
지워지면 이을 대상도 없기 때문이다(PRD 원문).

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| REASON | VARCHAR(30) | Y | `NO_DESIRED_STUDY` \| `PARTICIPATION_BURDEN` \| `OTHER`. 선택 안 하면 NULL |
| CREATED_AT / UPDATED_AT | DATETIME | N | `BaseEntity` (UPDATED_AT 은 이 테이블에선 갱신되지 않는다 — insert-only) |

- 매 탈퇴 요청마다 사유 값과 무관하게 1행을 남긴다 — 그래야 "탈퇴 사유 없음"의 비중도 집계할 수 있고, 총 탈퇴 건수도 이 테이블 count 로 얻는다. reason=NULL 인 행을 안 남기는 대안도 있었지만, 그러면 "총 탈퇴 수"를 알 방법이 이 테이블 밖에 없어진다.
- FK 없음, `ACCOUNT_ID` 없음 — 이 테이블은 애초에 어떤 애그리거트에도 속하지 않는 순수 집계 로그다.
- 마이그레이션(`V{n}__*.sql`)과 ERD 문서(`docs/erd/ACCOUNT_LEAVE_REASON.md` 신설 + `docs/erd/README.md` mermaid 2곳)는 구현 PR 에서 추가한다.
- **범위 밖 — 백오피스 집계 화면.** 이 스펙은 저장까지만 정의한다. "탈퇴 사유 비중" · "총 탈퇴 수" 를
  백오피스 어디에 어떻게 보여줄지는 이 테이블에 데이터가 쌓이기 시작한 뒤 필요할 때 별도 스펙으로
  다룬다 — 지금 화면을 먼저 만들 근거(수요)가 없다.

### 변경 없음 — 나머지 테이블

`ACCOUNT`·`ACCOUNT_IDENTITY`·`ACCOUNT_CONSENT`·`STUDY_PARTICIPANT`·`STUDY_BOOKMARK`·
`STUDY_PROPOSAL_INTEREST`·`STUDY_ATTENDANCE`·`STUDY_REVIEW`·`STUDY_PROPOSAL`·`STUDY_APPLICATION`·
`NOTIFICATION` 모두 스키마 변경이 필요 없다. 탈퇴 처리는 기존 컬럼에 대한 DELETE/UPDATE 로 전부 표현된다
(`STUDY_PROPOSAL` 도 기존 `STATUS` enum 의 `CLOSED` 값을 그대로 쓴다 — 새 상태값 추가 없음) —
자세한 근거는 [처리 순서](#처리-순서-한-트랜잭션) 참고.

### STUDY_PROPOSAL 처리 — 기존 상태 전이 재사용

제안자가 탈퇴하면 `STUDY_PROPOSAL`(제안 본문 — "이런 스터디 열어주세요", `STUDY_PROPOSAL.md`)은
**물리 삭제하지 않고 `STATUS=CLOSED` 로 전환**한다. `CLOSED` 는 이미 이 테이블의 상태값에
"제안자 철회 / 기한 만료"로 정의되어 있다 — 탈퇴는 "더 이상 이 제안을 끌고 갈 사람이 없다"는
점에서 철회와 실질이 같으므로, 새 상태를 만들지 않고 기존 전이를 그대로 쓴다.

물리 삭제 대신 `CLOSED` 전환을 고른 이유:

- **제3자 데이터 보호.** `STUDY_PROPOSAL_INTEREST`(다른 회원의 "나도" 관심 표시)는 `PROPOSAL_ID`
  로 이 행을 참조한다. 제안 행을 통째로 지우면 FK 가 없어 에러는 안 나지만, **떠난 사람과 무관한
  다른 회원들의 관심 표시 기록이 조용히 고아가 된다.** 상태만 바꾸면 그 기록들은 그대로 유효하다.
- **기존 컨벤션과의 일관성.** ERD 전체 설계 원칙이 "삭제 대신 종료"([erd/README.md](../../docs/erd/README.md#설계-원칙-요구사항-정의에서))이고, 이 테이블은 이미 그 원칙대로 `CLOSED` 상태를 갖고 있다.
- **"현재성"은 상태 필터링으로 해결된다.** 목록 화면이 `STATUS=OPEN`(관심 모으는 중)만 "진행 중인
  제안"으로 보여준다면, `CLOSED` 전환만으로도 물리 삭제와 동일하게 "지금 모으는 중" 목록에서
  빠진다.
- PRD 의 "삭제 — 계정·프로필·참여·관심·디스코드" 목록에 제안 본문은 없다 — 어느 쪽을 택해도 PRD 를
  어기지 않는다.

`PROPOSER_ACCOUNT_ID` 컬럼값 자체는 바꾸지 않는다(FK 없는 인덱스 컬럼이라 `ACCOUNT` 삭제 뒤엔
자연히 조회 불가 상태가 된다) — [STUDY_ATTENDANCE 와 같은 매커니즘](#처리-순서-한-트랜잭션).
조회 계층에서 제안자 표시가 필요하면 `ACCOUNT` 조회 실패 시 "탈퇴한 회원"으로 대체한다.

### STUDY_APPLICATION 의 FORM_ANSWER.discordNickname

`STUDY_APPLICATION`(신청서 답변)은 `STUDY_ATTENDANCE`와 같은 "행은 두고 `ACCOUNT` 삭제로 자연
비식별"을 기본 원칙으로 삼았지만, 이 테이블은 그 전제가 하나 깨진다 — [`specs/study-application/spec.md`](../study-application/spec.md#form_answer-study_applicationform_answer)의
`FORM_ANSWER` JSON 안에 `discordNickname`(예: `"홍길동/SWE/산호세/시스템디자인"`)이 **행 안에 직접
박혀 있다.** `ACCOUNT` 를 지워도 이 문자열은 `STUDY_APPLICATION` 자신의 컬럼 값이라 그대로 남는다 —
`NOTIFICATION.PAYLOAD.nickname` 이 별개 컬럼이라 지우지 않으면 안 지워지는 것과 같은 이유다.

현재 코드는 이 필드만 마스킹하고 `FORM_ANSWER`의 나머지 값은 남긴다. 다만 자유입력 `answers`에도 개인정보가 들어갈 수 있으므로 익명 통계로 간주하지 않는다. 통계 방식 개발 전 운영자 수동 파기는 별도 운영 절차로 관리한다. 이번 정리 작업에는 신청서 답변 자동 파기를 추가하지 않는다.

**`FORM_ANSWER` 가 JSON 객체가 아니면 전체를 비운다.** 배열·스칼라·깨진 JSON 은 `discordNickname` 이 어디 있는지 알 수 없다.
원본을 두면 개인정보가 남을 수 있고, 예외를 던지면 그 행 하나 때문에 회원이 탈퇴를 못 하므로 `{}` 로 대체하고 로그에는
신청서 ID 만 남긴다(스키마에 맞지 않는 행이라 백오피스 조회도 이미 못 읽는 값이다).

**캡틴의 신청 결과 조회는 탈퇴한 신청자를 "탈퇴한 회원"으로 보여준다.** 신청서 행이 남으므로 `ACCOUNT` 와 LEFT JOIN 해서
`applicantName` 은 `탈퇴한 회원`, `email` 은 null 로 내려준다. INNER JOIN 이면 탈퇴한 신청자가 목록에서 사라진다.

신청서의 나머지 개인정보 보관·파기 정책은 [신청 스펙의 미확정 사항](../study-application/spec.md#미확정)과 함께 별도로 정리한다. 행을 남긴다는 이유만으로 보관 기한 검토가 불필요해지지는 않는다.

## 삭제 · 보존 정책 요약

| 데이터 | 처리 | 근거 |
|---|---|---|
| `ACCOUNT` (프로필 포함) | 물리 삭제 | "계정·프로필 즉시 파기" |
| `ACCOUNT_IDENTITY` (로그인 수단) | 물리 삭제 | "즉시 파기" + 재가입 가능 조건(UNIQUE 해제) |
| `ACCOUNT_CONSENT` (약관 동의) | 물리 삭제 (서비스가 명시적으로 삭제) | 프로필에 준하는 계정 데이터 |
| `STUDY_PARTICIPANT` (참여) | `STATUS=DELETED`·`LEFT_AT` 로 익명화 (물리 삭제 아님) | "참여 즉시 파기" — 행은 남기되 네비게이터 자리는 즉시 비운다. 출석률 집계 보존을 위해 2026-10-01 물리 삭제에서 변경 |
| `STUDY_BOOKMARK` / `STUDY_PROPOSAL_INTEREST` (관심) | 물리 삭제 | "관심 즉시 파기" |
| 디스코드 연동 (`ACCOUNT.DISCORD_*`) | `ACCOUNT` 삭제에 포함 | "디스코드 연동 정보 즉시 파기" |
| 프로필 사진 파일 (S3 `gigs/profiles/…`, `STORAGE_OBJECT` 행) | 트랜잭션 안에서 `DELETING`, 커밋 뒤 S3 파일·행 삭제. 실패 시 정리 배치가 재시도 | "프로필 즉시 파기" — 주소만 지우면 파일이 공개 주소에 남는다 |
| `STUDY_ATTENDANCE` (출석) | 보존, 손대지 않음 | "출석 기록 보존, 비식별 처리" — FK 없어 자동으로 식별 불가 |
| `STUDY_PARTICIPANT_GROUP_MOVE` (반 이동 기록) | 보존, 손대지 않음 | 출석률 구간의 재료라 지우면 구간을 잃는다. 옮긴 사람(`ACCOUNT_ID`)과 옮긴 캡틴(`MOVED_BY_ACCOUNT_ID`) 모두 FK 없는 ID 참조라 `STUDY_ATTENDANCE` 와 같은 매커니즘으로 비식별. 캡틴이 탈퇴해도 `MOVED_BY_ACCOUNT_ID` 를 비우지 않는다 — 권한 판정에 쓰지 않는다 ([ERD](../../docs/erd/STUDY_PARTICIPANT_GROUP_MOVE.md#쓰는-규칙)) |
| `STUDY_REVIEW` (후기) | 보존, 손대지 않음 | 공개 콘텐츠, 다른 회원이 참고. `STUDY_ATTENDANCE` 와 동일 매커니즘으로 자동 비식별 |
| `STUDY_APPLICATION` (신청서 답변) | 보존, 단 `FORM_ANSWER.discordNickname` 만 비식별 | 나머지는 `STUDY_ATTENDANCE` 와 동일 매커니즘. `discordNickname` 은 행에 직접 박힌 PII 라 별도 마스킹 필요 — [상세](#study_application-의-form_answerdiscordnickname) |
| `STUDY_PROPOSAL` (제안 본문) | `STATUS=OPEN` 인 것만 `CLOSED` 로 전환, 행·본문 보존 | [STUDY_PROPOSAL 처리](#study_proposal-처리--기존-상태-전이-재사용) — 제3자 관심 표시 보호 |
| `NOTIFICATION` (알림 이력) | 보존 + PII 필드만 비식별 | [알림 비식별화](#알림-비식별화) |
| `WEB_NOTIFICATION` (회원 웹 알림) | 물리 삭제 | 개인 알림이라 비식별이 아니라 즉시 삭제 — 1년 보관보다 탈퇴가 우선 ([web-notification](../web-notification/spec.md)) |
| `WEB_NOTIFICATION_DISPATCH_RECIPIENT` (미처리 발생 건의 수신자 행) | 이 회원 행만 물리 삭제 | 같은 이유. 이미 만들어진 발생 건은 전달 시점에 계정이 없으면 건너뛴다 |
| `WEB_NOTIFICATION_READ_ALL` (모두 읽음 범위) | 물리 삭제 | 같은 이유 |
| `CLUB_EVENT_REGISTRATION` (행사 신청) | 종료 전 행사의 확인 대기 · 참가 확정만 `CANCELLED`·`ACCOUNT_DELETED` 로 바꿔 자리를 돌려주고, 행 · 질문 · 답 사본은 보존 | 연락처 사본이 없어 지울 칸이 없다. `ACCOUNT_ID` 는 FK 없는 ID 참조라 `STUDY_ATTENDANCE` 와 같은 매커니즘으로 비식별. 자유 서술 답은 스터디 신청과 같은 기준으로 자동 파기하지 않는다 (P3, [event-registration](../event-registration/spec.md#탈퇴할-때)) |
| 문의 첨부 이미지 (S3 `gigs/feedbacks/…`, `STORAGE_OBJECT` 행, `FEEDBACK_IMAGE` 행) | 트랜잭션 안에서 `STORAGE_OBJECT` 를 `DELETING`·`FEEDBACK_IMAGE` 삭제, 커밋 뒤 S3 파일·행 삭제 | 프로필 사진과 같은 이유 — 주소만 지우면 파일이 공개 주소에 남는다 (2026-10-26, PR #341) |
| `FEEDBACK` (문의·오류 신고 본문·회신·메모) | 첫 답변일부터 1년, 미답변은 접수일부터 1년까지 보존한 뒤 자동 물리 삭제 | 탈퇴로 기준일을 바꾸지 않는다. 운영 화면에는 「탈퇴한 사용자」로 보이지만 자유입력 내용에는 개인정보가 남을 수 있다 ([결정](../../docs/share/2026-10-31-feedback-retention.md)) |
| 탈퇴 사유 | `ACCOUNT_LEAVE_REASON` 신규 1행, 계정과 미연결 | "사유만 쌓는다" |

`STUDY_REVIEW`·`STUDY_ATTENDANCE` 는 같은 근거로 같은 처리를 받는다 — FK 없는 인덱스 컬럼이라
`ACCOUNT` 를 지우면 자동으로 식별 불가능해지고, PRD 의 파기 목록("계정·프로필·참여·관심·디스코드")
에도 들지 않는다. `STUDY_APPLICATION` 도 원칙은 같지만, `FORM_ANSWER` 안에 `ACCOUNT` 와 무관하게
그 자체로 식별 가능한 값(`discordNickname`)이 박혀 있어 그 필드 하나만 예외로 마스킹한다.

## 법령상 보존 — 지금은 대상이 없다

PRD 의 "법령상 보존이 필요한 정보는 그 기간 동안 보관한다"는 일반 조항이고, 실제 근거는
`frontend/apps/playground/src/proto/core/lib/legal.ts` 의 이용약관 제11조(회원 탈퇴)·개인정보
처리방침 제4조(처리 및 보유 기간)·제9조(파기 절차 및 방법)다. 이 세 조항을 근거로 이번 구현 범위를
정리하면:

- **처리방침 제4조 2항의 보유기간표**에는 이 스펙이 다루는 항목(회원가입·프로필, 스터디 참여·관심
  이력, 디스코드 연동)이 전부 **"회원 탈퇴 시까지"**로만 적혀 있다 — 근거는 "정보주체 동의"이지
  법령이 아니다. 즉 **탈퇴 즉시 파기 자체가 이미 보유기간 준수**이고, 이 데이터들에 대해 별도로
  지켜야 할 법정 보존기간은 없다.
- **처리방침 제9조 3항**: "이 방침의 시행일 현재, [법령상 보존] 대상 개인정보는 없습니다." —
  현재 서비스에 결제·전자상거래 기록처럼 법정 보존 의무가 걸리는 데이터 자체가 없다. 그래서
  `DELETE /api/me` 는 "법령상 보존 대상인지 판별해서 남긴다" 같은 분기를 두지 않는다 — 둘 근거가
  없다.
- **처리방침 제4조 3항 / 제9조 2항의 예외** — "관계 법령에 따른 조사·수사가 진행 중인 경우"에는
  절차 종료까지 보관해야 한다. **이번 구현은 이 예외를 자동화하지 않는다** — `DELETE /api/me` 에
  수사 진행 여부를 판별하는 홀드 로직을 두지 않고 항상 즉시 삭제한다. 발생 빈도가 극히 낮고,
  수사기관 요청은 애초에 사람이 개입하는 매뉴얼 절차(요청 접수 → 법무 확인 → 삭제 보류)라
  API 로 표현할 성격이 아니라고 보고 명시적으로 범위 밖으로 둔다. 실제로 이런 요청이 들어오면
  그 계정에 한해 운영자가 이 API 호출 전에 별도로 데이터를 백업해 둬야 한다 — 코드가 아니라
  프로세스로 막는 경우다.
- "서비스 이용 기록·접속 IP" 는 별도 행(수집일로부터 3개월, 클럽 자체 운영 정책)이지만 인프라
  로그 영역이라 `ACCOUNT` 삭제와 무관하고 이 스펙이 다루는 DB 테이블에 해당 데이터가 없다.

## 알림 비식별화

`NOTIFICATION` 은 발송 시점 이메일 원문(`RECIPIENT_VALUE`)과 닉네임(`PAYLOAD.nickname`)을
스냅샷으로 들고 있고, `RECIPIENT_USER_ID` 로 `ACCOUNT` 를 참조한다(FK 없음). `ACCOUNT` 를 지워도
이 스냅샷은 별개 컬럼이라 그대로 남는다 — 지우지 않으면 "계정은 지웠는데 이메일은 로그에 남아있다"가
되어 "즉시 파기"가 성립하지 않는다.

그래서 탈퇴 처리 시 같은 트랜잭션에서 `RECIPIENT_USER_ID=accountId` 인 `NOTIFICATION` 행의
`RECIPIENT_VALUE` 를 고정 마스킹 값으로, `PAYLOAD` 의 `nickname` 을 `null` 로 치환한다. 행 자체
(발송 이력·상태·시각)는 지우지 않는다 — "탈퇴한 계정에게 언제 무슨 알림이 나갔는지"는 발송 이력이지
회원 개인정보가 아니다.

**`PENDING` 인 행은 마스킹과 함께 `STATUS=CANCELLED` 로 전환한다.** 마스킹만 하고 두면 폴링
스케줄러가 나중에 이 행을 집어 존재하지 않는 수신자에게 발송을 시도하게 된다 — 지금은 웰컴메일뿐이라
사실상 안 일어나지만, 예약 발송이 생기면 실제로 발생한다(PR #110 리뷰에서 제기). 기존 `FAILED`+
`ERROR_TYPE=INVALID_RECIPIENT` 재사용도 검토했으나, `INVALID_RECIPIENT` 는 이미 "SES 가 실제 발송을
시도했다가 거부함"(`SesMailClient.java`)이라는 구체적인 의미로 코드에서 쓰이고 있어 "발송 시도조차
안 하고 취소"와 섞이면 나중에 진짜 발송 장애를 진단할 때 노이즈가 된다 — `NotificationStatus` 에
`CANCELLED` 를 신설하기로 리뷰에서 합의했다(`ERROR_TYPE` 은 `FAILED` 전용이라 채우지 않는다). `PROCESSING`
은 이미 발송 시도 중이라 끼어들지 않고 마스킹만 적용한다. 대상 행은 `SELECT ... FOR UPDATE`(SKIP
LOCKED 아님)로 잠그고 읽는다 — 폴링 스케줄러가 같은 순간 PENDING→PROCESSING 으로 바꾸는 행을 스냅샷 값으로
보고 취소하거나 덮어쓰지 않도록, 스케줄러 트랜잭션이 끝나길 기다린 뒤 최신 상태를 읽는다(SKIP LOCKED 로 건너뛰면
잠긴 행의 PII 가 남는다). 반대로 탈퇴 직후 웰컴메일 리스너(`NotificationCreationService`)가 뒤늦게 실행돼 이미 지워진 계정의 알림을 새로 만드는 경합은, 리스너가 `ACCOUNT` 행을 `FOR UPDATE` 로 읽어 탈퇴 트랜잭션과 직렬화하는 것으로 막는다 — 탈퇴가 먼저면 계정이 없어 알림을 만들지 않고, 리스너가 먼저면 탈퇴가 기다렸다가 그 알림까지 비식별화한다. 자세한 상태 전이는
[notification spec](../notification/spec.md#상태-전이) 참고. `NotificationStatus` 에 `CANCELLED` 를
추가하는 코드(`Notification.cancel()`)는 이 스펙의 구현 PR에 포함했다 — `ERROR_TYPE`·`LOCKED_AT` 등
`FAILED`/`PROCESSING` 전용 컬럼은 건드리지 않는다.

- 구체적인 마스킹 값·컬럼 갱신 코드는 notification 모듈 소관이다. 이 스펙은 "무엇을 비식별해야
  하는가"까지만 정의하고, "어떻게(이벤트 vs 직접 리포지토리 호출)"는 plan.md 에서 정한다.
- **동기 처리**를 전제로 한다 — 온보딩의 `UserRegisteredEvent`처럼 커밋 후 비동기로 미루면, 그 사이
  프로세스가 죽었을 때 "탈퇴했는데 이메일이 아직 남아있는" 창이 생겨 "즉시 파기"와 어긋난다.

### 스터디 공지를 보낸 사람이 탈퇴하는 경우

반 공지를 보낸 사람이 탈퇴하면, 그가 보낸 공지([study-notice](../study-notice/spec.md))의 메일 행(`NOTIFICATION`, `EVENT_TYPE=STUDY_NOTICE`, `SENDER_ACCOUNT_ID`=탈퇴하는 계정)에서
`PAYLOAD.senderName` 을 「탈퇴한 회원」으로 치환한다. 보낸 사람 ID 는 메일 행에 직접 있어서, 공지가 스터디 삭제로 사라진 뒤에도 찾는다. 보낸 사람 ID 를 싣기 전에 만든 옛 행(`SENDER_ACCOUNT_ID` NULL)은
공지(`REFERENCE_ID`)를 거쳐 찾는다. 받은 사람의 발송 이력에 탈퇴한 사람의 닉네임이 남지 않게 하려는 것이다. 위 수신자 비식별화와 같은 이유로 대상 행을
`SELECT ... FOR UPDATE` 로 잠그고 읽고, 같은 트랜잭션에서 처리한다. **제목·본문은 보낸 사람이 직접 쓴 공지 내용이라 그대로 둔다.** 이미 받은 메일 수신함의 이름은 되돌릴 수 없다.
`STUDY_NOTICE.SENDER_ACCOUNT_ID` 는 ID 참조뿐이라 계정이 지워지면 사람을 되짚을 수 없고, 공지 기록 목록은 보낸 사람을 「탈퇴한 회원」으로 보여 준다.

## 네비게이터 경고 — 왜 막지 않는가

- 탈퇴는 회원의 권리이고, 서버가 "맡은 스터디가 있으니 탈퇴 불가"로 막으면 그 자체로 권리를 제한하는
  셈이 된다. 대신 자리가 빈다는 사실을 알리고 프론트가 한 번 더 확인만 받는다.
- 인계는 화면·API 어디에서도 처리하지 않는다 — 캡틴이 크루 명단에서 새 네비게이터를 세운다(백오피스,
  범위 밖).
- `STUDY.STATUS=OPEN` 인 스터디만 센다. `DRAFT`는 아직 공개 전이라 멈출 게 없고, `CLOSED`는 이미
  끝나서 네비게이터가 빠져도 아무 것도 멈추지 않는다.
- **같은 스터디에 다른 네비게이터(다른 분반의 `LEADER`)가 남아 있어도 경고 조건은 똑같다.** "이 스터디에 다른 네비게이터가
  남는지"는 판정하지 않는다 — 인계가 실제로 필요한지 계산하는 건 "인계를 화면에서 처리하지 않는다"는
  위 정책과 어긋난다. 시스템은 "네비게이터 역할을 갖고 있었다"는 사실만 알리고, 그게 그 스터디를
  당장 멈추는 것이든 아니든 판단은 캡틴 몫으로 남긴다.
- **범위 밖 — 실제 디스코드 서버 role 제거.** `DELETE /api/me` 는 DB 의 `STUDY_PARTICIPANT` 행만
  지운다. 그 사람이 갖고 있던 디스코드 서버의 네비게이터 role 을 실제로 빼는 건 디스코드 봇 쪽
  작업이라 이 스펙(백엔드 API 계약)이 다루지 않는다 — 디스코드 스쿼드와 별도로 맞춘다.
  대신 커밋 뒤 운영 알림 채널에 「회원 탈퇴」 알림(디스코드 ID·참여 중이던 스터디·네비게이터 여부)을 보내
  운영자가 손으로 정리할 수 있게 한다 ([ops-alerts](../ops-alerts/spec.md), 2026-10-30 #02-squad-discord 합의).

## 퍼널·계측

- 단계: 이탈. 화면 조회만 공통 `Page Viewed{page_name=account_leave}` 로 잡힌다
- 탈퇴 완료 이벤트(`Account Deleted`)는 **보내지 않는다** (2026-10-31 결정). 사유를 계정과 잇지 않는다는 이 스펙·[POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md) 의 설계와 부딪힌다 — Amplitude 에 보내면 user_id(회원 번호)와 사유가 외부에 함께 남고, 탈퇴한 회원의 식별자가 탈퇴 뒤에 외부로 나간다. 탈퇴 사유는 `ACCOUNT_LEAVE_REASON` 집계로만 본다
- 다시 넣으려면 처리방침(법무) 확인이 먼저다. A/B 없음

## 완료 기준

PRD 원문 그대로 — 구현 완료 판정 기준이다.

1. 마이페이지에서 한 번에 탈퇴 지면으로 갈 수 있다
2. 되돌릴 수 없다는 것과 다시 가입할 수 있다는 것을 누르기 전에 안다
3. 네비게이터는 맡은 스터디를 이름으로 확인하고 한 번 더 답한 뒤에 탈퇴한다
4. 사유를 고르지 않아도 탈퇴된다
5. 탈퇴는 즉시 처리된다. 유예 기간이 없다
6. 같은 구글 계정으로 다시 가입할 수 있다

## 미확정

이번 리뷰 라운드에서 아래 네 가지는 결정했다 — 더 이상 열린 질문이 아니고, 참고로만 남긴다:

- ~~`STUDY_APPLICATION` 처리~~ → 보존, 단 `FORM_ANSWER.discordNickname` 만 비식별 ([근거](#삭제--보존-정책-요약)).
- ~~탈퇴 화면 프론트 경로~~ → `/[locale]/my/leave` 신설, 진입 링크는 "내 정보 수정" 모달(`ProfileDialog.tsx`) 콘텐츠 맨 아래 ([근거](#프론트엔드-사용처)).
- ~~`ACCOUNT_LEAVE_REASON` 백오피스 노출~~ → 이번 스펙 범위 밖, 저장까지만 ([근거](#신규--account_leave_reason)).
- ~~`NOTIFICATION` 의 `PENDING` 건 취소 처리~~ → `NotificationStatus` 에 `CANCELLED` 신설, `FAILED` 와 구분 (PR #110 리뷰에서 합의) ([근거](#알림-비식별화)).

실제로 열려 있는 건 하나뿐이다:

- [NEEDS CLARIFICATION] 처리방침 제4조 3항/제9조 2항 "관계 법령에 따른 조사·수사가 진행 중인
  경우" 보존 홀드를 정말 전혀 자동화하지 않아도 되는지. [법령상 보존](#법령상-보존--지금은-대상이-없다)
  절에서 "자동화하지 않는다"를 이번 구현의 기본값으로 정했지만, 이건 **엔지니어링 판단이 아니라
  법무 판단이 필요한 사안**이라 이 스펙만으로 완전히 닫을 수 없다 — 법무·운영 확인 전까지는
  구현 기본값(홀드 없음)으로 진행하되, 확인 결과에 따라 뒤집힐 수 있음을 명시해 둔다.

## 변경이력

| 날짜 | 변경 | 근거 |
|------|------|------|
| 2026-09-19 | 최초 작성 — `DELETE /api/me` 스펙 초안 + `GET /api/me/studies` 확장 | 회원 탈퇴 기획 (PRD, 프로토타입 `/proto/core/ko/my/leave`) |
| 2026-09-23 | PR #110 리뷰(j00hyun) 반영 — SESSION(Redis) 미구현 사실 정정, `GET /api/me/studies` 를 `isActiveNavigator` 계산 필드로 교체, `STUDY_APPLICATION.FORM_ANSWER.discordNickname` 비식별 추가, `STUDY_PROPOSAL` ERD 상태도에 탈퇴 트리거 반영, 디스코드 role 제거 범위 밖 명시. `NOTIFICATION` PENDING 건 취소 처리는 PR 코멘트 스레드에서 별도 논의 후 반영 예정이라 이 라운드에서는 보류 | PR 리뷰 코멘트 7건 + `beta` 병합으로 새로 생긴 `specs/study-application/spec.md`·`POL-0007` |
| 2026-09-24 | `NOTIFICATION` PENDING 취소 처리 확정 — PR #110 리뷰 스레드에서 `NotificationStatus.CANCELLED` 신설로 합의. `specs/notification/spec.md`·`docs/erd/NOTIFICATION.md` 상태도에도 반영 | PR #110 코멘트 스레드 합의 (j00hyun) |
| 2026-09-27 | 구현 코드 대비 스펙 리뷰 반영 — `NotificationStatus.CANCELLED` 실제 코드 구현(더 이상 "notification 모듈 후속 작업" 아님), `GET /api/me/studies` `@RequireOnboarding` 절을 실제 프론트 동작("무조건 호출 + 에러는 빈 배열")에 맞게 정정 | 구현 PR 코드 리뷰 — 스펙 문서가 이후 합의를 못 따라간 부분 발견 |
| 2026-09-28 | 구현 PR 코드 리뷰 반영 — 캡틴 신청 결과 조회를 LEFT JOIN 으로 바꿔 탈퇴한 신청자를 `탈퇴한 회원`으로 표시, JSON 객체가 아닌 `FORM_ANSWER` 는 탈퇴를 막지 않고 통째로 비움 | 구현 PR #141 코드 리뷰 |
| 2026-09-28 | 구현 PR 2차 리뷰 반영 — `NOTIFICATION` 비식별화를 `FOR UPDATE` 락 조회로(스케줄러와 경합 방지), `POST /auth/refresh` 가 탈퇴한 계정은 401 로 거절, 프론트가 이미 탈퇴된 계정(404)을 정리 경로로 처리하고 회원별 localStorage 데이터도 삭제, 웰컴메일 리스너를 계정 행 락 조회로 바꿔 탈퇴 직후 알림 생성 경합 차단. `ACCOUNT_CONSENT` 를 DB cascade 대신 명시적 삭제로 변경(stage·H2 에 FK 없음). 마이그레이션 번호를 beta 의 V20 과 겹치지 않게 V21 로 변경(이후 beta 에 V21__add_study_discord_link 가 추가돼 V22 로 재조정) | 구현 PR #141 2차 코드 리뷰 |
| 2026-10-01 | `STUDY_PARTICIPANT` 를 물리 삭제 대신 `STATUS=DELETED` + `LEFT_AT`(탈퇴 시각)으로 익명화하도록 변경 — 행을 지우면 `STUDY_ATTENDANCE`(ACCOUNT_ID 로만 연결, FK 없음)가 갈 곳을 잃어 출석률 집계에서 전체 이력이 통째로 빠지는 문제 발견. `AttendanceRateCalculator.countsToward` 가 `WITHDRAWN`·`DELETED` 도 `LEFT_AT` 이전 회차는 집계에 포함하고(결석 처리 아님) 이후 회차만 제외하도록 변경(`specs/attendance/spec.md`·`specs/my-studies/spec.md` 동반 수정, ERD `STUDY_PARTICIPANT` 갱신). 겸사겸사 beta 에 독립적으로 머지된 "내 스터디" 실데이터 API(`specs/my-studies/spec.md`, PR #157/#159)가 이 스펙의 목업 기반 `GET /api/me/studies` 확장(`isActiveNavigator` 필드)을 완전히 대체한 것을 반영 — "맡은 진행 중인 스터디" 판정을 서버 필드 대신 프론트가 `relation`·`participantRole` 로 계산하도록 정정, 프론트 `getActiveNavigatorStudies()` 도 새 응답 모양에 맞게 재작성 | 회원 탈퇴 집계 정책 재검토 — WITHDRAWN·회원탈퇴 이전 출석은 보존, 이후는 결석이 아니라 제외 |
| 2026-10-02 | 3차 리뷰 반영 — 이미 WITHDRAWN 이었던 명부의 `LEFT_AT` 을 회원 탈퇴 시각으로 덮어써 출석률이 오염되던 버그 수정(이미 값이 있으면 보존). `getActiveNavigatorStudies()` 가 조회 실패(네트워크·5xx 등)와 "맡은 스터디 없음"을 구분하도록 변경 — 403 만 확정된 빈 결과로 두고 그 외는 재확인 경고를 띄운다. 마이그레이션 번호를 beta 의 V22 와 겹치지 않게 V24 로 재조정(beta 에 V22\_\_move_study_kind_to_program 추가) | 구현 PR #141 3차 코드 리뷰 |
| 2026-10-02 | 확인 실패(unknown) 상태에서 탈퇴를 하드 블록하도록 변경 — "그래도 탈퇴" 우회 경로를 없애고, 확인(ok)이 성공할 때까지 탈퇴하기 버튼을 비활성화·재시도 버튼만 제공. "맡은 진행 중인 스터디" 판정에 `relation` 대신 `STUDY.STATUS` 를 쓰는 안을 리뷰에서 재검토 — `STUDY.STATUS` 전환 기능이 아직 없어 지금은 `relation` 을 유지하고, 그 기능이 생기면 `STUDY.STATUS=ONGOING` + 참여 상태 + 역할을 같이 보는 조건으로 바꾸기로 하고 후속 작업으로 메모 | 구현 PR #141 3차 리뷰 후속 논의 (j00hyun) |
| 2026-10-03 | 마이그레이션 번호를 beta 의 V23 과 겹치지 않게 V25 로 재조정(beta 에 V23\_\_add_study_meeting_title 추가) | beta 머지 — 회차 관리 API(PR #162 이후) 추가로 발생한 번호 충돌 |
| 2026-10-31 | 탈퇴 커밋 뒤 운영 알림 채널에 「회원 탈퇴」 알림을 보낸다 (`account.deleted` → `OpsAlertListener`). 디스코드 role 은 여전히 떼지 않고 운영자가 손으로 정리한다 | #02-squad-discord 합의 (2026-10-30, 박주현·황준희·강주영) |
| 2026-11-20 | 행사 신청 단계 추가 — 계정 잠금 뒤 그 계정 신청이 걸린 행사를 ID 오름차순으로 잠그고, 종료 전 행사의 유효 신청을 `ACCOUNT_DELETED` 로 취소 (메일 없음). `NOTIFICATION` 비식별보다 먼저 돈다 | event-registration 스펙 PR #508 리뷰 R1 · event-participant P3 |


## 디스코드 연동 정보 삭제 안내 (화면 계약)

- 탈퇴 안내에 「회원 탈퇴 시 홈페이지에 저장된 디스코드 연동 정보도 삭제됩니다.」 추가.
- 기존 계정 삭제 처리에 포함된 연동 정보 삭제 설명. 디스코드 계정 자체 삭제·디스코드 서버 탈퇴 의미로 사용하지 않음.
- 참여 중 스터디에 따른 디스코드 단독 연결 해제 제한과 회원 탈퇴는 별개. 탈퇴는 기존 계정 삭제 정책 적용.
- Playground는 예시 회원 데이터·연동 상태·세션을 초기화하며 실제 `DELETE /api/me`를 호출하지 않음.


## GA4·Amplitude·Clarity 개인정보 처리

[분석 스펙](../analytics/spec.md#분석-개인정보-관리-2026-11-08)을 따른다. 문의 UI는 유지하고 ADMIN 전용 중단 API를 사용한다. 기존 관리자 문의 상세 응답에는 식별자 원문 없는 `analytics` 상태를 추가한다.
탈퇴 트랜잭션에서 ACCOUNT_ANALYTICS에 중단을 저장하고 계정만 삭제한다. 외부 삭제는 커밋 뒤 시작하며 실패·진행 조회는 기존 일일 cleanup이 처리한다. GA4 전체 접수와 Amplitude 완료 후 탈퇴 회원의 분석 행을 제거한다. GA4 접수를 실제 삭제 완료로 표시하지 않는다.
탈퇴 성공 뒤 브라우저에 저장하는 기존 중단 설정으로 Clarity도 신규 수집을 멈춘다. 로그아웃·새로고침 뒤에도 해당 브라우저는 중단 상태를 유지한다. Clarity의 기존 기록 삭제는 연동하지 않으며 별도 삭제 상태를 추가하지 않는다.

## 탈퇴에 따른 권한 말소 감사 기록 (2026-10-31)

기존 `ACCOUNT_LEAVE_REASON`은 계정 ID 없는 탈퇴 사유 집계로 유지한다. 별도로 `ADMIN_AUDIT_LOG`에 본인을 행위자·대상으로 캡틴 권한 말소 `ACCOUNT_ROLE_REVOKE`를 남긴다. ACTIVE/COMPLETED 네비게이터 참여는 행마다 `PARTICIPANT_REVOKE`를 남긴다. 완료한(COMPLETED) 네비게이터도 끝난 스터디의 출석 · 스터디 규칙을 고칠 수 있어 권한이 남아 있기 때문이다(2026-12-05, [study-participant 「완료」](../study-participant/spec.md#완료-completed). 회차는 2026-12-06 부터 끝난 스터디라 막힌다 — [회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일)). 이미 중단된 참여는 중복 기록하지 않는다. IP·이전 역할·참여 ID·`REASON=ACCOUNT_DELETION`을 담고 생성일부터 3년 보관한다. 저장 실패 시 탈퇴 DB 변경도 롤백한다. [공통 정리 스펙](../data-retention/spec.md).

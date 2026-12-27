# 스터디 회차(미팅) API Spec

> 웹 알림 연동 예정([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) `N08`~`N12`): 회차 추가(`N08`)·일시 변경(`N09`, 반 시간 일괄 이동 포함)·삭제(`N10`, 일괄 삭제 포함)는 모두 저장 요청 1건당 수신자별 1건으로 묶어 발송하며, 킥오프는 `킥오프`로 표기한다. 발표자 지정·해제(`N11`·`N12`)는 운영자의 회차 수정으로 다른 멤버를 바꾼 경우만 발송하고 본인 발표 신청·취소는 제외한다.

> 시간대 확장 (2026-11-22): 시간대 확장의 조회·기존 회차 수정·신규 입력 기준은 회차 등록 PRD §8을 따른다. 기존 API의 UTC 전달·반 날짜 검증 계약은 유지한다. [확장 PRD](../../01-planning/stories/timezone-expansion/PRD.md) · [회차 등록 PRD](../../01-planning/stories/navigator-register-sessions/PRD.md#8-시간대).

> ERD: [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) · [STUDY_GROUP](../../docs/erd/STUDY_GROUP.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md)
> Story PRD: [회차 등록](../../01-planning/stories/navigator-register-sessions/PRD.md) · [크루 발표자 신청](../../01-planning/stories/crew-apply-presenter/PRD.md)
> 갱신: 2026-11-16 — 담당 캡틴 판정을 `STUDY.CREATED_BY` 에서 `STUDY.OWNER_CAPTAIN_ID` 로 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md)). 처음 값은 만든 캡틴, 백오피스 신청자 탭에서 바꾼다
> 갱신: 2026-11-18 — 반별 스터디 시간을 바꿀 때 시작 전 회차도 옮길 수 있다 (결정 14, [반 스펙 「반 이름 · 반별 스터디 시간」](../study-group/spec.md#반-이름--반별-스터디-시간))
> 갱신: 2026-12-06 — 끝난 스터디의 회차는 바꾸지 않고, 회차는 종료일 전으로만 잡는다 (결정 15, 아래 「끝난 스터디 · 종료일」)
> 생성일: 2026-10-02
> 상태: 구현중 (2026-10-07 — 백엔드) · 2026-10-23 — 삭제 2개 말고 구현완료. 삭제는 코드 경로가 스펙과 다르다 (아래 표) · 2026-10-24 — 백오피스 회차 쓰기 · 규칙 추가 (아래 「백오피스 회차 쓰기 · 규칙」)
>
> Story PRD:
> - [네비게이터로서, 스터디 회차를 등록할 수 있다](../../01-planning/stories/navigator-register-sessions/PRD.md)
> - [네비게이터는 회차 상세 페이지에서 주간 진행을 이끌 수 있다. (ST-052)](../../01-planning/stories/navigator-lead-meeting/PRD.md)
>
> 관련 스펙: [명부·출석](../attendance/spec.md) — 출석 조회·upsert 만 다루고 범위를 닫아 둔 스펙이라 여기서 고치지 않는다. 이 스펙이 만들고 지운 회차·출석 행은 그 스펙의 `GET /api/studies/{studyId}/attendances` 와 [내 스터디](../my-studies/spec.md) 에 그대로 보인다.

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/studies/{studyId}/meetings | 분반 회차 목록 (발표자 · 규칙 포함) | O (그 분반 참여자 · 캡틴) | 구현완료 |
| POST | /api/studies/{studyId}/meetings | 회차 추가 (한 번 · 반복) | O (그 분반 네비게이터 · 캡틴) | 구현완료 |
| PUT | /api/studies/{studyId}/meetings/{meetingId} | 회차 수정 (시각 · 제목 · 발표자) | O (그 분반 네비게이터 · 캡틴) | 구현완료 |
| DELETE | /api/studies/{studyId}/meetings | 회차 삭제 — 한 분반의 회차 하나 이상을 한 번에 (본문 `studyGroupId` · `meetingIds`, 전부 아니면 하나도) | O (그 분반 네비게이터 · 캡틴) | 구현완료 |
| PUT | /api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me | 발표 신청 (빈 칸에 나) | O (그 분반 참여자) | 구현완료 |
| DELETE | /api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me | 발표 신청 취소 (내 이름 빼기) | O (그 분반 참여자) | 구현완료 |
| PUT | /api/studies/{studyId}/groups/{groupId}/rules | 스터디 규칙 저장 | O (그 분반 네비게이터 · 캡틴) | 구현완료 |
| GET | /api/admin/studies/{studyId}/groups/{groupId}/meetings | 반 회차 목록 (백오피스 일정 탭 — 킥오프 · 발표자 포함) | O (ADMIN) | 구현완료 |
| POST | /api/admin/studies/{studyId}/groups/{groupId}/meetings | 회차 추가 (백오피스 일정 탭 — 사이트 회차 추가와 같은 규칙) | O (ADMIN) | 구현완료 |
| PUT | /api/admin/studies/{studyId}/groups/{groupId}/meetings/{meetingId} | 회차 수정 (백오피스 — 시각 · 제목 · 발표자) | O (ADMIN) | 구현완료 |
| DELETE | /api/admin/studies/{studyId}/groups/{groupId}/meetings | 회차 일괄 삭제 (백오피스 — 본문 `meetingIds`) | O (ADMIN) | 구현완료 |
| PUT | /api/admin/studies/{studyId}/groups/{groupId}/rules | 스터디 규칙 저장 (백오피스) | O (ADMIN) | 구현완료 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

---

## 회차 상세 (ST-052)

상태: 스펙작성중. **새 엔드포인트 · 필드 · 마이그레이션은 없다.**

- 회차와 권한: `GET /api/studies/{studyId}/meetings` 의 `meetings[]` 에서 회차 ID 로 고른다. 편집 여부는 `me.canEdit`
- 제목: `title`(50자). 저장은 `PUT …/meetings/{meetingId}` 에 지금의 `scheduledAt` 과 함께 보낸다. 이 API 의 수정 규칙을 그대로 따른다(시작한 회차 · 끝난 스터디는 보기만)
- 킥오프 회차는 회차 상세를 열지 않는다
- 출석: [명부·출석 스펙](../attendance/spec.md) 의 `GET` · `POST /api/me/studies/{studyId}/attendances`

## 결정 사항

PRD 「4. 미확정」 을 아래로 닫는다. 1~6 · 9~12 는 기획(세은님)과 합의(3 은 2026-10-02, 2 · 9~12 는 2026-10-05 답변), 7~8 은 이 스펙에서 정했다. 13 은 2026-10-15 일괄 삭제 API 요구로 더했다.

| # | 항목 | 결정 | 근거 |
|---|---|---|---|
| 1 | 제목 · 회차 번호 | `STUDY_MEETING.TITLE` VARCHAR(50) NULL 추가. 회차 번호는 저장하지 않고 분반 회차를 `SCHEDULED_AT` 오름차순으로 센 순번으로 계산 | 번호를 저장하면 추가·삭제·수정 때마다 뒤 회차를 전부 다시 써야 한다. PRD 계산 규칙과 같다 |
| 2 | 반복 | **반복 묶음 ID 를 저장한다** — `STUDY_MEETING.SERIES_ID` VARCHAR(36) NULL. 한 요청으로 회차를 2개 이상 만들면 서버가 UUID 하나를 만들어 그 회차 모두에 넣는다. 한 번만 만든 회차는 null. 요청 바디는 그대로다. **쓰는 기능은 아직 없다** — 삭제·수정은 한 회차씩이고(PRD 3-5 「이후 반복 모두」 없음), 목록의 반복 표시도 두지 않는다 | 기획 답변 (2026-10-05). 반복 단위 수정·삭제를 나중에 붙이려면 만들 때 묶음을 남겨야 한다 — 저장하지 않고 지나간 회차는 나중에 묶을 방법이 없다 |
| 3 | 권한 | 그 분반의 `STUDY_PARTICIPANT.PARTICIPANT_ROLE = LEADER` 또는 **그 스터디의 담당 캡틴**(`STUDY.OWNER_CAPTAIN_ID = 나`, 2026-11-16 — 그전엔 `CREATED_BY`). 다른 캡틴(ADMIN)은 이 사용자 사이트 API 에서 특별 대우하지 않는다 — 참여했으면 크루, 아니면 403. 서버에서 검증 | PRD 권한 절 + POL-0001 「회차 관리 — 담당 반에 한해 캡틴, 네비게이터」. 「담당 캡틴」을 스터디를 만든 캡틴으로 정했다 (기획 답변 2026-10-06). 운영자 전체 관리는 백오피스(`/api/admin`) 몫 |
| 4 | 회차 변경 알림 | 범위 밖 | 알림 스펙([notification](../notification/spec.md))에 이벤트가 생기면 따로 붙인다 |
| 5 | 첫 회차 등록 시 `STUDY.STATUS` | **`OPEN → ONGOING` 으로 바꾸지 않는다** | `Study.recruitStatus()` 가 `status == OPEN` 일 때만 값을 주고 그 밖엔 null 이라, 모집 중에 회차를 미리 깔면 모집이 닫힌다 (`phase()` 도 시작 전 ONGOING 을 「종료」 로 판정한다). 공개 여부는 #174 이후 `isPubliclyVisible()` 이 `status != DRAFT` 라 영향이 없다. 「진행 중」 은 지금처럼 `Study.phase()` 가 `STUDY.START_AT` 경과로 판정한다. [STUDY ERD 전이표](../../docs/erd/STUDY.md)와 어긋나 ERD 에 메모를 남겼다 |
| 6 | 클럽(모임형이 아닌 출석) | ~~범위 밖~~ → 2026-12-13 클럽 기수도 회차가 출석 단위다 — 날마다 회차 하나를 기수를 만들 때 함께 만든다([club-cohort](../club-cohort/spec.md) 「날마다 회차」). 이 API 로 클럽 기수에 회차를 추가할 수도 있고, 그때는 출석 행(`ABSENT`)을 미리 넣지 않는다 | 클럽의 출석 단위가 회차인지부터 정해지지 않았다 (2026-12-13 #613 논의에서 회차로 정함) |
| 7 | API 경로 | `/api/studies/{studyId}/meetings` (+ `/{meetingId}`) | 아래 「경로」 |
| 8 | 반복 전달 방식 | **날짜 목록**(`scheduledAts[]`, UTC)으로 보낸다. 규칙(매일·매주·요일·종료일)은 보내지 않는다 | 아래 「반복을 날짜 목록으로 보내는 이유」 |
| 9 | 누가 보나 | **그 분반 참여자 전원이 목록을 본다.** 고치기(추가·수정·삭제·규칙)는 네비게이터·캡틴 | 구글 시트 출석부를 참가자 모두가 보던 것을 옮긴다. 아래 「권한 판정」 |
| 10 | 발표자 | `STUDY_MEETING.PRESENTER1_PARTICIPANT_ID` · `PRESENTER2_PARTICIPANT_ID` (BIGINT NULL → `STUDY_PARTICIPANT.ID`). 네비게이터·캡틴은 누구든 지정. 크루는 빈 칸에 자기만 넣고 자기만 뺀다(선착순, 한 회차에 한 칸). 발표 여부는 따로 저장하지 않는다 — 출석부의 발표 표시·횟수는 이 두 칸에서 계산 | 시트의 「발표자1·2」 칸과 「발표 여부」 칸이 같은 사실을 두 번 적어 어긋났다. 하나만 둔다 |
| 11 | 킥오프 | `STUDY_GROUP.GROUP_TYPE` VARCHAR(16) NOT NULL DEFAULT `REGULAR` — `KICKOFF` · `REGULAR`. **킥오프는 반(STUDY_GROUP)이다** — `GROUP_TYPE = KICKOFF` 인 별도 반을 스터디 생성 시 함께 만든다. 그 반의 회차가 킥오프(0회차)이고 번호 0이다. 킥오프 반은 삭제할 수 없고 발표자가 없다. **킥오프 일시는 스터디 등록(`POST /api/admin/studies`)의 `kickoffAt` 또는 스터디 수정(`PATCH /api/admin/studies/{studyId}`)의 `kickoffAt` 으로 정한다** — 회차 추가는 킥오프를 만들지 않고, 사용자 사이트에서는 고치지 않는다 (2026-10-22 결정, 2026-12-07 수정 — `PUT .../kickoff` 엔드포인트 제거). **출석은 찍고 출석률에서 뺀다** | 모든 스터디는 킥오프에서 규칙·일정·발표자를 정한다. 시트는 0회차로 적고 참석만 기록했다. `STUDY_MEETING.MEETING_TYPE` 컬럼은 V78 에서 삭제됐다 |
| 12 | 스터디 규칙 | `STUDY_GROUP.RULES` VARCHAR(500) NULL — 500자 이하. 네비게이터·캡틴이 고치고 참여자 전원이 본다 | 시트의 규칙 칸. 반마다 진행 방식이 달라 분반에 둔다 |
| 13 | 일괄 삭제 | **한 요청으로 지운다** — `DELETE /api/studies/{studyId}/meetings`, 바디 `{ "studyGroupId": 7, "meetingIds": [...] }` (한 회차만 지울 때도 이것 하나 — 2026-10-24, 회차마다 부르는 단건 경로는 두지 않는다). 한 분반의 회차만, 한 트랜잭션에서 **전부 지우거나 하나도 안 지운다**. 하나라도 시작했거나 킥오프면 409 로 전부 거절하고, 메시지에 막힌 회차 번호를 적는다 | 화면은 체크박스로 골라 한 번에 지운다(share 10-14). 회차마다 DELETE 를 부르면 중간 실패 때 일부만 지워진 채 남고, 화면이 실패 목록을 모아야 한다. 한 번에 잠그고 판정하면 「지웠다 / 안 지웠다」 둘뿐이다. 아래 「회차 삭제 (일괄)」 |
| 14 | 반별 스터디 시간 바꾸기와 회차 | 반 시간대 · 정규 시각을 바꾸는 `PATCH /api/admin/studies/{studyId}/groups/{groupId}` 에 `moveUpcomingMeetings: true` 를 실으면 **시작 전 회차**(위 「시작한 회차」 판정의 반대. 킥오프는 별도 반이라 옮기지 않는다 — V78)를 같은 트랜잭션에서 옮긴다. 날짜는 옛 시간대의 현지 날짜를 그대로, 시각은 새 정규 시각(시간대만 바꾸면 회차마다의 벽시계 시각)을 새 시간대로 다시 계산한다. 시작한 회차는 그대로. 옮긴 결과가 지난 시각이면 400, 다른 회차와 같은 날이면 409 로 반 시각까지 전부 되돌린다. 끝난 스터디 · 종료일 뒤도 같이 되돌린다 (결정 15). 잠금은 아래 「잠금」 의 수정과 같은 순서 (2026-11-18 기본값 결정 「묻고 옮긴다」) | 반 시각만 바뀌고 이미 만든 회차는 옛 시각에 남아 표와 디스코드 출석이 어긋났다. 회차마다 고치게 두면 반복 회차 수십 개를 손으로 옮겨야 한다. 화면이 옮길지 묻고, 기본은 옮기지 않는다 |
| 15 | 끝난 스터디 · 종료일 | **끝난 스터디는 회차를 만들거나 고치거나 지우지 않는다** — 409 `STUDY_ENDED`. 아직 오지 않은 회차 · 발표 신청 · 킥오프 · 반 시간과 함께 옮기기도 같다. **종료일(`STUDY.END_AT`)이 있으면 회차는 그 전으로만 잡는다** — 시작 시각이 종료일과 같거나 뒤면 400 `MEETING_AFTER_STUDY_END`. 출석 · 회고 · 규칙 저장은 막지 않는다 (2026-12-06, ZAPP #197 · #198) | 끝난 뒤의 기록을 바꾸지 않는다 ([ERD STUDY](../../docs/erd/STUDY.md) `ENDED` 읽기 전용). 끝난 스터디에서 남은 회차를 고치며 발표자 칸을 보내면 완료한 발표자가 진행 중 명부에 없어 400 이 나던 길([명부 스펙](../study-participant/spec.md) 알려진 한계)도 사라진다. 아래 「끝난 스터디 · 종료일」 |

### 경로

- 사용자 사이트(내 스터디 → 스터디 일정)가 부르므로 `/api` 아래, `/api/admin` 이 아니다 ([endpoint-convention](../../docs/backend-development-guide/api/endpoint-convention.md#관객으로-경로를-가른다--apiadmin)). 백오피스 일정 탭은 `/api/admin/studies/{studyId}/groups/{groupId}/...` 를 따로 부른다 — 아래 「백오피스 회차 쓰기 · 규칙」. 규칙(날짜 · 잠금 · 출석 행)은 같고 권한만 다르다
- 출석과 같은 모양을 따른다 — `/api/studies/{studyId}/attendances` 처럼 스터디 아래 하위 리소스, 분반은 `studyGroupId` 로 지정. 회차 ID 가 전역 고유라 `/study-groups/{groupId}` 를 경로에 끼우지 않는다.
- 수정은 `PUT` — 시각·제목은 늘 함께 보내 전체 교체한다. 발표자 두 칸만 예외로, **바꾼 칸만 보내고 빠진 칸은 그대로 둔다**(아래 회차 수정). 화면을 연 사이 크루가 신청한 칸을 옛 값으로 덮지 않기 위해서다.

### 반복을 날짜 목록으로 보내는 이유

서버는 어느 쪽이든 같은 날 중복 · 1년 상한 · 지난 시각을 다시 검증해야 한다(PRD 3. 처리). 차이는 **반복 전개를 누가 하느냐**다.

| | 규칙으로 보냄 | 날짜 목록으로 보냄 (채택) |
|---|---|---|
| 서버 | 매일·매주·요일 전개 + 시간대·서머타임 계산 + 겹치는 날 건너뛰기를 새로 구현 | 받은 시각 하나하나를 검증만 한다 |
| 미리보기(PRD 7-6) | 화면도 같은 전개를 해야 한다 → **같은 규칙을 두 곳에서 구현**, 어긋나면 미리보기와 실제 결과가 다르다 | 화면이 전개한 결과를 그대로 보낸다 → 미리보기 = 저장 결과 |
| 서머타임 | 서버가 분반 시간대로 계산 | 화면이 현지 시각 → UTC 로 바꿔 보낸다 (PRD 7-2 「서버에는 UTC 로 보낸다」 와 같다) |
| 검증 강도 | 같음 — 서버는 결과 날짜들로 판정한다 | 같음 |

전개 규칙(시작 날짜 이후 첫 해당 요일, 종료일 포함 등)은 화면의 일이고, 서버가 지켜야 할 불변식(중복·상한·과거)은 목록만으로 다 검사된다. 서버에 규칙 엔진을 둘 이유가 없다.

**1년 상한은 두 겹이다** (2026-11-16 기획 결정 — 31일 상한을 1년으로 늘림). PRD 7-4 의 「시작 일자 ~ 1년 뒤 같은 날」 은 화면이 **고른 기간**을 막는다(2/29 시작이면 다음 해 2/28). 서버는 고른 기간을 받지 않으므로 **만들어지는 회차들**이 1년 안에 드는지만 다시 본다 (아래 회차 추가 검증). 같은 날 중복이 막히므로 개수도 여기서 묶인다 — 매일이면 최대 366~367개. 입력자의 시간대와 반 시간대가 다르면 서머타임 전환으로 입력 1년이 반 달력에서는 1년 하루에 걸칠 수 있다. 화면은 겹치는 날을 제외한 실제 생성 회차를 반 시간대 날짜로 환산해 `마지막 날 ≤ 첫 날 + 1년`도 검사한다. 넘으면 추가 전에 입력 종료일을 어디까지 줄여야 하는지 안내하며, 회차를 임의로 잘라 저장하지 않는다.

### 권한 판정

**고치기**(추가 · 수정 · 삭제 · 규칙 저장):

1. 그 스터디의 담당 캡틴(`STUDY.OWNER_CAPTAIN_ID = 나`) → 통과. **다른 ADMIN 은 통과하지 않는다** — 참여했으면 아래 크루 판정을 따른다
2. `STUDY_PARTICIPANT` 에 `(STUDY_GROUP_ID = 대상 분반, ACCOUNT_ID = 나, PARTICIPANT_ROLE = LEADER, STATUS IN (ACTIVE, COMPLETED))` 행이 있으면 통과 — 참여 중단(`WITHDRAWN`)한 네비게이터는 빠지고, 완료한 네비게이터는 끝난 스터디에서도 이 판정을 통과한다 (`StudyCaptainGuard.NAVIGATOR_STATUSES`, 2026-12-05). 끝난 스터디의 회차는 권한과 따로 아래 「끝난 스터디 · 종료일」 이 막는다 — 규칙 · 출석은 고친다
3. 그 밖 → 403

**보기**(목록 GET): 위 1·2 이거나, **그 스터디**에 내 명부 행(`STATUS IN (ACTIVE, COMPLETED)` — 끝난 스터디의 완료자도 본다, 2026-12-05)이 있으면 통과 — 크루 · 네비게이터도 같은 스터디의 다른 반 일정을 캡틴처럼 본다. 보기만 하고 `canEdit` 은 위 1·2 그대로다 (2026-11-29). 그 밖 → 403

**발표 신청·취소**: 그 분반에 내 활성 명부 행이 있어야 한다. **캡틴 우회 없음** — 발표자 칸에 넣을 명부 행이 없으면 신청할 수 없다. 명부에 없는 (만든) 캡틴은 회차 수정(PUT)으로 지정한다.

> 기존 `@RequireCaptainOrNavigator` · `StudyCaptainGuard` 는 `SYSTEM_ROLE = ADMIN` 이면 누구나 통과시킨다. 이 스펙의 사용자 사이트 API 에서는 「그 스터디의 담당 캡틴」(`STUDY.OWNER_CAPTAIN_ID`)으로 좁혀야 한다 (구현 메모).

> 기존 `StudyCaptainGuard.assertCaptainOrNavigator` 는 **스터디** 범위로 본다. 회차는 **분반** 범위라 같은 스터디의 다른 분반 네비게이터는 통과하면 안 된다 — 분반 범위 판정이 따로 필요하다.
>
> [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md) 스터디 단위 표에 「회차 관리」 행을 더했다 — 「담당 반에 한해 캡틴, 네비게이터」 (기획 답변 2026-10-02).

### 「시작한 회차」 판정

`now >= SCHEDULED_AT` **또는** `START_AT IS NOT NULL` 이면 시작한 회차다. 수정·삭제를 거절한다(409 `MEETING_ALREADY_STARTED`). 스터디 일정 화면은 이 회차를 흐린 줄로 보이고 칸을 잠근다 (PRD 3-2).

PRD 는 `SCHEDULED_AT` 경과만 말하지만, 디스코드 출석 체크가 예정 시각 전에 회차를 열 수 있다(`StudyMeeting.start`, [discord-attendance](../discord-attendance/spec.md)). 그때는 출석이 이미 찍혀 있어 PRD 3-2 의 「시작한 회차는 고치거나 지울 수 없다 — 출석이 기록돼 있다」 와 같은 이유로 막는다.

### 「같은 날」 판정

분반 시간대(`STUDY_GROUP.TIMEZONE`)의 현지 날짜(`LocalDate`)로 본다. `TIMEZONE` 이 비어 있으면 `Asia/Seoul`. 1년 상한도 같은 현지 날짜로 잰다 — `max(날짜) ≤ min(날짜) + 1년` (`LocalDate.plusYears(1)`). 배열 순서는 상관없고, UTC 경과 시간으로 재지 않는다.

### 끝난 스터디 · 종료일

결정 15. 판정은 `Study` 의 메서드 두 개에만 있고, 회차를 만들거나 고치거나 지우는 아래 경로가 모두 같은 메서드를 부른다. 반 · 스터디 삭제가 회차를 함께 지우는 정리는 이 판정 밖이다.

| 판정 | 메서드 | 거절 |
|---|---|---|
| 끝난 스터디 | `Study.assertMeetingsChangeable(now)` — `isEnded(now)`: 저장된 `ENDED` · `CLOSED` 이거나 `END_AT` 이 지났다(작성 중 `DRAFT` 는 빼고). 종료일이 지난 뒤 스케줄러가 `ENDED` 로 저장하기 전 1분 사이도 끝난 것으로 본다 | 409 `STUDY_ENDED` 「끝난 스터디의 회차는 바꿀 수 없습니다.」 |
| 종료일 뒤 | `Study.assertMeetingsBeforeEnd(시각들, 분반 시간대)` — 초로 자른 시작 시각이 `END_AT` 과 같거나 뒤. `END_AT` 이 비어 있으면 보지 않는다 | 400 `MEETING_AFTER_STUDY_END` 「스터디 종료(1/1(금) 00:00 KST) 전으로만 회차를 잡을 수 있습니다.」 — 종료 시각은 분반 시간대로 적고 시간대 약칭(`KST` · `EST` …)을 붙인다. 사이트 표는 보는 사람이 고른 시간대로 그리므로 약칭이 없으면 어느 시각인지 알 수 없다 |

| 경로 | 끝난 스터디 | 종료일 뒤 |
|---|---|---|
| 회차 추가 (사이트 · 백오피스) | 409 | 보낸 시각 중 하나라도 걸리면 400. 일부만 만들지 않는다 |
| 회차 수정 (사이트 · 백오피스) | 409 | 시각을 바꿀 때만 본다. 제목 · 발표자만 고치면(시각 그대로) 보지 않는다 — 종료일보다 늦게 잡혀 있던 회차도 제목은 고친다 |
| 회차 삭제 (사이트 · 백오피스) | 409 — 아직 오지 않은 회차도 | 해당 없음 |
| 발표 신청 · 취소 | 409 — 완료한 크루도 진행 중 명부 검사보다 먼저 이 거절을 받는다. 참여 중단한 사람은 403 그대로 | 해당 없음 |
| 킥오프 정하기 (백오피스) | 409 — 지난 날로 적는 것도 | 400 |
| 반 시간 바꾸며 회차 옮기기 (결정 14) | 시각이 바뀌는 회차가 있을 때만 409, 반 이름 · 시각까지 되돌린다. 시각이 바뀌는 회차가 없거나(회차가 모두 지났다) 옮기기를 고르지 않은 반 시간 바꾸기는 받는다 | 시각이 바뀌는 회차 중 하나라도 걸리면 400, 전부 되돌린다 |

- 순서: 권한(403) · 없는 회차(404) 다음, 회차마다의 판정(킥오프 403 · 시작한 회차 409 · 지난 시각 400) 앞에서 끝난 스터디를 본다. 시각은 잠금을 얻은 뒤에 잰다 (아래 「잠금」 4)
- 종료일은 바뀔 시각으로 보고, 회차를 고치기 전에 본다. 회차 수정은 시작한 회차 409 다음, 지난 시각 400 앞이고, 반 시간과 함께 옮기기는 회차를 하나도 옮기기 전이다
- 막지 않는 것: 출석 수정([명부·출석](../attendance/spec.md) — 완료한 네비게이터도 끝난 뒤 출석을 고친다, 2026-12-05) · 회고 · 스터디 규칙 저장(분반의 글이고 회차를 만들지 않는다) · 목록 조회
- `me.canEdit` 은 그대로다 — 일정 · 출석 · 공지 탭이 같은 값을 쓰고, 완료한 네비게이터는 끝난 뒤에도 출석을 고친다. 사용자 사이트 일정 탭은 스터디 상세(`GET /api/studies/{studyId}`)의 `phase = CLOSED` 로 회차 추가 · 수정 · 삭제 칸과 발표 신청 칩을 숨긴다 — `phase` 의 `CLOSED` 는 이 판정과 같은 `Study.isEnded` 다. 화면을 연 사이 끝나면 저장할 때 409 를 받고 `errorMessage` 를 그대로 보인다 (2026-12-17)
- 종료일을 이미 있는 회차보다 앞으로 당기는 것은 이 판정이 막지 않는다 — 회차는 그대로 남는다. 종료일 입력(ZAPP #195)이 정한다
- 기본값으로 정했다가 기획 확인(PR #595 리뷰, 2026-12-06)으로 확정한 것: 여러 회차 중 일부만 넘어도 전부 거절 · 끝난 스터디의 남은 회차 삭제도 막음 · 발표 신청 · 취소와 킥오프도 막음

### 잠금

추가·수정·삭제(그리고 반별 스터디 시간을 바꾸며 회차를 옮길 때, 결정 14)는 한 트랜잭션에서 아래 순서로 잠근 뒤 검증한다.

1. `STUDY_GROUP` 행 `FOR UPDATE` — 회차가 하나도 없는 분반에서도 동시 추가를 줄 세운다. 회차 행만 잠그면 잠글 행이 없어 두 요청이 함께 INSERT 까지 가다 교착할 수 있다.
2. **수정·삭제 · 반별 스터디 시간과 함께 옮기기만** 분반 회차 `FOR UPDATE` (`StudyMeetingRepository.findByStudyGroupIdForUpdate`) — 디스코드 출석이 같은 잠금으로 회차를 자동 시작한다. 이 잠금을 쥔 뒤에 「시작한 회차」 를 판정해야, 판정 직후 디스코드가 그 회차를 여는 일이 없다. 추가는 회차 행을 잠그지 않는다 — 시작 판정이 없고, 회차 범위를 `FOR UPDATE` 로 잡으면 회차 없는 두 분반이 인덱스 끝 gap 을 함께 잡고 서로의 INSERT 를 기다리다 교착한다. 대신 분반 잠금을 트랜잭션의 첫 조회로 둬서, 그 뒤의 일반 조회가 먼저 끝난 같은 분반 추가를 보게 한다 (REPEATABLE READ 스냅샷은 첫 일반 조회 때 잡힌다).
3. 추가는 회차를 **예정 시각 오름차순**으로 INSERT 한다. 디스코드 출석은 한 트랜잭션에서 여러 분반의 회차를 차례로 잠그는데, 그 잠금이 이 분반 앞 gap 을 쥔 상태에서 뒤쪽 회차를 먼저 넣으면 디스코드는 그 미커밋 행을, 추가는 앞쪽 gap 을 서로 기다려 교착한다. 앞에서부터 넣으면 아무 행도 넣기 전에 기다린다.
4. 「시작한 회차」·「지난 시각」 은 잠금을 얻은 **뒤** 의 시각으로 잰다 — 잠금을 기다리는 동안 예정 시각이 지날 수 있다.
5. 예정 시각은 초로 잘라 검증·저장한다. `SCHEDULED_AT` 은 소수초 없는 `DATETIME` 이라 MySQL 이 반올림하면 검증한 날짜와 저장된 날짜가 갈린다.

**출석 upsert 도 회차를 잠그고 읽는다.** 쓰기 자체도 한 문장 upsert 로 바꿨다 ([명부·출석 스펙](../attendance/spec.md) 서버 동작). `POST /api/studies/{studyId}/attendances` 는 스터디 단위 권한이라 다른 분반 네비게이터도 이 분반 출석을 쓸 수 있다. 회차 검증을 잠금 없이 하면, 검증과 저장 사이에 회차가 지워져 지운 회차의 출석 행이 다시 생긴다 (`STUDY_ATTENDANCE → STUDY_MEETING` 외래키는 없다). upsert 가 대상 회차를 잠그고 읽게 바꾸면 삭제가 먼저 커밋된 경우 회차를 못 찾아 기존 계약대로 400 이 나간다 — [명부·출석 스펙](../attendance/spec.md)의 계약은 그대로다.

---

## 분반 회차 목록

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies/{studyId}/meetings`
- **인증**: 필요 — 그 분반 참여자 · 캡틴 (위 「권한 판정」 보기)
- **설명**: 한 분반의 회차를 킥오프부터 지난 회차까지 일정순으로 돌려준다. 화면 머리(분반 이름 · 시간대 · 정규 시작 시각 · 네비게이터 · 규칙)와 내 권한도 함께.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

| 이름 | 타입 | 필수 | 설명 |
|------|------|------|------|
| studyGroupId | Long | N | 분반 ID. 없으면 이 스터디에서 내 명부 행(`STUDY_PARTICIPANT STATUS IN (ACTIVE, COMPLETED)`, 역할 무관)이 속한 분반 — 한 기수 안 활성 소속은 하나. 반 이동 후 이전 WITHDRAWN 행은 무시된다. 명부에 없는 캡틴은 필수 → 없으면 400. 정한 분반에 대해 권한 판정은 그대로 한다 |

### Request Body

없음

### Response — 200

```json
{
  "studyGroup": {
    "id": 3,
    "name": "목요일반",
    "timezone": "Asia/Seoul",
    "startTime": "20:00",
    "navigatorName": "jamiekim80",
    "rules": "1. 각 주차에 최대 2명이 발표합니다.\n2. ..."
  },
  "me": { "participantId": 77, "canEdit": false },
  "participants": [
    { "participantId": 77, "name": "홍길동" },
    { "participantId": 78, "name": "건우" }
  ],
  "meetings": [
    {
      "id": 40,
      "type": "KICKOFF",
      "number": 0,
      "scheduledAt": "2026-09-24T11:00:00Z",
      "title": "킥오프",
      "presenter1": null,
      "presenter2": null,
      "started": true
    },
    {
      "id": 41,
      "type": "REGULAR",
      "number": 1,
      "scheduledAt": "2026-10-01T11:00:00Z",
      "title": "오리엔테이션",
      "presenter1": { "participantId": 78, "name": "건우" },
      "presenter2": null,
      "started": true
    }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| studyGroup.id | Long | N | 분반 ID. 추가 요청에 그대로 쓴다 | STUDY_GROUP.ID |
| studyGroup.name | String | N | | STUDY_GROUP.NAME |
| studyGroup.timezone | String | N | IANA. 화면 시각 기준. 비어 있으면 `Asia/Seoul` | STUDY_GROUP.TIMEZONE |
| studyGroup.startTime | String | Y | 분반 정규 시작 시각, 분반 시간대의 현지 `HH:mm`. 추가 창 시작 시각 기본값(PRD 7-2). `START_AT` 이 비어 있으면 null | 계산: `STUDY_GROUP.START_AT` 을 분반 시간대로 바꾼 시각 |
| meetings | Array | N | `scheduledAt` 오름차순. 없으면 `[]` | STUDY_MEETING (`STUDY_GROUP_ID` = 분반) |
| studyGroup.navigatorName | String | Y | 시트 머리의 「네비게이터」. 2명 이상이면 `", "` 로 이음. 없으면 null | STUDY_PARTICIPANT(LEADER, `ACTIVE` · `COMPLETED`) → ACCOUNT 닉네임, 가입 순 |
| studyGroup.daysOfWeek | String[] | Y | 반 정기 요일. `mon`…`sun` 소문자. 미정이면 null | STUDY_GROUP.DAYS_OF_WEEK |
| studyGroup.rules | String | Y | 스터디 규칙. 없으면 null | STUDY_GROUP.RULES |
| study.discordChannelUrl | String | Y | 정보 카드 「디스코드」 버튼. 완료한 참여자는 클럽 로비 초대. 없으면 null — 버튼을 두지 않는다 | STUDY.DISCORD_CHANNEL_URL |
| study.driveUrl | String | Y | 정보 카드 「자료실」 버튼. 없으면 null | STUDY.DRIVE_URL |
| me.participantId | Long | Y | 내 명부 행(`ACTIVE` · `COMPLETED`). 명부에 없는 캡틴은 null | STUDY_PARTICIPANT.ID |
| me.canEdit | Boolean | N | true 면 네비게이터·캡틴 — 화면이 표를 고칠 수 있게 연다 | 계산: 위 「권한 판정」 고치기 |
| groups | Array | N | 반 고르기 — 이 스터디의 반 전부 `{ id, name }`, ID 순. 화면은 반이 둘 이상이면 일정 · 출석 탭 위에 반 고르기를 둔다 (내 반이 기본) | STUDY_GROUP (`STUDY_ID` = 이 스터디) |
| participants | Array | N | 발표자 드롭다운 후보. 그 분반 활성 참여자, 이름순. `name` 은 디스코드 닉네임이 없는 계정에서 null — 화면은 「(알 수 없음)」 | STUDY_PARTICIPANT `STATUS = ACTIVE` |
| meetings[].id | Long | N | | STUDY_MEETING.ID |
| meetings[].type | String | N | `KICKOFF` · `REGULAR` | 계산: `STUDY_GROUP.GROUP_TYPE` — 킥오프 반(`KICKOFF`) 소속이면 `KICKOFF`, 그 밖은 `REGULAR` |
| meetings[].number | Int | N | 회차 번호. 킥오프는 0 | 계산: 정규 회차를 `SCHEDULED_AT` 오름차순으로 센 순번 (1부터) |
| meetings[].presenter1 · presenter2 | Object | Y | `{ participantId, name, active }`. 비었으면 null. 킥오프는 늘 null. `active=false` 면 참여를 중단한 사람 — 화면은 「이름 (참여 종료)」. 완료(`COMPLETED`)한 사람은 `true`. `name` 은 null 가능 — 반 이동 등으로 현 명부에 없을 때; 화면은 「(알 수 없음)」 | STUDY_MEETING.PRESENTER1·2_PARTICIPANT_ID → STUDY_PARTICIPANT |
| study.id · study.title | Long · String | N | 지면 머리의 스터디 이름 | STUDY.ID · STUDY.TITLE |
| meetings[].scheduledAt | String | N | UTC ISO 8601 | STUDY_MEETING.SCHEDULED_AT |
| meetings[].title | String | Y | 없으면 null — 화면은 「—」 | STUDY_MEETING.TITLE |
| meetings[].started | Boolean | N | true 면 시작한 회차 — 화면은 흐린 줄, 수정·삭제·발표 신청 불가 | 계산: `now >= SCHEDULED_AT OR START_AT IS NOT NULL` |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | `studyGroupId` 가 없는데 이 스터디 명부에 내가 없음 (캡틴 등) |
| 400 | INVALID_INPUT | `studyGroupId` 가 이 스터디 소속이 아님 |
| 403 | FORBIDDEN | 그 스터디 참여자(`ACTIVE` · `COMPLETED`)도 담당 캡틴도 아님 |
| 404 | NOT_FOUND | 없는 `studyId` · 없는 `studyGroupId` |

### 프론트엔드 사용처

- 프로토타입: `frontend/apps/playground/src/app/(proto)/proto/core/[locale]/my/joined/[id]/schedule/page.tsx` (지금은 브라우저 저장)
- core-front 스터디 일정 → 일정 탭 (미구현)

---

## 회차 추가

### 기본 정보

- **Method**: POST
- **Path**: `/api/studies/{studyId}/meetings`
- **인증**: 필요 — 그 분반 네비게이터 · 캡틴
- **설명**: 한 분반에 회차를 하나 또는 여럿 만든다. 반복은 화면이 날짜로 펼쳐 보낸다. 새 회차마다 분반 참여자 출석을 `ABSENT` 로 만든다. 클럽 기수는 만들지 않는다 — 입력 전의 날은 「기록 없음」이다 ([club-cohort](../club-cohort/spec.md) 「날마다 회차」, 2026-12-13).

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

없음

### Request Body

```json
{
  "studyGroupId": 3,
  "scheduledAts": ["2026-10-15T11:00:00Z", "2026-10-22T11:00:00Z", "2026-10-29T11:00:00Z"],
  "title": "논문 읽기"
}
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| studyGroupId | Long | Y | 이 스터디 소속 분반 → 아니면 400 |
| scheduledAts | String[] (UTC ISO 8601) | Y | 1~367개. 모두 `now` 이후 (지난 시각 → 400). 분반 현지 날짜가 서로 겹치면 400. 현지 날짜 `max ≤ min + 1년` (위 「같은 날」 판정) → 넘으면 400. 킥오프 현지 날짜 이하가 섞이면 400 (결정 11). 종료일(`STUDY.END_AT`)과 같거나 뒤가 하나라도 섞이면 400 `MEETING_AFTER_STUDY_END` (결정 15). 순서 무관 |
| title | String | N | 입력 그대로 50자 이하 → 넘으면 400 (공백도 센다). 공백뿐이면 null 로 저장. 반복이면 모든 회차에 같은 제목 |

- 반복 중 이미 회차가 있는 날은 **화면이 미리보기에서 빼고 보낸다**(PRD 7-6). 서버로 온 목록에 기존 회차와 같은 날이 있으면 건너뛰지 않고 409 로 거절한다 — 미리보기 뒤 다른 사람이 그 날에 회차를 만든 경우라, 조용히 빼면 화면이 보여 준 개수와 결과가 달라진다.

### 서버 동작

한 트랜잭션:

1. 분반을 잠근다 — 트랜잭션의 첫 조회 (위 「잠금」).
2. 권한 판정 (위 「권한 판정」) → 끝난 스터디면 409 `STUDY_ENDED` (결정 15) → 종료일과 같거나 뒤가 섞이면 400 `MEETING_AFTER_STUDY_END` — 하나도 만들지 않는다. 보낸 시각만으로 정해지는 검사라 기존 회차와 견주기 전에 본다 → 분반 회차를 읽는다.
3. 위 검증 + 기존 회차와 같은 날 → 409 `MEETING_DATE_CONFLICT`.
4. `STUDY_MEETING` INSERT (`START_AT`·`END_AT` 은 비운다 — 보이스룸·디스코드가 기록). `scheduledAts` 가 2개 이상이면 UUID 하나를 만들어 모든 행의 `SERIES_ID` 에 넣고, 1개면 null (결정 2). 회차 종류는 반의 `GROUP_TYPE` 으로 판정하므로 회차에 `MEETING_TYPE` 을 저장하지 않는다 (V78).
5. 분반 참여자 중 `STATUS = ACTIVE` 인 사람마다 새 회차 × 참여자 `STUDY_ATTENDANCE(STATUS = ABSENT)` INSERT. `STUDY_ID`·`STUDY_GROUP_ID` 는 비정규화 값으로 채운다. 클럽 기수면 이 단계를 건너뛴다 (2026-12-13).
6. `STUDY.STATUS` 는 건드리지 않는다 (결정 5).
7. 킥오프는 만들지 않는다 — 캡틴이 백오피스에서 정한다 (결정 11, 아래 「킥오프 정하기」). 회차 없는 분반에 처음 추가해도 정규 회차만 생긴다. 킥오프가 아직 없으면 순서 규칙(킥오프 뒤로만)은 걸지 않는다.

> 시작 전 회차의 `ABSENT` 는 결석이 아니다 — 내 스터디는 시작 전 `ABSENT` 를 빈칸으로 보여 주고(`MyStudyQueryService.visibleStatus`), 출석률 분모는 `scheduled_at <= now()` 회차만 센다.
>
> 회차를 만든 **뒤** 합류한 참여자의 출석 행은 이 API 가 만들지 않는다. 명부 GET 은 행이 없으면 `status: null` 로 보여 준다.

### Response — 204 No Content

응답 바디 없음. 회차 번호가 앞뒤로 다시 매겨지므로 화면은 목록을 다시 조회한다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | `scheduledAts` 가 비었거나 367개 초과 (1년 안의 서로 다른 날은 많아야 367일 — 하나씩 보기 전에 거절) |
| 400 | INVALID_INPUT | 첫 날 ~ 마지막 날이 1년을 넘음 |
| 400 | INVALID_INPUT | 지난 시각이 섞임 |
| 400 | INVALID_INPUT | 요청 안에서 같은 날이 둘 이상 |
| 400 | INVALID_INPUT | `title` 50자 초과 |
| 400 | INVALID_INPUT | `studyGroupId` 가 이 스터디 소속이 아님 |
| 400 | MEETING_AFTER_STUDY_END | 종료일과 같거나 뒤인 시각이 섞임 — 화면은 `errorMessage` 를 그대로 보인다 |
| 403 | FORBIDDEN | 그 분반 네비게이터도 캡틴도 아님 |
| 404 | NOT_FOUND | 없는 `studyId` · 없는 `studyGroupId` |
| 409 | MEETING_DATE_CONFLICT | 기존 회차와 같은 날 |
| 409 | STUDY_ENDED | 끝난 스터디 (결정 15) |

### 프론트엔드 사용처

- 프로토타입: 위와 같음 (회차 추가 창)
- core-front 스터디 일정 → 일정 탭 → 회차 추가 후 「저장」 (`ScheduleTab` → `createStudyMeetings`, 제목이 같은 회차끼리 한 요청. 제목이 다른 묶음은 따로 보내고, 만든 묶음은 바로 저장 전 목록에서 빼서 다시 저장할 때 거절된 묶음만 보낸다). `MEETING_AFTER_STUDY_END` · `STUDY_ENDED` 면 `errorMessage` 를 표 위 알림으로 보이고, 다른 실패는 「일정을 저장하지 못했습니다. 다시 저장해 주세요.」 (결정 15)

---

## 회차 수정

### 기본 정보

- **Method**: PUT
- **Path**: `/api/studies/{studyId}/meetings/{meetingId}`
- **인증**: 필요 — 그 분반 네비게이터 · 캡틴
- **설명**: 시작 전 회차 하나의 시각·제목·발표자를 고친다. 회차 ID 는 그대로라 그 회차의 출석(휴가 포함)이 따라온다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |
| meetingId | Long | 회차 ID |

### Query Parameters

없음

### Request Body

```json
{
  "scheduledAt": "2026-10-16T11:00:00Z",
  "title": null,
  "presenter1ParticipantId": 78,
  "presenter2ParticipantId": null
}
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| scheduledAt | String (UTC ISO 8601) | Y | `now` 이후 → 아니면 400. 이 회차를 뺀 분반 회차와 같은 날 → 409 `MEETING_DATE_CONFLICT`. 정규 회차를 킥오프 현지 날짜 이하로 → 400. 대상이 킥오프면 403 (결정 11). 시각을 바꾸며 종료일과 같거나 뒤로 → 400 `MEETING_AFTER_STUDY_END` — 시각이 그대로면 보지 않는다 (결정 15) |
| title | String | N | 50자 이하 → 넘으면 400. null·공백이면 제목을 지운다 |
| presenter1ParticipantId · presenter2ParticipantId | Long | N | **필드가 없으면 그 칸은 그대로**, `null` 이면 비운다. 그 분반 활성 참여자 → 아니면 400. 결과적으로 둘이 같으면 400. 킥오프에 값이 있으면 400 |

### 서버 동작

1. 분반 잠금 → 권한 판정 → 분반 회차 잠금 순서로 읽는다 (위 「잠금」).
2. 끝난 스터디면 409 `STUDY_ENDED` — 발표자 칸을 보내도 명부를 보기 전에 거절한다 (결정 15).
3. 대상이 킥오프 반(`STUDY_GROUP.GROUP_TYPE = KICKOFF`) 소속이면 403 — 킥오프 일시는 스터디 수정 API 로만 고친다 (결정 11). 담당 캡틴도 이 API 로는 못 고친다.
4. 대상 회차가 시작했으면 409.
5. 시각을 바꾸면(초로 잘라 비교) 종료일과 같거나 뒤인지 본다 → 400 `MEETING_AFTER_STUDY_END` (결정 15). 회차를 고치기 전에 본다.
6. 검증 후 `SCHEDULED_AT`·`TITLE`·`PRESENTER1·2_PARTICIPANT_ID` 갱신. `SERIES_ID` 는 건드리지 않는다 — 시각을 옮겨도 같은 묶음이다.

### Response — 204 No Content

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | `scheduledAt` 이 지난 시각 |
| 400 | INVALID_INPUT | `title` 50자 초과 |
| 400 | MEETING_AFTER_STUDY_END | 시각을 종료일과 같거나 뒤로 옮김 |
| 403 | FORBIDDEN | 그 분반 네비게이터도 캡틴도 아님 |
| 403 | FORBIDDEN | 대상이 킥오프 (「킥오프 일정은 캡틴이 백오피스에서 정합니다.」) |
| 404 | NOT_FOUND | 없는 `studyId` · `meetingId` 가 이 스터디 소속이 아님 |
| 409 | MEETING_ALREADY_STARTED | 이미 시작한 회차 |
| 409 | MEETING_DATE_CONFLICT | 다른 회차와 같은 날 |
| 409 | STUDY_ENDED | 끝난 스터디 (결정 15) |

### 프론트엔드 사용처

- core-front 스터디 일정 → 일정 탭 → 표의 칸 · 저장 바 (`ScheduleTab` → `updateStudyMeeting`). 시각을 고치지 않아도 원래 시각을 함께 보낸다. 오류 문구는 위 회차 추가와 같다

---

## 회차 삭제 (일괄)

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/studies/{studyId}/meetings`
- **인증**: 필요 — 그 분반 네비게이터 · 캡틴
- **설명**: 한 분반의 시작 전 정규 회차 하나 이상을 한 번에 지운다. 한 회차만 지울 때도 이 API 다 — 단건 삭제 경로는 없다 (2026-10-24). 반복으로 만든 회차도 고른 회차만 지운다 — 같은 `SERIES_ID` 의 다른 회차는 그대로 둔다. **전부 지우거나 하나도 안 지운다** (결정 13). 지운 회차의 출석·휴가 행도 함께 지운다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

없음

### Request Body

```json
{ "studyGroupId": 7, "meetingIds": [41, 42, 43] }
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| studyGroupId | Long | Y | 분반 ID — 이 스터디의 분반이 아니면 404 |
| meetingIds | Long[] | Y | 1개 이상(`@NotEmpty`) · 100개까지. 같은 ID 가 겹치면 하나로 본다. 모두 **이 분반(`studyGroupId`)** 회차 → 아니면 404 |

### 서버 동작

한 트랜잭션, 회차 수정과 같은 잠금 순서 (위 「잠금」):

1. `studyGroupId` 분반을 잠그지 않고 읽는다 — 없거나 이 스터디 소속이 아니면 404.
2. 분반 잠금 → 권한 판정 → 분반 회차 잠금.
3. 잠근 회차에서 `meetingIds` 의 ID 를 모두 찾는다 — 하나라도 없거나 이 분반 소속이 아니면 404.
4. 잠근 뒤의 시각으로 판정한다. 끝난 스터디면 409 `STUDY_ENDED` — 아직 오지 않은 회차도 지우지 않는다 (결정 15). 킥오프가 섞이면 409 `KICKOFF_NOT_DELETABLE`. 시작한 회차가 섞이면 409 `MEETING_ALREADY_STARTED` — `errorMessage` 에 막힌 회차 번호를 모두 적는다(예: 「3회차, 4회차는 이미 시작해 지울 수 없습니다.」). 어느 쪽이든 **아무것도 지우지 않는다.**
5. 고른 회차의 `STUDY_MEETING` 과 `STUDY_ATTENDANCE` 를 지운다. 출석은 `STUDY_MEETING_ID IN (…)` 한 문장으로.

> 409 를 받으면 화면은 목록을 다시 불러 시작한 줄을 잠그고, `errorMessage` 를 알림으로 보인다. 고른 것 중 지울 수 있는 것만 지우려면 막힌 회차를 빼고 다시 부른다.

### Response — 204 No Content

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | `studyGroupId` 없음 · `meetingIds` 가 비었거나 100개 넘음 |
| 403 | FORBIDDEN | 그 분반 네비게이터도 캡틴도 아님 |
| 404 | NOT_FOUND | 없는 `studyId` · 없는 `studyGroupId` · 고른 회차 중 하나라도 없거나 이 분반 소속이 아님 |
| 409 | KICKOFF_NOT_DELETABLE | 킥오프가 섞임 |
| 409 | MEETING_ALREADY_STARTED | 이미 시작한 회차가 섞임 — 메시지에 회차 번호 |
| 409 | STUDY_ENDED | 끝난 스터디 (결정 15) |

### 프론트엔드 사용처

- 프로토타입: `frontend/apps/playground/src/proto/core/components/ScheduleManager.tsx` `remove` (지금은 브라우저 저장)
- core-front 스터디 일정 → 일정 탭 → 표 아래 「삭제」 — 고른 회차 수와 상관없이 한 번 부른다 (`deleteStudyMeetings`). 409 면 `errorMessage` 를 알림으로 보이고 목록을 다시 받는다

---

## 발표 신청 · 취소

### 기본 정보

- **Method**: PUT (신청) · DELETE (취소)
- **Path**: `/api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me`
- **인증**: 필요 — 그 분반 참여자 (위 「권한 판정」 보기)
- **설명**: 크루가 빈 발표자 칸에 자기를 넣거나, 자기가 들어간 칸에서 빠진다. 선착순이다. 네비게이터·캡틴의 지정은 회차 수정(PUT)으로 한다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |
| meetingId | Long | 회차 ID |
| slot | Int | `1` 또는 `2` — 발표자1 · 발표자2 |

### Request Body

없음

### 서버 동작

1. 분반 잠금 → 내 명부 행 잠금 → 대상 회차 잠금. 같은 칸에 동시에 신청하면 먼저 잠근 쪽이 이긴다. 명부 행이 보는 사람(`VIEWER_STATUSES` — `ACTIVE` · `COMPLETED`)이 아니면 403.
2. 끝난 스터디 → 409 `STUDY_ENDED` (결정 15). 진행 중 명부(`ROSTER_STATUSES`)보다 먼저 봐서 완료한 크루도 409 다. 그다음 진행 중 명부가 아니면 403. 시작한 회차 → 409 `MEETING_ALREADY_STARTED`. 킥오프 → 400.
3. PUT: 그 칸이 비어 있지 않으면 409 `PRESENTER_SLOT_TAKEN`. 같은 회차의 다른 칸에 내가 있으면 409 `PRESENTER_ALREADY_ASSIGNED`. 통과하면 그 칸에 내 명부 행 ID 를 넣는다.
4. DELETE: 그 칸이 내가 아니면 409 `PRESENTER_NOT_ME`. 통과하면 비운다.

### Response — 204 No Content

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | `slot` 이 1·2 가 아님 · 킥오프 |
| 403 | FORBIDDEN | 그 분반 참여자가 아님 (명부에 없는 캡틴 · 참여 중단 포함) |
| 404 | NOT_FOUND | 없는 `studyId` · `meetingId` 가 이 스터디 소속이 아님 |
| 409 | MEETING_ALREADY_STARTED | 이미 시작한 회차 |
| 409 | PRESENTER_SLOT_TAKEN | 신청한 칸이 이미 찼다 — 화면은 목록을 다시 불러 「방금 다른 사람이 신청했습니다」 |
| 409 | PRESENTER_ALREADY_ASSIGNED | 같은 회차 다른 칸에 이미 내가 있다 |
| 409 | PRESENTER_NOT_ME | 취소하려는 칸이 내가 아니다 |
| 409 | STUDY_ENDED | 끝난 스터디 (결정 15). 완료한 크루도 403 이 아니라 이 코드다 — 화면이 「끝난 스터디」 로 알린다 |

### 프론트엔드 사용처

- core-front 스터디 일정 → 일정 탭 → 발표자 칸 「신청」·「취소」 (`ScheduleTab` → `registerPresenter` · `unregisterPresenter`). 요청이 오가는 동안 누른 칩을 잠근다. `STUDY_ENDED` 면 `errorMessage` 를, `PRESENTER_SLOT_TAKEN` 이면 「방금 다른 크루가 N회차 발표자N로 신청했습니다.」, `MEETING_ALREADY_STARTED` 면 「이미 시작한 회차라 바꿀 수 없습니다.」, `PRESENTER_ALREADY_ASSIGNED` 면 `errorMessage` 를, 다른 실패는 신청이면 「신청하지 못했습니다. 다시 시도해 주세요.」, 취소면 「N회차 발표자N 신청을 취소하지 못했습니다. 일정을 다시 불러왔으니 확인해 주세요.」 를 보이고 목록을 다시 받는다

---

## 스터디 규칙 저장

### 기본 정보

- **Method**: PUT
- **Path**: `/api/studies/{studyId}/groups/{groupId}/rules`
- **인증**: 필요 — 그 분반 네비게이터 · 캡틴

### Request Body

```json
{ "rules": "1. 각 주차에 최대 2명이 발표합니다.\n..." }
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| rules | String | N | 500자(코드포인트) 이하 → 넘으면 400. 줄바꿈은 `\n` 으로 맞춰 저장하고, 탭·줄바꿈 밖의 제어문자는 400. null·공백이면 지운다 |

> 규칙·제목은 원문 그대로 저장하고, 화면은 **글자로만** 그린다(HTML·마크다운 해석 금지). 제목은 줄바꿈을 받지 않는다(400).

### Response — 204 No Content

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 400 | INVALID_INPUT | 500자 초과 · `groupId` 가 이 스터디 소속이 아님 |
| 403 | FORBIDDEN | 그 분반 네비게이터도 캡틴도 아님 |
| 404 | NOT_FOUND | 없는 `studyId` · `groupId` |

### 프론트엔드 사용처

- core-front 스터디 일정 → 일정 탭 → 스터디 규칙 카드 (미구현)

---

## 반 회차 목록 (백오피스)

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/studies/{studyId}/groups/{groupId}/meetings`
- **인증**: 필요 (ADMIN — 캡틴)
- **설명**: 백오피스 일정 탭이 고른 반의 회차를 읽는다. 캡틴은 **어느 스터디의 어느 반이든** 본다 — 사이트 목록(`GET /api/studies/{studyId}/meetings`)은 담당 캡틴 · 그 분반 참여자만 봐서 다른 캡틴이 담당인 스터디는 403 이다.

### Response — 200

사이트 「분반 회차 목록」과 **같은 응답 · 같은 계산**이다 (킥오프 `type = KICKOFF` · `number = 0`, 정규 회차 번호, `started`, 제목, 발표자, 발표자 후보, 규칙). 다른 점은 `me` 하나:

| 필드 | 값 |
|------|----|
| me.participantId | 늘 null — 명부와 상관없이 캡틴으로 본다 |
| me.canEdit | 늘 true |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 403 | FORBIDDEN | 캡틴(ADMIN)이 아님 |
| 404 | NOT_FOUND | 없는 스터디 · 없는 반 · 다른 스터디의 반 |

### 프론트엔드 사용처

- back-office-front 일정 탭 — 반을 고르면 이걸로 표를 그린다 (`features/schedule/api.ts` 의 `useGroupMeetings` · `toMeetings`). 반 ID 는 참여 명단 `groups[]` 에서 받는다. 출석 탭도 같은 응답으로 출석부 열을 그린다. 킥오프 일시는 스터디 등록·수정으로 정하므로 일정 탭에 별도 CTA 가 없다. 회차 추가 · 수정 · 삭제 · 규칙은 아래 「백오피스 회차 쓰기 · 규칙」을 부른다
- back-office-front 신청자 탭 「반 편성안 만들기」(`features/participants/GroupSuggestDialog.tsx`) — 기본반에 시각이 없으면 기본반 회차 수만 센다. 적용해도 그 회차를 옮기지 않으므로 적용 확인에 「이미 있는 회차 N개는 옮기지 않습니다」를 보인다 ([분반 스펙 프론트엔드 사용처](../study-group/spec.md#프론트엔드-사용처))

---

## 킥오프 정하기 (백오피스)

> **2026-12-07 변경 — 전용 엔드포인트 `PUT .../kickoff` 삭제.** 킥오프는 별도 반(`STUDY_GROUP.GROUP_TYPE = KICKOFF`)이 되었으며, 일시는 스터디 등록·수정 API 의 `kickoffAt` 으로 정한다. 아래는 현재 동작 기준이다.

킥오프 일시는 스터디 수정 API 로 정한다:

- **Method**: PATCH
- **Path**: `/api/admin/studies/{studyId}`
- **인증**: 필요 (ADMIN — 캡틴)
- **Request Body**: `{ "kickoffAt": "2026-10-08T11:00:00Z" }` — 스터디 수정 필드 중 하나. 나머지 필드를 함께 보내거나 `kickoffAt` 만 보낼 수 있다

스터디 등록(`POST /api/admin/studies`) 시 `kickoffAt` 을 함께 보내면 등록과 동시에 킥오프 반·회차가 만들어진다.

### `kickoffAt` 처리

| 상태 | 동작 |
|------|------|
| 킥오프 반·회차가 없는 스터디에 `kickoffAt` 보냄 | 킥오프 반(`GROUP_TYPE = KICKOFF`)과 회차를 함께 INSERT |
| 이미 킥오프 회차가 있는 스터디에 `kickoffAt` 보냄 | 기존 회차의 `SCHEDULED_AT` 만 UPDATE. 회차 ID 가 그대로라 찍은 출석이 따라온다 |
| `kickoffAt` 생략 | 킥오프에 아무 변화 없음 |

**지난 시각도 받는다** — 운영 중인 스터디의 킥오프를 소급해 적는다. 종료일과 같거나 뒤면 400 `MEETING_AFTER_STUDY_END`. 다른 회차와 같은 날이면 409 `MEETING_DATE_CONFLICT`.

**출석 행은 만들지 않는다.** 킥오프는 기록이 없으면 출석부에서 빈 칸이다. 디스코드 출석·출석부 저장이 행을 만든다(upsert).

스터디 수정 API 의 전체 필드·오류·잠금은 [study 스펙](../study/spec.md#스터디-수정-백오피스)을 따른다.

### 프론트엔드 사용처

- back-office-front 일정 탭에 별도 CTA 없음 — 킥오프 일시는 스터디 정보 탭(등록·수정)에서 정한다 (`features/schedule/api.ts` `useSetKickoff` → `repository.ts` `setKickoff` → `PATCH /api/admin/studies/{studyId}` `{ kickoffAt }`)

---

## 백오피스 회차 쓰기 · 규칙

### 기본 정보

| Method | Path | 같은 기능 (사이트) |
|--------|------|------|
| POST | `/api/admin/studies/{studyId}/groups/{groupId}/meetings` | [회차 추가](#회차-추가) |
| PUT | `/api/admin/studies/{studyId}/groups/{groupId}/meetings/{meetingId}` | [회차 수정](#회차-수정) |
| DELETE | `/api/admin/studies/{studyId}/groups/{groupId}/meetings` | [회차 삭제 (일괄)](#회차-삭제-일괄) |
| PUT | `/api/admin/studies/{studyId}/groups/{groupId}/rules` | [스터디 규칙 저장](#스터디-규칙-저장) |

- **인증**: 필요 (ADMIN — 캡틴). **어느 스터디의 어느 반이든** 고친다 — 사이트 API 는 그 스터디의 담당 캡틴 · 그 반 네비게이터만 통과해, 다른 캡틴은 백오피스에서 회차를 고칠 수 없었다 (2026-10-24).
- **설명**: 백오피스 일정 탭이 부른다. 동작 · 검증 · 잠금 · 출석 행(추가 시 ABSENT 생성, 삭제 시 출석 · 휴가 삭제)은 사이트 API 와 **같은 서비스 코드**다. 다른 것은 권한과, 반을 경로로 받는다는 것뿐이다.

### Path Parameters

| 파라미터 | 타입 | 필수 | 설명 |
|----------|------|------|------|
| studyId | Long | Y | 스터디 ID |
| groupId | Long | Y | 반 ID. 이 스터디 소속이어야 한다 |
| meetingId | Long | Y (수정) | 회차 ID. 이 반의 회차여야 한다 |

### Request Body

반 ID 는 경로에 있어 본문에 `studyGroupId` 를 받지 않는다. 나머지 필드는 사이트와 같다.

| API | 본문 |
|-----|------|
| 추가 | `{ "scheduledAts": ["2026-10-08T11:00:00Z"], "title": "1장" }` — 사이트 회차 추가에서 `studyGroupId` 를 뺀 것 |
| 수정 | 사이트 회차 수정과 같다 — `scheduledAt` · `title` · `presenter1ParticipantId` · `presenter2ParticipantId` (발표자는 키가 없으면 그대로, `null` 이면 비운다) |
| 삭제 | `{ "meetingIds": [41, 42] }` — 사이트 일괄 삭제에서 `studyGroupId` 를 뺀 것 |
| 규칙 | `{ "rules": "..." }` — 사이트와 같다 |

백오피스 표 「저장」은 일자 · 시각을 안 고친 줄에 **받은 `scheduledAt` 을 그대로** 싣는다 (2026-11-18, bug-53). 반 시간대 벽시계에서 다시 계산하면 서머타임이 끝나는 날 두 번 오는 시각(밴쿠버 11/1 01:30)이 첫 번째 순간으로 바뀌어, 제목만 고쳐도 1시간 당겨졌다. 서버 계약은 그대로다.

### Response — 204 No Content

### Error Responses

사이트 API 의 오류에서 「네비게이터도 캡틴도 아님 → 403」 대신 아래 권한 줄이 들어간다. 날짜 · 시작 · 킥오프 · 길이 · 종료 오류(400 · 409 `MEETING_DATE_CONFLICT` · 409 `MEETING_ALREADY_STARTED` · 킥오프 수정 403 · 400 `MEETING_AFTER_STUDY_END` · 409 `STUDY_ENDED`)는 사이트와 같다.

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 403 | FORBIDDEN | 캡틴(ADMIN)이 아님 |
| 404 | NOT_FOUND | 없는 반 · 다른 스터디의 반 · (수정 · 삭제) 이 반의 회차가 아님 |

### 프론트엔드 사용처

- back-office-front 일정 탭 — 「회차 추가」 · 표 「저장」 · 「삭제」 · 정보 카드 규칙 저장 (`features/schedule/repository.ts`)

---

## 구현 메모

- 마이그레이션은 `V23__add_study_meeting_title.sql` — beta(V22) 다음 번호로 먼저 머지한다 (2026-10-02). #174 처럼 V23 이후를 쓰던 열린 PR 은 번호를 하나씩 민다.
- `ErrorCode` 에 `MEETING_ALREADY_STARTED(409)` · `MEETING_DATE_CONFLICT(409)` 를 더한다. 화면은 이 코드로 어느 칸 아래 이유를 적을지 가른다 — 디스코드 조기 시작이나 다른 사람의 추가는 화면 사전 검증으로 알 수 없다.
- 결정 9~12 의 컬럼(`PRESENTER1_PARTICIPANT_ID` · `PRESENTER2_PARTICIPANT_ID`, `STUDY_GROUP.RULES`)은 한 마이그레이션 `V31__study_schedule_board.sql` 로 더한다. `STUDY_MEETING.MEETING_TYPE` 은 같은 마이그레이션에서 추가됐으나 V78 (`V78__study_group_type.sql`) 에서 삭제됐다 — 킥오프 여부는 `STUDY_GROUP.GROUP_TYPE = KICKOFF` 로 판정한다. `STUDY_GROUP.GROUP_TYPE` 컬럼은 V78 에서 추가됐고 기존 반은 모두 `REGULAR` 로 뒤채웠다. **기존 킥오프 이관** — V78 은 컬럼을 지우기 전에 킥오프 회차가 있는 스터디마다 킥오프 반을 만들고, 그 스터디의 킥오프 회차를 모두 그 반으로 옮긴다. 회차 · 출석 · 회고는 하나도 지우지 않는다. 반마다 킥오프가 있던 스터디는 킥오프 반에 회차가 여럿 남고, 화면 · API 는 `SCHEDULED_AT` 순 첫 회차를 킥오프로 쓴다(나머지는 화면에 보이지 않지만 기록은 남는다). 번호를 V77 이 아닌 V78 로 둔 것은 develop 의 `V77__create_calendar_connection.sql` 과 겹치지 않게 하려는 것이다.
- 킥오프는 스터디 등록(`POST /api/admin/studies`)의 `kickoffAt` 또는 스터디 수정(`PATCH /api/admin/studies/{studyId}`)의 `kickoffAt` 으로 정한다 (결정 11, 2026-10-22, 2026-12-07 수정 — `PUT .../kickoff` 엔드포인트 제거). 회차 추가는 킥오프를 만들지 않는다.
- 참여자가 분반을 떠나면(하차·탈퇴) 그가 맡은 **예정** 회차의 발표자 칸을 비운다. 지난 회차는 기록이라 둔다.
- 캡틴 판정을 `SYSTEM_ROLE = ADMIN` 에서 「그 스터디를 만든 캡틴(`STUDY.CREATED_BY`, V29)」으로 좁힌다 (2026-11-16 부터 `STUDY.OWNER_CAPTAIN_ID`) — 회차 API 와 출석 API(GET·POST) 모두. 다른 ADMIN 의 운영은 백오피스 API 로.
- 출석부 GET(`/api/studies/{studyId}/attendances`)도 위 「권한 판정」 보기를 따른다 — 크루는 내 분반 전원의 출석(휴가 표시 포함)을 본다. 같은 스터디의 다른 반도 보기만 한다 (2026-11-29, 전에는 403). 다른 스터디 명부만 있으면 403.
- 출석률 계산에서 킥오프를 뺀다 — [명부·출석 스펙](../attendance/spec.md) 「출석률 산식」 의 `countable_meetings` 에 킥오프 반(`GROUP_TYPE = KICKOFF`) 소속 회차를 제외하는 조건을 넣는다.
- `ErrorCode` 에 `KICKOFF_NOT_DELETABLE(409)` · `PRESENTER_SLOT_TAKEN(409)` · `PRESENTER_ALREADY_ASSIGNED(409)` · `PRESENTER_NOT_ME(409)` 를 더한다.
- `ErrorCode` 에 `MEETING_AFTER_STUDY_END(400)` 를 더한다 — 회차 목록 응답에 종료일이 없어 화면이 미리 막지 못하고, 이 코드를 보고 `errorMessage` 를 그대로 보인다. 끝난 스터디는 명부와 같은 `STUDY_ENDED(409)` 를 쓴다 (결정 15).
- `SERIES_ID` 컬럼은 새 마이그레이션 `V{n}__add_study_meeting_series_id.sql` 로 더한다. `n` 은 머지 시점 beta 최신 번호의 다음이다 — 열린 PR 여럿이 V26 을 쓰고 있어 번호를 미리 박지 않는다. 기존 행은 null 로 둔다 — 이미 만든 반복 회차는 묶을 근거가 없다. 응답에는 아직 내보내지 않는다(쓰는 화면이 없다).
- #174 가 `Study` 에서 `slug`·`capacity`·`isHidden`·`studyDeliveryFormat` 을 지우고 `phase()`·`recruitStatus()` 에 `recruitmentCapacity` 인자를 더한다. 구현 전에 머지 여부를 확인하고 rebase 한 뒤 테스트 픽스처를 맞춘다.

## 퍼널·계측

- 단계: 재방문 (활성화 뒤 참여)
- 이벤트 (front): 발표 신청·취소 성공에 `Study Presenter Registered` · `Study Presenter Unregistered` (`study_id`, `meeting_id`, `slot`). 회차 만들기·고치기·지우기(캡틴)에는 이벤트가 없다
- 기대: 신청한 크루가 스터디룸에서 스스로 하는 행동을 보는 첫 신호. A/B 없음

## 범위 밖

- 회차 변경 알림 (결정 4)
- 묶음(`SERIES_ID`) 단위 삭제·수정 · 목록의 반복 표시 (결정 2 — 묶음 ID 는 저장해 둔다). 고른 회차 일괄 삭제는 결정 13
- 출석부 편집 — [명부·출석](../attendance/spec.md)
- 회차 취소 표현(`CANCELED_AT`) — 지금은 삭제만 있다

## 미확정

- ~~백오피스 회차 추가 · 수정 · 삭제 — `/api/admin/...` 쓰기 API 를 만들지~~ → 만든다. 캡틴이면 어느 반이든 (2026-10-24, 위 「백오피스 회차 쓰기 · 규칙」)

- ~~이미 운영 중인 분반에 킥오프 회차를 소급해 만들지~~ → 캡틴이 백오피스에서 지난 날로도 정한다 (2026-10-22)
- ~~끝난 스터디의 일정 표를 화면이 미리 잠글지~~ → 잠근다. 목록 응답에 판정을 더하지 않고 스터디 상세의 `phase = CLOSED`(같은 `Study.isEnded`)를 쓴다. `me.canEdit` 은 출석 · 공지 때문에 그대로 둔다 (2026-12-17, 결정 15)
- [NEEDS CLARIFICATION] 한 사람이 맡을 수 있는 발표 수에 상한을 둘지 — 지금은 두지 않는다.
- [NEEDS CLARIFICATION] 발표자1이 빠진 날 발표자2가 대신한 것을 따로 기록할지 — 지금은 일정의 발표자를 고쳐서 남긴다.

# 참여 상태 쉬는 중(PAUSED) 제거 (ZAPP #200)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-participant 「남은 쉬는 중 행」](../../specs/study-participant/spec.md#남은-쉬는-중-행--v76) · [study-notice](../../specs/study-notice/spec.md) · 정책 [POL-0010](../../01-planning/_registry/policies/POL-0010-study-notice.md). 스테이지의 테스트 계정만 쓴다. 담당 캡틴 계정 하나와, 같은 반의 네비게이터 · 크루 계정 하나씩으로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 참여 중(`ACTIVE`)인 네비게이터 · 크루가 있는 진행 중인 테스트 스터디 하나. 스테이지는 Flyway 를 끄고 있어 `V76` 이 돌지 않는다. 배포 전에 `SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STATUS = 'PAUSED'` 가 0 인지 본다(2026-12-06 에는 0). 0 이 아니면 `V76` 의 두 UPDATE 를 DB 권한자가 먼저 돌린다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| PR-NOTICE-01 | 네비게이터로 사용자 사이트 › 내 스터디룸 › 그 스터디 › 공지 탭을 연다 | 받는 사람 칸에 상태 거르기(전체 · 참여 중 · 쉬는 중)가 없다. 「N명 모두 선택」 체크박스 하나와 후보 목록이 보이고, 후보 전원이 처음부터 골라져 있다. 오른쪽 위 「N명 선택」 이 후보 수와 같다 |
| PR-NOTICE-02 | 후보 한 명의 체크를 푼다 | 「N명 모두 선택」 이 반쯤 찬 모양이 되고, 「N명 선택」 이 하나 준다 |
| PR-NOTICE-03 | PR-NOTICE-02 에 이어 제목 · 본문을 쓰고 「N명 모두 선택」 을 두 번 누른다 | 처음에는 전원이 골라지고 「공지 보내기」 를 누를 수 있다. 두 번째에는 전원이 풀리며 「공지 보내기」 가 잠긴다 |
| PR-NOTICE-04 | 후보 목록의 칩을 본다 | 「쉬는 중」 칩이 없다. 네비게이터 칩과 「디스코드 미연동」 칩은 그대로 보인다 |
| PR-NOTICE-05 | 크루 한 명만 골라 메일로 공지를 보낸다 | 접수 토스트가 뜨고, 보낸 공지 기록에 받은 사람 1명으로 남는다 |
| PR-BO-01 | 캡틴으로 백오피스 › 스터디 › 신청자 탭을 연다 | 네비게이터 · 크루가 보이고 인원 수에 들며, 두 사람의 반 · 역할을 바꿀 수 있다(참여 중인 행만 고칠 수 있다) |
| PR-API-01 | 네비게이터로 `GET /api/studies/{studyId}/groups/{groupId}/notices/compose` | 200. `recipients[].participantStatus` 가 모두 `ACTIVE` |

로컬 회귀 테스트: `backend/api/src/test/java/com/studyclub/api/notice/StudyNoticeIntegrationTest`, `backend/api/src/test/java/com/studyclub/api/participant/PausedParticipantMigrationIntegrationTest` (빈 MySQL 을 `MIGRATION_TEST_DB_URL` 로 줄 때만, DB 이름은 `_migration_test` 로 끝나야 한다), `backend/domain/src/test/java/com/studyclub/domain/participant/StudyParticipantTest`, core-front `src/features/study-notices/model.test.ts` · `src/features/study-notices/components/NoticeComposer.test.tsx`.

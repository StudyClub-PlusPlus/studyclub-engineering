# 캡틴은 지난 기수를 끝까지 마친 참여자를 다음 기수로 이어 받을 수 있다.

story_id: ST-045 · 상태: **ST-021 에 합침** (2026-11-29)

「구글 시트만 대체해도 좋다」 결정으로 이어서 참여를 따로 된 화면 · 월말 처리 · 클럽 멤버 모델로 만들지 않는다.
다음 달 기수를 만드는 창의 **「이어서 참여」 목록**이 이 일을 한다 — 이번 기수에서 참여 중인 멤버 전원이 넘어가고, 뺄 사람은 출석 탭에서 참여 중단한다.

- 화면 · 규칙: [ST-021 다음 달 기수 만들기](../captain-reregister-cohort/PRD.md) · [POL-0012 「다음 달 기수」](../../_registry/policies/POL-0012-club-cohort.md)
- API: [`POST /api/admin/studies/{studyId}/next-cohort`](../../../specs/club-cohort/spec.md) — 이번 기수 `ACTIVE` 참여자 전원

package com.studyclub.api.retro;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class MeetingRetroResponses {

    private MeetingRetroResponses() {}

    /**
     * GET /api/me/studies/{studyId}/meetings/{meetingId}/retros
     *
     * <p>{@code liked}: retroId → { 섹션명: 눌렀는지 }. 한 섹션이라도 누른 회고만 항목이 있다. 아무것도 안 눌렀으면 {@code {}}.
     */
    public record ViewerContext(
            Long participantId, Long retroId, Map<Long, Map<String, Boolean>> liked) {}

    /**
     * GET /api/studies/{studyId}/meetings/{meetingId}/retros
     *
     * <p>회고는 익명이다 — 회고 항목에 작성자를 싣지 않는다. 내 회고는 뷰어 컨텍스트의 {@code retroId} 로 안다.
     *
     * <p>{@code targets} · {@code written} · {@code missing}: 작성 현황. 네비게이터·캡틴에게만 채운다 — 크루에게는 {@code
     * null} · {@code []} · {@code []}. 누가 썼는지만 알리고 어느 회고를 썼는지는 잇지 않는다.
     */
    public record RetroList(
            Long meetingId,
            Instant deadline,
            boolean open,
            Integer targets,
            List<RetroItem> retros,
            List<RosterMember> written,
            List<RosterMember> missing) {}

    /** 익명 회고 — 작성자 · 작성 시각을 싣지 않는다(작성 현황과 맞춰 보면 누가 썼는지 드러난다). */
    public record RetroItem(
            Long retroId,
            String good,
            String improve,
            String feeling,
            Map<String, Integer> likes) {}

    /** 작성 현황의 한 사람 — 명부 순서로 내려준다(쓴 순서가 아니다). */
    public record RosterMember(Long participantId, String displayName) {}

    /** PUT/DELETE .../likes/{section} */
    public record LikeResult(int count, boolean liked) {}

    /** GET /api/me/studies/{studyId}/retros/status */
    public record RetroStatus(List<MeetingRetroStatus> meetings) {}

    /** {@code meetingEndAt}: 미팅 종료 — 실제 종료 시각, 없으면 예정 시각 + 기본 진행 시간. 킥오프는 null. */
    public record MeetingRetroStatus(
            Long meetingId,
            Instant meetingEndAt,
            Instant retroDeadline,
            Boolean retroOpen,
            Boolean retroMine) {}
}

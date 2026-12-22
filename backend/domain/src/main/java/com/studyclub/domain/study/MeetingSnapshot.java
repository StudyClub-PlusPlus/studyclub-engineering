package com.studyclub.domain.study;

import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * 회차 이벤트에 싣는 회차 한 건. {@code number} 는 이벤트를 낸 순간의 표시 번호(킥오프 0, 정규 1..n)다 — 앞 회차가 지워져 번호가 바뀌어도 과거
 * 이벤트는 그대로. 제목·일시는 싣지 않는다.
 */
public record MeetingSnapshot(Long meetingId, GroupType kind, int number) {

    public static MeetingSnapshot kickoff(Long meetingId) {
        return new MeetingSnapshot(meetingId, GroupType.KICKOFF, 0);
    }

    /**
     * @param ordered 일반 분반의 모든 회차, 예정 시각 오름차순(번호를 매기는 기준)
     * @param ids 담을 회차
     */
    public static List<MeetingSnapshot> of(List<StudyMeeting> ordered, Collection<Long> ids) {
        Map<Long, Integer> numbers = MeetingSchedule.numbersOf(ordered);
        return ordered.stream()
                .filter(m -> ids.contains(m.getId()))
                .map(m -> new MeetingSnapshot(m.getId(), GroupType.REGULAR, numbers.get(m.getId())))
                .toList();
    }
}

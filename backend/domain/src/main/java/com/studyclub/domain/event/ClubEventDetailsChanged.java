package com.studyclub.domain.event;

import com.studyclub.common.event.DomainEvent;
import com.studyclub.common.event.EventMeta;
import java.util.List;

/**
 * 공개 중이고 아직 끝나지 않은 행사의 정보(일시 · 장소 · 온라인 링크)가 실제로 바뀌었다 — 수정 저장 1건마다 하나. 전후 값은 싣지 않는다. 같은 저장에서 확정 방식
 * 전환으로 이번에 확정된 신청은 확정 알림만 받도록 {@code newlyConfirmedRegistrationIds} 를 함께 싣는다
 * (specs/web-notification N20).
 *
 * @param changedFields {@code TIME} · {@code VENUE} · {@code ONLINE_URL}
 */
public record ClubEventDetailsChanged(
        EventMeta meta,
        Long clubEventId,
        List<Field> changedFields,
        List<Long> newlyConfirmedRegistrationIds)
        implements DomainEvent {

    public static final String NAME = "club_event.details_changed";

    public enum Field {
        TIME,
        VENUE,
        ONLINE_URL
    }

    public ClubEventDetailsChanged {
        changedFields = List.copyOf(changedFields);
        newlyConfirmedRegistrationIds = List.copyOf(newlyConfirmedRegistrationIds);
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public String aggregateType() {
        return "club_event";
    }

    @Override
    public String aggregateId() {
        return String.valueOf(clubEventId);
    }
}

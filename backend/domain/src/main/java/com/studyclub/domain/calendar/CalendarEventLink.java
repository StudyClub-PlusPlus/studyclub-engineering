package com.studyclub.domain.calendar;

import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(
        name = "CALENDAR_EVENT_LINK",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_calendar_event_link_connection_meeting",
                        columnNames = {"CALENDAR_CONNECTION_ID", "STUDY_MEETING_ID"}),
        indexes = {
            @Index(name = "idx_calendar_event_link_meeting", columnList = "STUDY_MEETING_ID")
        })
@Getter
@Builder
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor(access = AccessLevel.PRIVATE)
public class CalendarEventLink extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "CALENDAR_CONNECTION_ID", nullable = false)
    private CalendarConnection calendarConnection;

    @Column(name = "STUDY_MEETING_ID", nullable = false)
    private Long studyMeetingId;

    @Column(name = "GOOGLE_EVENT_ID", nullable = false, length = 64)
    private String googleEventId;

    @Column(name = "SYNC_HASH", nullable = false, length = 64)
    private String syncHash;

    @Column(name = "STARTS_AT", nullable = false)
    private Instant startsAt;

    public void refreshSync(String syncHash, Instant startsAt) {
        this.syncHash = syncHash;
        this.startsAt = startsAt;
    }
}

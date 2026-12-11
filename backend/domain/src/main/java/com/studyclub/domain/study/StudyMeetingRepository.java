package com.studyclub.domain.study;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyMeetingRepository extends JpaRepository<StudyMeeting, Long> {

    List<StudyMeeting> findByStudyGroupIdOrderByScheduledAt(Long studyGroupId);

    /**
     * 위와 같지만 행을 잠근다. 디스코드 출석 체크는 "회차를 고르고 없으면 시작시킨 뒤 출석을 쓴다" 가 한 덩어리라, 같은 커맨드가 겹쳐 들어오면 두 요청이 같은 회차를
     * 동시에 시작시키거나 같은 (회차, 계정) 행을 동시에 INSERT 한다 (specs/discord-attendance/spec.md). 반 단위로 직렬화해서 막는다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT m FROM StudyMeeting m WHERE m.studyGroupId = :studyGroupId ORDER BY m.scheduledAt")
    List<StudyMeeting> findByStudyGroupIdForUpdate(@Param("studyGroupId") Long studyGroupId);

    boolean existsByStudyGroupIdAndMeetingType(Long studyGroupId, MeetingType meetingType);

    List<StudyMeeting> findByStudyGroupIdInOrderByScheduledAt(Collection<Long> studyGroupIds);

    @Query(
            "SELECT m FROM StudyMeeting m JOIN StudyGroup g ON m.studyGroupId = g.id WHERE m.id IN :ids AND g.studyId = :studyId")
    List<StudyMeeting> findByIdInAndStudyId(
            @Param("ids") Collection<Long> ids, @Param("studyId") Long studyId);

    /** 회차를 엔티티로 올리지 않고 분반만 본다 — 잠그기 전에 엔티티를 읽어 두면 잠근 뒤에도 그 낡은 값이 영속성 컨텍스트에 남는다. */
    @Query("SELECT m.studyGroupId FROM StudyMeeting m WHERE m.id = :id")
    Optional<Long> findStudyGroupIdById(@Param("id") Long id);

    void deleteByStudyGroupIdIn(Collection<Long> studyGroupIds);

    /**
     * 웹 알림 N14 누락 예약 탐지용 — 정규 회차이고 클럽이 아닌 스터디의 회차를 {@code (SCHEDULED_AT, ID)} 키셋으로 읽는다. 프로그램이 없는
     * 스터디는 스터디로 본다.
     */
    @Query(
            """
            SELECT m FROM StudyMeeting m
            JOIN StudyGroup g ON m.studyGroupId = g.id
            JOIN Study s ON g.studyId = s.id
            LEFT JOIN StudyProgram p ON s.programId = p.id
            WHERE m.meetingType = com.studyclub.domain.study.MeetingType.REGULAR
              AND m.scheduledAt >= :from
              AND (m.scheduledAt > :afterAt OR (m.scheduledAt = :afterAt AND m.id > :afterId))
              AND (p.id IS NULL OR p.studyKind <> com.studyclub.domain.study.StudyKind.CLUB)
            ORDER BY m.scheduledAt, m.id
            """)
    List<StudyMeeting> findRetroReservationCandidates(
            @Param("from") java.time.Instant from,
            @Param("afterAt") java.time.Instant afterAt,
            @Param("afterId") long afterId,
            org.springframework.data.domain.Pageable pageable);
}

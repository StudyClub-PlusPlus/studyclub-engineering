package com.studyclub.domain.attendance;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyAttendanceRepository extends JpaRepository<StudyAttendance, Long> {

    boolean existsByStudyMeetingId(Long studyMeetingId);

    /** 미팅 목록에 속하는 모든 출석 레코드. uk_study_attendance_meeting_account 인덱스 활용. */
    List<StudyAttendance> findByStudyMeetingIdIn(Collection<Long> studyMeetingIds);

    Optional<StudyAttendance> findByStudyMeetingIdAndAccountId(Long studyMeetingId, Long accountId);

    /**
     * 출석을 한 문장으로 찍는다 — 없으면 PRESENT 로 만들고, 있으면 ABSENT 일 때만 PRESENT 로 올린다.
     *
     * <p>조회 후 저장으로 나누면 두 곳이 깨진다. (1) MySQL REPEATABLE READ 에서 비잠금 조회는 트랜잭션 최초 스냅샷을 재사용하므로, 겹쳐 들어온
     * 요청이 서로의 INSERT 를 못 보고 {@code uk_study_attendance_meeting_account} 위반으로 500 이 된다. (2) 읽은 뒤
     * 화면에서 EXCUSED 로 고치면 그 값을 덮어쓴다. 판정을 DB 한 문장 안에 두면 둘 다 사라진다.
     *
     * <p>{@code UPDATED_AT} 을 먼저 쓰는 건 일부러다 — MySQL 은 ON DUPLICATE KEY UPDATE 의 대입을 왼쪽부터 평가하므로,
     * STATUS 를 먼저 바꾸면 뒤따르는 조건이 이미 바뀐 값을 본다.
     *
     * @return 실제로 INSERT 나 UPDATE 가 일어났으면 1 이상
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            value =
                    """
                    INSERT INTO STUDY_ATTENDANCE
                        (ACCOUNT_ID, STUDY_ID, STUDY_GROUP_ID, STUDY_MEETING_ID, STATUS, CREATED_AT, UPDATED_AT)
                    VALUES (:accountId, :studyId, :studyGroupId, :studyMeetingId, 'PRESENT', :now, :now)
                    ON DUPLICATE KEY UPDATE
                        UPDATED_AT = CASE WHEN STATUS = 'ABSENT' THEN :now ELSE UPDATED_AT END,
                        STATUS = CASE WHEN STATUS = 'ABSENT' THEN 'PRESENT' ELSE STATUS END
                    """,
            nativeQuery = true)
    int markPresent(
            @Param("accountId") Long accountId,
            @Param("studyId") Long studyId,
            @Param("studyGroupId") Long studyGroupId,
            @Param("studyMeetingId") Long studyMeetingId,
            @Param("now") Instant now);

    /**
     * 화면의 출석 수정을 한 문장으로 쓴다 — 없으면 만들고, 있으면 STATUS 만 바꾼다. {@link #markPresent} 와 같은 이유로 조회 후 저장으로 나누지
     * 않는다: 비잠금 조회는 트랜잭션 스냅샷을 읽어 그 사이 다른 요청이 만든 행을 못 보고, 다시 INSERT 하다 unique 위반으로 500 이 된다
     * (specs/attendance/spec.md).
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            value =
                    """
                    INSERT INTO STUDY_ATTENDANCE
                        (ACCOUNT_ID, STUDY_ID, STUDY_GROUP_ID, STUDY_MEETING_ID, STATUS, CREATED_AT, UPDATED_AT)
                    VALUES (:accountId, :studyId, :studyGroupId, :studyMeetingId, :status, :now, :now)
                    ON DUPLICATE KEY UPDATE UPDATED_AT = :now, STATUS = :status
                    """,
            nativeQuery = true)
    int upsertStatus(
            @Param("accountId") Long accountId,
            @Param("studyId") Long studyId,
            @Param("studyGroupId") Long studyGroupId,
            @Param("studyMeetingId") Long studyMeetingId,
            @Param("status") String status,
            @Param("now") Instant now);

    /** 스터디 내 특정 계정들의 전체 출석 이력. idx_study_attendance_study_account 인덱스 활용. */
    List<StudyAttendance> findByStudyIdAndAccountIdIn(Long studyId, Collection<Long> accountIds);

    /** 한 계정의 여러 스터디 출석. idx_study_attendance_account_study 인덱스 활용. */
    List<StudyAttendance> findByAccountIdAndStudyIdIn(Long accountId, Collection<Long> studyIds);

    void deleteByStudyId(Long studyId);

    /**
     * 반을 지워도 되는지 — 그 반에 탈퇴 회원 밖의 출석 행이 남았는지 본다. 다른 반으로 옮긴 크루의 지난 출석은 옛 반에 남으므로 명부가 비어도 true 일 수 있다
     * (specs/study-group/spec.md 「반 삭제」).
     */
    @Query(
            """
            SELECT CASE WHEN COUNT(a) > 0 THEN true ELSE false END FROM StudyAttendance a
            WHERE a.studyGroupId = :studyGroupId
              AND NOT EXISTS (
                  SELECT p.id FROM StudyParticipant p
                  WHERE p.studyId = a.studyId AND p.accountId = a.accountId
                    AND p.status = com.studyclub.domain.participant.ParticipantStatus.DELETED)
            """)
    boolean existsKeptByStudyGroupId(@Param("studyGroupId") Long studyGroupId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudyAttendance a WHERE a.studyGroupId = :studyGroupId")
    void deleteByStudyGroupId(@Param("studyGroupId") Long studyGroupId);

    /**
     * 회차의 출석을 한 문장으로 지운다. 파생 deleteBy 는 SELECT 뒤 한 건씩 지우는데, 그 SELECT 는 트랜잭션 스냅샷을 읽어 잠금 대기 중에 다른 요청이
     * 넣은 출석을 빠뜨린다. DELETE 문은 커밋된 최신 행을 본다.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudyAttendance a WHERE a.studyMeetingId = :studyMeetingId")
    int deleteByStudyMeetingId(@Param("studyMeetingId") Long studyMeetingId);

    /** 반 이동 — 새 반 예정 회차에 이미 출석 행이 있는 (회차, 계정) 을 한 번에 찾는다. */
    List<StudyAttendance> findByStudyMeetingIdInAndAccountIdIn(
            Collection<Long> studyMeetingIds, Collection<Long> accountIds);

    /**
     * 저장 직전 서버 값을 쓰기 잠금으로 읽는다 (N13). 잠금 읽기는 트랜잭션 스냅샷이 아니라 커밋된 최신 값을 본다 — 앞선 저장이 있으면 그 결과를 이전 값으로
     * 본다. 요청한 (회차, 계정) 보다 넓게 읽지만 같은 반 회차는 이미 잠겨 있어 더 기다리지 않는다.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT a FROM StudyAttendance a"
                    + " WHERE a.studyMeetingId IN :studyMeetingIds AND a.accountId IN :accountIds")
    List<StudyAttendance> findForUpdateByMeetingsAndAccounts(
            @Param("studyMeetingIds") Collection<Long> studyMeetingIds,
            @Param("accountIds") Collection<Long> accountIds);

    /** 출석 한 행을 지운다 — 미체크로 되돌리기. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(
            "DELETE FROM StudyAttendance a"
                    + " WHERE a.studyMeetingId = :studyMeetingId AND a.accountId = :accountId")
    int deleteByStudyMeetingIdAndAccountId(
            @Param("studyMeetingId") Long studyMeetingId, @Param("accountId") Long accountId);

    /**
     * 반 이동 — 옛 반 예정 회차에서 떠나는 사람들의 출석 행을 상태와 상관없이 한 문장으로 지운다 (specs/study-group/spec.md 「반 · 역할 한 번에
     * 바꾸기」 5.2). 영속성 컨텍스트는 비우지 않는다 — 호출자가 잠가 둔 명부 · 회차를 이어서 고친다.
     */
    @Modifying(flushAutomatically = true)
    @Query(
            "DELETE FROM StudyAttendance a"
                    + " WHERE a.studyMeetingId IN :studyMeetingIds AND a.accountId IN :accountIds")
    int deleteByStudyMeetingIdInAndAccountIdIn(
            @Param("studyMeetingIds") Collection<Long> studyMeetingIds,
            @Param("accountIds") Collection<Long> accountIds);

    /** 여러 회차의 출석을 한 문장으로 지운다 — 회차 일괄 삭제용. 위와 같은 이유로 DELETE 문이다. */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("DELETE FROM StudyAttendance a WHERE a.studyMeetingId IN :studyMeetingIds")
    int deleteByStudyMeetingIdIn(@Param("studyMeetingIds") Collection<Long> studyMeetingIds);

    /**
     * 여러 회차의 출석을 한 문장으로 지우되 영속성 컨텍스트는 비우지 않는다 — 호출자가 이어서 스터디 엔티티를 고친다(클럽 기수 시작일 수정의 회차 다시 만들기). 비우면
     * 그 뒤에 바꾼 디스코드 · 자료실 링크 · 썸네일이 detached 엔티티에 들어가 저장되지 않는다.
     */
    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM StudyAttendance a WHERE a.studyMeetingId IN :studyMeetingIds")
    int deleteByStudyMeetingIdInKeepingContext(
            @Param("studyMeetingIds") Collection<Long> studyMeetingIds);
}

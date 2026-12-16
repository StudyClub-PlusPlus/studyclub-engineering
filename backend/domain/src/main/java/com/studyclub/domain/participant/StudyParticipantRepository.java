package com.studyclub.domain.participant;

import com.studyclub.domain.study.StudyLifecycleQuery;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyParticipantRepository extends JpaRepository<StudyParticipant, Long> {

    List<StudyParticipant> findByStudyId(Long studyId);

    /** 백오피스 참여 명단 — 고른 상태의 행만 (specs/study-group/spec.md 「참여 명단」). */
    List<StudyParticipant> findByStudyIdAndStatusIn(
            Long studyId, Collection<ParticipantStatus> statuses);

    /**
     * 진행 중 기수({@code Study#isOngoing} — START_AT 경과 · END_AT 전)의 ACTIVE 참여 명부. 대시보드 활성 크루·1인당
     * 참여·시간대 분포용 (specs/dashboard/spec.md 2-1).
     */
    @Query(
            "SELECT p FROM StudyParticipant p, Study s"
                    + " WHERE p.studyId = s.id"
                    + " AND "
                    + StudyLifecycleQuery.ONGOING_JPQL
                    + " AND p.status = com.studyclub.domain.participant.ParticipantStatus.ACTIVE")
    List<StudyParticipant> findActiveInOngoingStudies(@Param("asOf") Instant asOf);

    /**
     * 완료 전환 후보, ID 오름차순 — 종료일이 지났는데 아직 종료(ENDED)로 저장되지 않은 공개 스터디({@code Study#endIfDue})와, 이미 ENDED
     * 인데 완료로 넘어갈 행이 남은 스터디. 운영 종료(CLOSED) · 작성 중(DRAFT)은 들지 않는다.
     */
    @Query(
            "SELECT s.id FROM Study s"
                    + " WHERE (s.status IN (com.studyclub.domain.study.StudyStatus.OPEN,"
                    + " com.studyclub.domain.study.StudyStatus.ONGOING)"
                    + " AND s.endAt IS NOT NULL AND s.endAt <= :asOf)"
                    + " OR (s.status = com.studyclub.domain.study.StudyStatus.ENDED"
                    + " AND EXISTS (SELECT p.id FROM StudyParticipant p"
                    + " WHERE p.studyId = s.id AND p.status IN :statuses))"
                    + " ORDER BY s.id")
    List<Long> findStudyIdsToComplete(
            @Param("asOf") Instant asOf, @Param("statuses") Collection<ParticipantStatus> statuses);

    /** 완료 전환 — 스터디 행을 잠근 뒤 바꿀 행을 잠그고 최신 값으로 읽는다. 같은 때 커밋된 참여 중단 · 회원 탈퇴를 덮어쓰지 않는다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT p FROM StudyParticipant p"
                    + " WHERE p.studyId = :studyId AND p.status IN :statuses ORDER BY p.id")
    List<StudyParticipant> findByStudyIdAndStatusInForUpdate(
            @Param("studyId") Long studyId,
            @Param("statuses") Collection<ParticipantStatus> statuses);

    void deleteByStudyId(Long studyId);

    /** 내 스터디 목록(MyStudyQueryService)과 회원 탈퇴 익명화(AccountDeletionService) 공용 조회. */
    List<StudyParticipant> findByAccountId(Long accountId);

    /** 회원 탈퇴가 잠글 분반 — 이 계정의 명부 행이 있는 분반. 잠금 순서를 맞추려고 ID 오름차순. */
    @Query(
            "SELECT DISTINCT p.studyGroupId FROM StudyParticipant p"
                    + " WHERE p.accountId = :accountId AND p.studyGroupId IS NOT NULL"
                    + " ORDER BY p.studyGroupId")
    List<Long> findStudyGroupIdsByAccountId(@Param("accountId") Long accountId);

    /** 회원 탈퇴 — 분반 잠금 뒤 명부 행을 잠그고 최신 값으로 읽는다. 동시에 커밋된 참여 중단을 덮어쓰지 않는다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM StudyParticipant p WHERE p.accountId = :accountId ORDER BY p.id")
    List<StudyParticipant> findByAccountIdForUpdate(@Param("accountId") Long accountId);

    List<StudyParticipant> findByStudyGroupId(Long studyGroupId);

    List<StudyParticipant> findByStudyGroupIdAndStatusIn(
            Long studyGroupId, Collection<ParticipantStatus> statuses);

    boolean existsByStudyGroupIdAndStatusIn(
            Long studyGroupId, Collection<ParticipantStatus> statuses);

    /**
     * 한 기수 안 여러 반 동시 소속은 금지라 많아야 하나다. 회차 관리 화면이 분반을 지정하지 않았을 때 쓴다.
     *
     * <p>⚠️ 상태 필터 없음 — WITHDRAWN·COMPLETED 행도 반환한다. 반 이동 후 구 행을 무시해야 하면 {@link
     * #findFirstByStudyIdAndAccountIdAndStatusIn} 을 쓸 것.
     */
    Optional<StudyParticipant> findFirstByStudyIdAndAccountId(Long studyId, Long accountId);

    /**
     * 활성 명부 행의 분반 — WITHDRAWN·COMPLETED 를 건너뛴다. 재합류(다른 반) 시 구 행을 무시하기 위해 status 필터를 적용한다. 한 기수 안 활성
     * 소속은 하나이므로 findFirst 가 고유하다.
     */
    Optional<StudyParticipant> findFirstByStudyIdAndAccountIdAndStatusIn(
            Long studyId, Long accountId, Collection<ParticipantStatus> statuses);

    /** 분반 안 내 명부 행 — (ACCOUNT_ID, STUDY_GROUP_ID) 가 유일하다. 회차 보기·발표 신청 판정에 쓴다. */
    Optional<StudyParticipant> findByStudyGroupIdAndAccountId(Long studyGroupId, Long accountId);

    /**
     * 발표 신청 — 분반 잠금 뒤 내 명부 행을 잠그고 읽는다. 일반 조회는 잠금 전에 잡힌 스냅샷을 봐서, 잠금을 기다리는 동안 커밋된 참여 중단을 놓친다 (share
     * 10-18 D7).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT p FROM StudyParticipant p"
                    + " WHERE p.studyGroupId = :studyGroupId AND p.accountId = :accountId")
    Optional<StudyParticipant> findByStudyGroupIdAndAccountIdForUpdate(
            @Param("studyGroupId") Long studyGroupId, @Param("accountId") Long accountId);

    /** 살아 있는 네비게이터인지 — 권한 판정용. 중단된 LEADER 행은 권한이 없다 (StudyCaptainGuard). */
    boolean existsByStudyIdAndAccountIdAndParticipantRoleInAndStatusIn(
            Long studyId,
            Long accountId,
            Collection<ParticipantRole> participantRoles,
            Collection<ParticipantStatus> statuses);

    boolean existsByStudyGroupIdAndAccountIdAndParticipantRoleInAndStatusIn(
            Long studyGroupId,
            Long accountId,
            Collection<ParticipantRole> participantRoles,
            Collection<ParticipantStatus> statuses);

    List<StudyParticipant> findByIdInAndStudyId(Collection<Long> ids, Long studyId);

    /** 참여 중단 대상 · 발표자 후보를 잠그고 최신 값으로 읽는다 — 회원 탈퇴 · 발표 신청과 같은 행을 두고 직렬화한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT p FROM StudyParticipant p WHERE p.id IN :ids AND p.studyId = :studyId ORDER BY p.id")
    List<StudyParticipant> findByIdInAndStudyIdForUpdate(
            @Param("ids") Collection<Long> ids, @Param("studyId") Long studyId);

    /** 회차 수정의 발표자 후보 — 고른 행만 잠그고 최신 상태로 읽는다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT p FROM StudyParticipant p"
                    + " WHERE p.id IN :ids AND p.studyGroupId = :studyGroupId ORDER BY p.id")
    List<StudyParticipant> findByIdInAndStudyGroupIdForUpdate(
            @Param("ids") Collection<Long> ids, @Param("studyGroupId") Long studyGroupId);

    boolean existsByAccountIdAndStudyIdAndParticipantRoleIn(
            Long accountId, Long studyId, Collection<ParticipantRole> roles);

    /**
     * 기수별 정원을 차지하는 인원 — 명부 ACTIVE 중 정원 역할 (POL-0004). 신청 검사 {@link
     * #countByStudyIdAndStatusAndParticipantRoleIn} 와 같은 기준을 목록에서 한 번에 센다.
     */
    @Query(
            "SELECT participant.studyId, COUNT(participant) FROM StudyParticipant participant "
                    + "WHERE participant.studyId IN :studyIds "
                    + "AND participant.status = com.studyclub.domain.participant.ParticipantStatus.ACTIVE "
                    + "AND participant.participantRole IN :roles "
                    + "GROUP BY participant.studyId")
    List<Object[]> countCapacityHoldersByStudyIds(
            @Param("studyIds") Collection<Long> studyIds,
            @Param("roles") Collection<ParticipantRole> roles);

    /**
     * 목록에 보이는 인원 — 정원 역할 중 참여 중(ACTIVE)과 완료(COMPLETED). 끝난 스터디의 크루는 완료로 넘어가므로 ACTIVE 만 세면 0명이 된다.
     * 모집 판정에는 쓰지 않는다 — 정원은 {@link #countCapacityHoldersByStudyIds} (결정 D4-A).
     */
    @Query(
            "SELECT participant.studyId, COUNT(participant) FROM StudyParticipant participant "
                    + "WHERE participant.studyId IN :studyIds "
                    + "AND participant.status IN ("
                    + "com.studyclub.domain.participant.ParticipantStatus.ACTIVE, "
                    + "com.studyclub.domain.participant.ParticipantStatus.COMPLETED) "
                    + "AND participant.participantRole IN :roles "
                    + "GROUP BY participant.studyId")
    List<Object[]> countCrewByStudyIds(
            @Param("studyIds") Collection<Long> studyIds,
            @Param("roles") Collection<ParticipantRole> roles);

    /**
     * 웹 기준 navigator 의 디스코드 ID — 안 끝난 스터디(OPEN · ONGOING 이고 END_AT 전) 어디서든 명부가 LEADER · ACTIVE 이고
     * 디스코드를 연동한 계정. navigator role 은 길드에 하나라 「다른 진행 중 스터디에서 활성 LEADER 면 떼지 않는다」(DSC-08)와 같은 식이다
     * (specs/discord-role-sync/spec.md).
     */
    @Query(
            "SELECT DISTINCT a.discordId FROM StudyParticipant p, Study s, Account a"
                    + " WHERE p.studyId = s.id AND p.accountId = a.id"
                    + " AND p.participantRole = com.studyclub.domain.participant.ParticipantRole.LEADER"
                    + " AND p.status = com.studyclub.domain.participant.ParticipantStatus.ACTIVE"
                    + " AND s.status IN (com.studyclub.domain.study.StudyStatus.OPEN,"
                    + " com.studyclub.domain.study.StudyStatus.ONGOING)"
                    + " AND NOT "
                    + StudyLifecycleQuery.ENDED_JPQL
                    + " AND a.discordId IS NOT NULL AND a.discordId <> ''")
    List<String> findNavigatorDiscordIds(@Param("asOf") Instant asOf);

    /**
     * 이 계정이 안 끝난 스터디(OPEN · ONGOING 이고 END_AT 전) 어디서든 LEADER · ACTIVE 인지 — navigator role 보유 판정용.
     * navigator role 은 길드에 하나라, 스터디 하나에서 LEADER 가 아니어도 다른 진행 중 스터디에서 LEADER 면 role 을 유지한다 (DSC-08 ·
     * DSC-09, specs/discord-study-link/spec.md).
     */
    @Query(
            "SELECT CASE WHEN COUNT(p) > 0 THEN true ELSE false END"
                    + " FROM StudyParticipant p, Study s"
                    + " WHERE p.studyId = s.id AND p.accountId = :accountId"
                    + " AND p.participantRole = com.studyclub.domain.participant.ParticipantRole.LEADER"
                    + " AND p.status = com.studyclub.domain.participant.ParticipantStatus.ACTIVE"
                    + " AND s.status IN (com.studyclub.domain.study.StudyStatus.OPEN,"
                    + " com.studyclub.domain.study.StudyStatus.ONGOING)"
                    + " AND NOT "
                    + StudyLifecycleQuery.ENDED_JPQL)
    boolean existsActiveNavigatorInAnyActiveStudy(
            @Param("accountId") Long accountId, @Param("asOf") Instant asOf);

    /** 디스코드 연결 해제 차단 — 어느 스터디든 참여 중인 행이 있는가 (AccountDiscordLinkService). */
    boolean existsByAccountIdAndStatusIn(Long accountId, Collection<ParticipantStatus> statuses);

    /**
     * 늦은 연결 role 동기화 — 프로그램의 모든 기수에서 이 상태인 계정. 풀 엔티티 대신 accountId 만 뽑는다 (StudyDiscordLinkService).
     */
    @Query(
            "SELECT DISTINCT p.accountId FROM StudyParticipant p, Study s"
                    + " WHERE p.studyId = s.id AND s.programId = :programId AND p.status IN :statuses")
    List<Long> findAccountIdsByProgramIdAndStatusIn(
            @Param("programId") Long programId,
            @Param("statuses") Collection<ParticipantStatus> statuses);

    boolean existsByStudyIdAndAccountIdAndStatusIn(
            Long studyId, Long accountId, Collection<ParticipantStatus> statuses);

    /** 프로그램의 어느 기수에든 이 상태인 명부 행이 있는가 — 디스코드 role 은 프로그램 단위라 기수 하나에서 빠져도 다른 기수에 남아 있으면 둔다. */
    @Query(
            "SELECT CASE WHEN COUNT(p) > 0 THEN true ELSE false END"
                    + " FROM StudyParticipant p, Study s"
                    + " WHERE p.studyId = s.id AND s.programId = :programId"
                    + " AND p.accountId = :accountId AND p.status IN :statuses")
    boolean existsByProgramIdAndAccountIdAndStatusIn(
            @Param("programId") Long programId,
            @Param("accountId") Long accountId,
            @Param("statuses") Collection<ParticipantStatus> statuses);

    long countByStudyIdAndStatusAndParticipantRoleIn(
            Long studyId, ParticipantStatus status, Collection<ParticipantRole> roles);

    /** 스터디별 스터디장(LEADER) 목록. 분반이 여럿이면 복수 반환될 수 있으며, 호출부에서 첫 번째를 사용한다. 백오피스 목록 조회 전용. */
    @Query(
            "SELECT p FROM StudyParticipant p"
                    + " WHERE p.studyId IN :studyIds"
                    + " AND p.participantRole = com.studyclub.domain.participant.ParticipantRole.LEADER")
    List<StudyParticipant> findLeadersByStudyIdIn(@Param("studyIds") Collection<Long> studyIds);

    @Query(
            "SELECT new com.studyclub.domain.participant.StudyParticipantHistory("
                    + "participant.accountId, COUNT(participant), "
                    + "SUM(CASE WHEN participant.status = "
                    + "com.studyclub.domain.participant.ParticipantStatus.COMPLETED "
                    + "THEN 1 ELSE 0 END)) "
                    + "FROM StudyParticipant participant "
                    + "WHERE participant.accountId IN :accountIds "
                    + "AND participant.studyId <> :currentStudyId "
                    + "AND participant.status IN ("
                    + "com.studyclub.domain.participant.ParticipantStatus.COMPLETED, "
                    + "com.studyclub.domain.participant.ParticipantStatus.WITHDRAWN) "
                    + "GROUP BY participant.accountId")
    List<StudyParticipantHistory> findHistoriesByAccountIds(
            @Param("accountIds") Collection<Long> accountIds,
            @Param("currentStudyId") Long currentStudyId);
}

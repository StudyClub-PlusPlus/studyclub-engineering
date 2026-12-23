package com.studyclub.domain.view;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyViewRepository extends JpaRepository<StudyView, Long> {

    /** 본 사람 수 — 남은 기록의 사람 수와 지운 기록의 사람 수를 더한다. */
    default long countViewers(Long studyId) {
        return countRecordedViewers(studyId) + countArchivedViewers(studyId);
    }

    @Query("SELECT COUNT(DISTINCT v.viewerKey) FROM StudyView v WHERE v.studyId = :studyId")
    long countRecordedViewers(@Param("studyId") Long studyId);

    @Query(
            "SELECT COALESCE(SUM(a.viewerCount), 0) FROM StudyViewArchive a"
                    + " WHERE a.studyId = :studyId")
    long countArchivedViewers(@Param("studyId") Long studyId);

    @Query("SELECT DISTINCT v.studyId FROM StudyView v WHERE v.viewDate < :cutoff")
    List<Long> findStudyIdsViewedBefore(@Param("cutoff") LocalDate cutoff);

    /** {@code cutoff} 이전 기록을 지우면 기록이 하나도 남지 않는 사람 수. */
    @Query(
            "SELECT COUNT(DISTINCT v.viewerKey) FROM StudyView v"
                    + " WHERE v.studyId = :studyId AND v.viewDate < :cutoff"
                    + " AND v.viewerKey NOT IN (SELECT r.viewerKey FROM StudyView r"
                    + " WHERE r.studyId = :studyId AND r.viewDate >= :cutoff)")
    long countViewersGoneBefore(@Param("studyId") Long studyId, @Param("cutoff") LocalDate cutoff);

    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM StudyView v WHERE v.studyId = :studyId AND v.viewDate < :cutoff")
    int deleteViewedBefore(@Param("studyId") Long studyId, @Param("cutoff") LocalDate cutoff);

    Optional<StudyView> findFirstByStudyIdAndAccountId(Long studyId, Long accountId);

    Optional<StudyView> findFirstByStudyIdAndVisitorIdOrderByIdDesc(Long studyId, String visitorId);

    Optional<StudyView> findFirstByStudyIdAndVisitorIdAndAccountIdIsNull(
            Long studyId, String visitorId);

    boolean existsByStudyIdAndViewerKeyAndViewDate(
            Long studyId, String viewerKey, LocalDate viewDate);

    boolean existsByStudyIdAndVisitorIdAndViewDate(
            Long studyId, String visitorId, LocalDate viewDate);

    /** 로그인 전에 남긴 같은 브라우저의 기록을 그 회원의 것으로 합친다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            "UPDATE StudyView v SET v.accountId = :accountId, v.viewerKey = :viewerKey"
                    + " WHERE v.studyId = :studyId AND v.visitorId = :visitorId"
                    + " AND v.accountId IS NULL")
    void claim(
            @Param("studyId") Long studyId,
            @Param("visitorId") String visitorId,
            @Param("accountId") Long accountId,
            @Param("viewerKey") String viewerKey);

    /** 탈퇴 — 회원 ID 만 지운다. 본 사람 수는 그대로다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE StudyView v SET v.accountId = null WHERE v.accountId = :accountId")
    void anonymize(@Param("accountId") Long accountId);

    @Modifying
    @Query("DELETE FROM StudyView v WHERE v.studyId = :studyId")
    void deleteByStudyId(@Param("studyId") Long studyId);
}

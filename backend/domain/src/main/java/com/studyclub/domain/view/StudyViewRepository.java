package com.studyclub.domain.view;

import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyViewRepository extends JpaRepository<StudyView, Long> {

    @Query("SELECT COUNT(DISTINCT v.viewerKey) FROM StudyView v WHERE v.studyId = :studyId")
    long countViewers(@Param("studyId") Long studyId);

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

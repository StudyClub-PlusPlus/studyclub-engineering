package com.studyclub.domain.application;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyApplicationRepository extends JpaRepository<StudyApplication, Long> {

    @Query(
            "SELECT new com.studyclub.domain.application.StudyApplicationCaptain(a.id, s.id, captain.id) "
                    + "FROM StudyApplication a "
                    + "JOIN StudyRecruitment r ON r.id = a.recruitmentId "
                    + "JOIN Study s ON s.id = r.studyId "
                    + "LEFT JOIN Account captain ON captain.id = s.ownerCaptainId "
                    + "AND captain.systemRole = com.studyclub.domain.account.SystemRole.ADMIN "
                    + "WHERE a.id IN :ids")
    List<StudyApplicationCaptain> findCaptainsByIdIn(@Param("ids") Collection<Long> ids);

    @Query(
            "SELECT COUNT(application) > 0 FROM StudyApplication application "
                    + "JOIN StudyRecruitment recruitment ON recruitment.id = application.recruitmentId "
                    + "WHERE recruitment.studyId = :studyId AND application.accountId = :accountId")
    boolean existsByStudyIdAndAccountId(
            @Param("studyId") Long studyId, @Param("accountId") Long accountId);

    /**
     * LEFT JOIN — 신청서는 신청자가 탈퇴해도 보존된다(specs/user-leave/spec.md). INNER JOIN 이면 탈퇴한 신청자의 행이 결과에서 통째로
     * 사라지므로, 계정이 없으면 {@code nickname}·{@code email}·{@code timeZone} 이 null 로 오고 호출자가 "탈퇴한 회원"으로
     * 표시한다.
     */
    @Query(
            "SELECT new com.studyclub.domain.application.StudyApplicationWithAccount("
                    + "application.id, application.recruitmentId, application.accountId, "
                    + "account.nickname, account.email, account.timeZone, application.formAnswer, "
                    + "application.questionsSnapshot, application.createdAt) "
                    + "FROM StudyApplication application "
                    + "LEFT JOIN Account account ON account.id = application.accountId "
                    + "WHERE application.recruitmentId = :recruitmentId "
                    + "ORDER BY application.id ASC")
    List<StudyApplicationWithAccount> findAllWithAccountByRecruitmentId(
            @Param("recruitmentId") Long recruitmentId);

    @Query(
            "SELECT application FROM StudyApplication application "
                    + "JOIN StudyRecruitment recruitment ON recruitment.id = application.recruitmentId "
                    + "WHERE recruitment.studyId = :studyId AND application.accountId = :accountId "
                    + "ORDER BY application.id DESC")
    List<StudyApplication> findByStudyIdAndAccountIdOrderByIdDesc(
            @Param("studyId") Long studyId, @Param("accountId") Long accountId);

    /** 참여 명단의 참여 가능 요일 — 한 계정이 여러 모집 회차에 냈으면 ID 가 큰(나중) 행이 앞에 온다. */
    @Query(
            "SELECT application FROM StudyApplication application "
                    + "JOIN StudyRecruitment recruitment ON recruitment.id = application.recruitmentId "
                    + "WHERE recruitment.studyId = :studyId AND application.accountId IN :accountIds "
                    + "ORDER BY application.id DESC")
    List<StudyApplication> findByStudyIdAndAccountIdInOrderByIdDesc(
            @Param("studyId") Long studyId, @Param("accountIds") Collection<Long> accountIds);

    @Query(
            "SELECT application FROM StudyApplication application "
                    + "JOIN StudyRecruitment recruitment ON recruitment.id = application.recruitmentId "
                    + "WHERE recruitment.studyId = :studyId AND application.questionsSnapshot IS NULL")
    List<StudyApplication> findWithoutQuestionsSnapshotByStudyId(@Param("studyId") Long studyId);

    @Query(
            "SELECT application.recruitmentId, COUNT(application) "
                    + "FROM StudyApplication application "
                    + "WHERE application.recruitmentId IN :recruitmentIds "
                    + "GROUP BY application.recruitmentId")
    List<Object[]> countByRecruitmentIdIn(@Param("recruitmentIds") Collection<Long> recruitmentIds);

    void deleteByRecruitmentIdIn(Collection<Long> recruitmentIds);

    Optional<StudyApplication> findByRecruitmentIdAndAccountId(Long recruitmentId, Long accountId);

    /** 회원 탈퇴 — FORM_ANSWER.discordNickname 비식별화 대상 조회 (specs/user-leave/spec.md). */
    List<StudyApplication> findByAccountId(Long accountId);
}

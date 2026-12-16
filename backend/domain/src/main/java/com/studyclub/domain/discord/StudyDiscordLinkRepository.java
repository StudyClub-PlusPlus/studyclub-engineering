package com.studyclub.domain.discord;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyDiscordLinkRepository extends JpaRepository<StudyDiscordLink, Long> {

    Optional<StudyDiscordLink> findByDiscordStudyId(String discordStudyId);

    Optional<StudyDiscordLink> findByProgramId(Long programId);

    boolean existsByProgramId(Long programId);

    void deleteByProgramId(Long programId);

    /** 이 기수가 쓰는 연결 — 기수가 속한 프로그램의 연결이다. 기수가 없으면 비어 있다. */
    @Query(
            "SELECT l FROM StudyDiscordLink l, Study s"
                    + " WHERE s.id = :studyId AND l.programId = s.programId")
    Optional<StudyDiscordLink> findForStudy(@Param("studyId") Long studyId);

    /** 이 기수가 속한 프로그램이 디스코드에 연결됐는가. */
    @Query(
            "SELECT COUNT(l) > 0 FROM StudyDiscordLink l, Study s"
                    + " WHERE s.id = :studyId AND l.programId = s.programId")
    boolean existsForStudy(@Param("studyId") Long studyId);
}

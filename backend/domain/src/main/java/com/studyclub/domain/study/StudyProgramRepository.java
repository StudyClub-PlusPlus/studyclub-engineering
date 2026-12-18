package com.studyclub.domain.study;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface StudyProgramRepository extends JpaRepository<StudyProgram, Long> {
    List<StudyProgram> findAllByIdIn(Collection<Long> ids);

    /** 등록 모달의 「기존 클럽의 새 기수」 드롭다운 — 종류로 거른 프로그램을 제목 순으로. */
    List<StudyProgram> findAllByStudyKindOrderByTitleAsc(StudyKind studyKind);

    /** 디스코드 연결 저장을 프로그램 단위로 줄 세운다 — 같은 클럽의 두 기수에서 동시에 연결해도 하나만 남는다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from StudyProgram p where p.id = :id")
    Optional<StudyProgram> findByIdForUpdate(@Param("id") Long id);
}

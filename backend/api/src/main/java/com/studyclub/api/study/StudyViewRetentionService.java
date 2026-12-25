package com.studyclub.api.study;

import com.studyclub.api.cleanup.CleanupResult;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.view.StudyViewArchive;
import com.studyclub.domain.view.StudyViewArchiveRepository;
import com.studyclub.domain.view.StudyViewRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** 열람 기록은 14개월 보관한다 (specs/data-retention/spec.md). 지워도 본 사람 수는 줄지 않는다. */
@Slf4j
@Service
@RequiredArgsConstructor
public class StudyViewRetentionService {

    private static final int RETENTION_MONTHS = 14;

    private final StudyRepository studyRepository;
    private final StudyViewRepository studyViewRepository;
    private final StudyViewArchiveRepository archiveRepository;
    private final TransactionTemplate transaction;

    public CleanupResult cleanUp(Instant now) {
        LocalDate cutoff = LocalDate.ofInstant(now, ZoneOffset.UTC).minusMonths(RETENTION_MONTHS);
        int deleted = 0;
        int failed = 0;
        for (Long studyId : studyViewRepository.findStudyIdsViewedBefore(cutoff)) {
            try {
                deleted += transaction.execute(status -> purge(studyId, cutoff));
            } catch (RuntimeException e) {
                failed++;
                log.warn("열람 기록 정리 실패 studyId={}", studyId, e);
            }
        }
        return CleanupResult.completed(deleted, failed);
    }

    private int purge(Long studyId, LocalDate cutoff) {
        // 여러 서버가 함께 돌아도 사람 수를 두 번 더하지 않게 스터디 행을 먼저 잠근다
        studyRepository.findByIdForUpdate(studyId);
        long gone = studyViewRepository.countViewersGoneBefore(studyId, cutoff);
        if (gone > 0) {
            StudyViewArchive archive =
                    archiveRepository
                            .findById(studyId)
                            .orElseGet(() -> new StudyViewArchive(studyId));
            archive.add(gone);
            archiveRepository.save(archive);
        }
        return studyViewRepository.deleteViewedBefore(studyId, cutoff);
    }
}

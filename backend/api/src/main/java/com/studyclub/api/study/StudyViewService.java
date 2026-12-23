package com.studyclub.api.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import com.studyclub.domain.view.StudyView;
import com.studyclub.domain.view.StudyViewRepository;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class StudyViewService {

    private final StudyRepository studyRepository;
    private final StudyViewRepository studyViewRepository;
    private final AccountRepository accountRepository;

    /**
     * 공개 스터디 공고를 본 것을 남긴다. 같은 사람은 UTC 하루 한 번이고 캡틴은 남기지 않는다.
     *
     * @param accountId 비로그인이면 {@code null}
     * @return 지금까지 본 사람 수
     */
    @Transactional
    public long record(Long studyId, Long accountId, UUID visitor) {
        studyRepository
                .findById(studyId)
                .filter(study -> study.getStatus() != StudyStatus.DRAFT)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        if (isCaptain(accountId)) {
            return count(studyId);
        }
        String visitorId = visitor.toString();
        String viewerKey =
                accountId == null
                        ? studyViewRepository
                                .findFirstByStudyIdAndVisitorIdOrderByIdDesc(studyId, visitorId)
                                .map(StudyView::getViewerKey)
                                .orElse(visitorId)
                        : memberKey(studyId, accountId, visitorId);
        if (accountId != null) {
            studyViewRepository.claim(studyId, visitorId, accountId, viewerKey);
        }
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (!studyViewRepository.existsByStudyIdAndViewerKeyAndViewDate(studyId, viewerKey, today)
                && !studyViewRepository.existsByStudyIdAndVisitorIdAndViewDate(
                        studyId, visitorId, today)) {
            studyViewRepository.save(
                    new StudyView(studyId, visitorId, viewerKey, accountId, today));
        }
        return count(studyId);
    }

    @Transactional(readOnly = true)
    public long count(Long studyId) {
        return studyViewRepository.countViewers(studyId);
    }

    private boolean isCaptain(Long accountId) {
        return accountId != null
                && accountRepository
                        .findById(accountId)
                        .map(a -> a.getSystemRole() == SystemRole.ADMIN)
                        .orElse(false);
    }

    // 이 회원의 기존 값 → 같은 브라우저의 로그인 전 값 → 이 브라우저 ID. 브라우저를 다른 회원이 이미 썼으면 새 값이다
    private String memberKey(Long studyId, Long accountId, String visitorId) {
        return studyViewRepository
                .findFirstByStudyIdAndAccountId(studyId, accountId)
                .or(
                        () ->
                                studyViewRepository
                                        .findFirstByStudyIdAndVisitorIdAndAccountIdIsNull(
                                                studyId, visitorId))
                .map(StudyView::getViewerKey)
                .orElseGet(
                        () ->
                                studyViewRepository
                                                .findFirstByStudyIdAndVisitorIdOrderByIdDesc(
                                                        studyId, visitorId)
                                                .isPresent()
                                        ? UUID.randomUUID().toString()
                                        : visitorId);
    }
}

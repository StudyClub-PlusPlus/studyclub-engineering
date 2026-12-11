package com.studyclub.api.participant;

import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantCompleted;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 종료일이 지난 스터디를 종료(ENDED)로 저장하고, 같은 트랜잭션에서 명부를 완료로 바꾼다 (specs/study-participant/spec.md 「완료」). 후보는
 * 잠금 없이 고르고, 스터디마다 스터디 행을 잠근 뒤 다시 판정한다 — 고른 뒤 운영자가 종료일을 늦췄을 수 있다. 서버가 여러 대여도 스터디 행 잠금이 줄을 세우고, 늦은
 * 쪽은 바꿀 행이 없어 이벤트를 다시 내지 않는다. 운영 종료(CLOSED)는 완료와 관계없어 건드리지 않는다.
 *
 * <p>벌크 UPDATE 를 쓰지 않는다 — 행마다 {@link StudyParticipant#complete()} 를 거쳐야 완료 이벤트가 바뀐 행마다 하나씩 난다.
 */
@Service
public class StudyParticipantCompletionService {

    private final StudyRepository studyRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final ApplicationEventPublisher eventPublisher;

    public StudyParticipantCompletionService(
            StudyRepository studyRepository,
            StudyParticipantRepository studyParticipantRepository,
            ApplicationEventPublisher eventPublisher) {
        this.studyRepository = studyRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.eventPublisher = eventPublisher;
    }

    /** 종료일이 지나 ENDED 로 저장할 스터디와 ENDED 인데 완료로 넘어갈 행이 남은 스터디 ID, 오름차순. */
    @Transactional(readOnly = true)
    public List<Long> findCandidates(Instant now) {
        return studyParticipantRepository.findStudyIdsToComplete(
                now, StudyParticipant.COMPLETABLE_STATUSES);
    }

    /**
     * 스터디 하나를 종료로 저장하고 명부를 완료 처리한다. 부른 쪽의 트랜잭션에 합류한다 — 같은 트랜잭션에서 스터디 행을 잠그거나 바꾼 뒤 불러도 그 변경을 보고, 같은
     * 행을 다시 기다리지 않는다. 스케줄러는 트랜잭션 없이 부르므로 스터디마다 따로 커밋되고, 실패하면 그 스터디만 롤백된다(ENDED 저장도 함께).
     *
     * @return 완료로 바꾼 행 수. 스터디가 없거나 종료(ENDED)가 아니면(종료일 전 · 운영 종료 · 작성 중) 0
     */
    @Transactional
    public int complete(Long studyId, Instant now) {
        Study study = studyRepository.findByIdForUpdate(studyId).orElse(null);
        if (study == null) {
            return 0;
        }
        study.endIfDue(now);
        if (study.getStatus() != StudyStatus.ENDED) {
            return 0;
        }
        int completed = 0;
        for (StudyParticipant participant :
                studyParticipantRepository.findByStudyIdAndStatusInForUpdate(
                        studyId, StudyParticipant.COMPLETABLE_STATUSES)) {
            if (participant.complete()) {
                eventPublisher.publishEvent(StudyParticipantCompleted.of(participant));
                completed++;
            }
        }
        return completed;
    }
}

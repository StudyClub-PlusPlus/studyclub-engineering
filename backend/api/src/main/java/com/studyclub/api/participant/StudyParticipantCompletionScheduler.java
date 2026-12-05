package com.studyclub.api.participant;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 1분마다 종료일이 지난 스터디를 종료(ENDED)로 저장하고 명부를 완료로 바꾼다 ({@link StudyParticipantCompletionService}). 클럽 기수는
 * {@code END_AT}(다음 달 1일 0시)이 지나면 1분 안에 넘어간다.
 *
 * <p>스케줄링을 켜는 다른 설정은 각자 끌 수 있어 여기서도 켠다. 테스트는 {@code study.participant-completion.enabled=false} 로
 * 끄고 서비스를 직접 부른다.
 */
@Component
@EnableScheduling
@ConditionalOnProperty(value = "study.participant-completion.enabled", matchIfMissing = true)
public class StudyParticipantCompletionScheduler {

    private static final Logger log =
            LoggerFactory.getLogger(StudyParticipantCompletionScheduler.class);

    private final StudyParticipantCompletionService completionService;

    public StudyParticipantCompletionScheduler(
            StudyParticipantCompletionService completionService) {
        this.completionService = completionService;
    }

    @Scheduled(fixedDelayString = "${study.participant-completion.fixed-delay-ms:60000}")
    public void run() {
        Instant now = Instant.now();
        for (Long studyId : completionService.findCandidates(now)) {
            try {
                completionService.complete(studyId, now);
            } catch (RuntimeException e) {
                log.error("완료 전환 실패 studyId={}", studyId, e);
            }
        }
    }
}

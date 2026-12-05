package com.studyclub.api.participant;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantCompleted;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

/** 완료 전환 (specs/study-participant/spec.md 「완료」). 스케줄러는 테스트 설정에서 꺼져 있어 서비스를 직접 부른다. */
@SpringBootTest
@RecordApplicationEvents
class StudyParticipantCompletionIntegrationTest {

    private static final long ACCOUNT_BASE = 19300L;

    @Autowired StudyParticipantCompletionService completionService;
    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyParticipantRepository studyParticipantRepo;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationEvents events;

    private final List<Long> studyIds = new ArrayList<>();
    private Long programId;
    private Instant now;
    private long nextAccountId;

    @BeforeEach
    void setUp() {
        now = Instant.now();
        nextAccountId = ACCOUNT_BASE;
        programId =
                studyProgramRepo
                        .save(
                                StudyProgram.builder()
                                        .title("완료 테스트 프로그램")
                                        .studyKind(StudyKind.STUDY)
                                        .build())
                        .getId();
    }

    @AfterEach
    void cleanUp() {
        for (Long studyId : studyIds) {
            jdbcTemplate.update("DELETE FROM STUDY_PARTICIPANT WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY_GROUP WHERE STUDY_ID = ?", studyId);
            jdbcTemplate.update("DELETE FROM STUDY WHERE ID = ?", studyId);
        }
        studyIds.clear();
        jdbcTemplate.update("DELETE FROM STUDY_PROGRAM WHERE ID = ?", programId);
    }

    @Test
    @DisplayName(
            "종료일이 지난 스터디를 ENDED 로 저장하고 ACTIVE · PAUSED 만 COMPLETED · 행마다 이벤트 1건(행위자 없음),"
                    + " 나머지 상태는 그대로이고 이벤트 0건")
    void endsStudyAndCompletesActiveAndPausedRows() {
        Study study = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.DAYS));
        StudyGroup group = saveGroup(study);
        StudyParticipant leader =
                saveParticipant(group, ParticipantRole.LEADER, ParticipantStatus.ACTIVE);
        StudyParticipant crew =
                saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);
        StudyParticipant paused =
                saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.PAUSED);
        StudyParticipant withdrawn =
                saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.WITHDRAWN);
        StudyParticipant deleted =
                saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.DELETED);
        StudyParticipant completed =
                saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.COMPLETED);

        assertThat(completionService.findCandidates(now)).contains(study.getId());
        assertThat(completionService.complete(study.getId(), now)).isEqualTo(3);
        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.ENDED);

        for (StudyParticipant p : List.of(leader, crew, paused)) {
            StudyParticipant reloaded = reload(p);
            assertThat(reloaded.getStatus()).isEqualTo(ParticipantStatus.COMPLETED);
            assertThat(reloaded.getLeftAt()).isNull();
            assertThat(reloaded.getParticipantRole()).isEqualTo(p.getParticipantRole());
        }
        assertThat(reload(withdrawn).getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
        assertThat(reload(deleted).getStatus()).isEqualTo(ParticipantStatus.DELETED);
        assertThat(reload(completed).getStatus()).isEqualTo(ParticipantStatus.COMPLETED);

        List<StudyParticipantCompleted> published = completedEvents();
        assertThat(published)
                .extracting(StudyParticipantCompleted::participantId)
                .containsExactlyInAnyOrder(leader.getId(), crew.getId(), paused.getId());
        assertThat(published)
                .allSatisfy(
                        event -> {
                            assertThat(event.name()).isEqualTo("study_participant.completed");
                            assertThat(event.studyId()).isEqualTo(study.getId());
                            assertThat(event.aggregateType()).isEqualTo("study_participant");
                            assertThat(event.aggregateId())
                                    .isEqualTo(String.valueOf(event.participantId()));
                            assertThat(event.actorId()).isNull();
                            assertThat(event.occurredAt()).isNotNull();
                        });
        assertThat(published)
                .filteredOn(event -> event.participantId().equals(leader.getId()))
                .singleElement()
                .extracting(StudyParticipantCompleted::accountId)
                .isEqualTo(leader.getAccountId());
    }

    @Test
    @DisplayName("두 번 돌려도 이벤트가 늘지 않고, 바꿀 행이 없는 스터디는 후보에서 빠진다")
    void secondRunPublishesNothing() {
        Study study = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.DAYS));
        StudyGroup group = saveGroup(study);
        saveParticipant(group, ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);

        assertThat(completionService.complete(study.getId(), now)).isEqualTo(1);
        assertThat(completionService.complete(study.getId(), now)).isZero();

        assertThat(completedEvents()).hasSize(1);
        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.ENDED);
        assertThat(completionService.findCandidates(now)).doesNotContain(study.getId());
    }

    @Test
    @DisplayName("ENDED 스터디는 종료일 없이도 넘어가고, 운영 종료(CLOSED)는 종료일이 지나도 후보가 아니며 그대로 둔다")
    void completesEndedButNotClosedStudies() {
        Study ended = saveStudy(StudyStatus.ENDED, null);
        saveParticipant(saveGroup(ended), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);
        Study closed = saveStudy(StudyStatus.CLOSED, now.minus(1, ChronoUnit.DAYS));
        StudyParticipant inClosed =
                saveParticipant(
                        saveGroup(closed), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);

        assertThat(completionService.findCandidates(now))
                .contains(ended.getId())
                .doesNotContain(closed.getId());
        assertThat(completionService.complete(ended.getId(), now)).isEqualTo(1);
        assertThat(completionService.complete(closed.getId(), now)).isZero();

        assertThat(reload(closed).getStatus()).isEqualTo(StudyStatus.CLOSED);
        assertThat(reload(inClosed).getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(completedEvents()).hasSize(1);
    }

    @Test
    @DisplayName("명부가 빈 스터디도 종료일이 지나면 ENDED 로 저장되고, 그 뒤로는 후보에서 빠진다")
    void endsStudyWithEmptyRoster() {
        Study study = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.DAYS));

        assertThat(completionService.findCandidates(now)).contains(study.getId());
        assertThat(completionService.complete(study.getId(), now)).isZero();

        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.ENDED);
        assertThat(completionService.findCandidates(now)).doesNotContain(study.getId());
        assertThat(completedEvents()).isEmpty();
    }

    @Test
    @DisplayName("끝나지 않은 스터디(종료일 전 · 종료일 없음) · 작성 중(DRAFT) 스터디는 후보가 아니고, 직접 불러도 0건")
    void skipsStudiesNotEnded() {
        Study running = saveStudy(StudyStatus.OPEN, now.plus(10, ChronoUnit.DAYS));
        StudyParticipant inRunning =
                saveParticipant(
                        saveGroup(running), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);
        Study noEnd = saveStudy(StudyStatus.ONGOING, null);
        StudyParticipant inNoEnd =
                saveParticipant(saveGroup(noEnd), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);
        Study draft = saveStudy(StudyStatus.DRAFT, now.minus(1, ChronoUnit.DAYS));
        StudyParticipant inDraft =
                saveParticipant(saveGroup(draft), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);

        assertThat(completionService.findCandidates(now))
                .doesNotContain(running.getId(), noEnd.getId(), draft.getId());
        for (Study study : List.of(running, noEnd, draft)) {
            assertThat(completionService.complete(study.getId(), now)).isZero();
        }
        assertThat(completionService.complete(-1L, now)).isZero();

        for (StudyParticipant p : List.of(inRunning, inNoEnd, inDraft)) {
            assertThat(reload(p).getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        }
        assertThat(reload(running).getStatus()).isEqualTo(StudyStatus.OPEN);
        assertThat(reload(noEnd).getStatus()).isEqualTo(StudyStatus.ONGOING);
        assertThat(reload(draft).getStatus()).isEqualTo(StudyStatus.DRAFT);
        assertThat(completedEvents()).isEmpty();
    }

    @Test
    @DisplayName("고른 뒤 종료일이 늦춰졌으면 잠근 뒤 다시 판정해 건너뛴다")
    void rechecksEndAfterLock() {
        Study study = saveStudy(StudyStatus.OPEN, now.minus(1, ChronoUnit.DAYS));
        StudyParticipant crew =
                saveParticipant(saveGroup(study), ParticipantRole.MEMBER, ParticipantStatus.ACTIVE);
        assertThat(completionService.findCandidates(now)).contains(study.getId());

        jdbcTemplate.update(
                "UPDATE STUDY SET END_AT = ? WHERE ID = ?",
                Timestamp.from(now.plus(7, ChronoUnit.DAYS)),
                study.getId());

        assertThat(completionService.complete(study.getId(), now)).isZero();
        assertThat(reload(crew).getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(reload(study).getStatus()).isEqualTo(StudyStatus.OPEN);
        assertThat(completedEvents()).isEmpty();
    }

    private List<StudyParticipantCompleted> completedEvents() {
        return events.stream(StudyParticipantCompleted.class).toList();
    }

    private Study saveStudy(StudyStatus status, Instant endAt) {
        Study study =
                studyRepo.save(
                        Study.builder()
                                .programId(programId)
                                .title("완료 테스트 스터디")
                                .oneLineSummary("테스트용")
                                .category(StudyCategory.ALGORITHM)
                                .description("설명")
                                .status(status)
                                .startAt(now.minus(60, ChronoUnit.DAYS))
                                .endAt(endAt)
                                .build());
        studyIds.add(study.getId());
        return study;
    }

    private StudyGroup saveGroup(Study study) {
        return studyGroupRepo.save(
                new StudyGroup(study.getId(), "A반", study.getStartAt(), "Asia/Seoul", 10));
    }

    private StudyParticipant saveParticipant(
            StudyGroup group, ParticipantRole role, ParticipantStatus status) {
        boolean left = status == ParticipantStatus.WITHDRAWN || status == ParticipantStatus.DELETED;
        return studyParticipantRepo.save(
                StudyParticipant.builder()
                        .accountId(nextAccountId++)
                        .studyGroupId(group.getId())
                        .studyId(group.getStudyId())
                        .status(status)
                        .participantRole(role)
                        .joinedAt(now.minus(50, ChronoUnit.DAYS))
                        .leftAt(left ? now.minus(10, ChronoUnit.DAYS) : null)
                        .build());
    }

    private StudyParticipant reload(StudyParticipant participant) {
        return studyParticipantRepo.findById(participant.getId()).orElseThrow();
    }

    private Study reload(Study study) {
        return studyRepo.findById(study.getId()).orElseThrow();
    }
}

package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
class StudyRecruitStatusIntegrationTest {

    @Autowired TestRestTemplate rest;
    @Autowired StudyProgramRepository studyProgramRepo;
    @Autowired StudyRepository studyRepo;
    @Autowired StudyRecruitmentRepository recruitmentRepo;
    @Autowired StudyGroupRepository studyGroupRepo;
    @Autowired StudyParticipantRepository participantRepo;

    private final AtomicLong accountIdSeq = new AtomicLong(1);

    @BeforeEach
    void setUp() {
        participantRepo.deleteAll();
        recruitmentRepo.deleteAll();
        studyGroupRepo.deleteAll();
        studyRepo.deleteAll();
        studyProgramRepo.deleteAll();
        accountIdSeq.set(1);
    }

    @Test
    @DisplayName("성공 — 목록: 마감 전 + 정원 미달이면 recruitStatus=RECRUITING")
    void listRecruiting() {
        openStudy(30, Instant.now().plus(7, ChronoUnit.DAYS));

        assertThat(firstListItem()).containsEntry("recruitStatus", "RECRUITING");
    }

    @Test
    @DisplayName("성공 — 목록: 마감 시각이 지나면 recruitStatus=RECRUIT_CLOSED")
    void listRecruitClosedByDeadline() {
        openStudy(30, Instant.now().minus(1, ChronoUnit.DAYS));

        assertThat(firstListItem()).containsEntry("recruitStatus", "RECRUIT_CLOSED");
    }

    @Test
    @DisplayName("성공 — 목록: 정원이 차면 마감 전이어도 recruitStatus=RECRUIT_CLOSED")
    void listRecruitClosedByCapacity() {
        var study = openStudy(2, Instant.now().plus(7, ChronoUnit.DAYS));
        enroll(study);
        enroll(study);

        var body = firstListItem();
        assertThat(body).containsEntry("recruitStatus", "RECRUIT_CLOSED");
        assertThat(body).containsEntry("currentApplicants", 2);
    }

    @Test
    @DisplayName("성공 — 목록: 정원 null(무제한)이면 신청자가 아무리 많아도 RECRUITING")
    void listNullCapacityNeverFills() {
        var study = openStudy(null, Instant.now().plus(7, ChronoUnit.DAYS));
        enroll(study);
        enroll(study);
        enroll(study);

        var body = firstListItem();
        assertThat(body).containsEntry("recruitStatus", "RECRUITING");
        assertThat(body).containsEntry("currentApplicants", 3);
    }

    @Test
    @DisplayName("성공 — 목록: 정원이 남아 있으면 신청자가 있어도 RECRUITING")
    void listNotFullWhenBelowCapacity() {
        var study = openStudy(2, Instant.now().plus(7, ChronoUnit.DAYS));
        enroll(study);

        var body = firstListItem();
        assertThat(body).containsEntry("currentApplicants", 1);
        assertThat(body).containsEntry("recruitStatus", "RECRUITING");
    }

    @Test
    @DisplayName(
            "성공 — 목록: STATUS 가 OPEN 이 아니면 recruitStatus 는 null (DRAFT 는 목록에 안 나오므로 CLOSED 로 본다)")
    void listNoRecruitStatusWhenNotOpen() {
        createStudy(StudyStatus.CLOSED, 30, Instant.now().plus(7, ChronoUnit.DAYS));

        assertThat(firstListItem()).containsEntry("recruitStatus", null);
    }

    @Test
    @DisplayName("성공 — 상세: 정원이 차면 recruitStatus=RECRUIT_CLOSED")
    void detailRecruitClosedByCapacity() {
        var study = openStudy(1, Instant.now().plus(7, ChronoUnit.DAYS));
        enroll(study);

        assertThat(detailBody(study.getId())).containsEntry("recruitStatus", "RECRUIT_CLOSED");
    }

    @Test
    @DisplayName("성공 — 상세: 마감 전 + 정원 미달이면 recruitStatus=RECRUITING")
    void detailRecruiting() {
        var study = openStudy(30, Instant.now().plus(7, ChronoUnit.DAYS));

        assertThat(detailBody(study.getId())).containsEntry("recruitStatus", "RECRUITING");
    }

    @Test
    @DisplayName("성공 — 상세: STATUS 가 CLOSED 면 recruitStatus 는 null")
    void detailNoRecruitStatusWhenClosed() {
        var study = createStudy(StudyStatus.CLOSED, 30, Instant.now().plus(7, ChronoUnit.DAYS));

        assertThat(detailBody(study.getId())).containsEntry("recruitStatus", null);
    }

    @Test
    @DisplayName("성공 — 상세 currentApplicants 는 목록처럼 완료자도 세고, 모집 판정에는 완료자를 넣지 않는다")
    void detailCountsCompletedLikeList() {
        var study = openStudy(1, Instant.now().plus(7, ChronoUnit.DAYS));
        enroll(study, ParticipantStatus.COMPLETED);

        var list = firstListItem();
        var detail = detailBody(study.getId());

        assertThat(list).containsEntry("currentApplicants", 1);
        assertThat(detail).containsEntry("currentApplicants", 1);
        assertThat(detail).containsEntry("recruitStatus", "RECRUITING");
        assertThat(detail).containsEntry("canApply", true);
    }

    // ── fixtures ──────────────────────────────────────────────────────────

    private Study openStudy(Integer capacity, Instant recruitDeadline) {
        return createStudy(StudyStatus.OPEN, capacity, recruitDeadline);
    }

    private Study createStudy(StudyStatus status, Integer capacity, Instant recruitDeadline) {
        var program =
                studyProgramRepo.save(
                        StudyProgram.builder()
                                .title("모집 상태 스터디")
                                .studyKind(StudyKind.STUDY)
                                .build());
        var study =
                studyRepo.save(
                        Study.builder()
                                .programId(program.getId())
                                .title("모집 상태 스터디")
                                .oneLineSummary("모집 상태 계산 검증용")
                                .category(StudyCategory.SOFTWARE)
                                .description("설명")
                                .status(status)
                                .startAt(Instant.now().plus(30, ChronoUnit.DAYS))
                                .build());
        recruitmentRepo.save(
                StudyRecruitment.builder()
                        .studyId(study.getId())
                        .title("모집")
                        .description("모집 설명")
                        .startAt(Instant.now().minus(7, ChronoUnit.DAYS))
                        .recruitDeadlineAt(recruitDeadline)
                        .recruitmentCapacity(capacity)
                        .build());
        studyGroupRepo.save(new StudyGroup(study.getId(), "1반", Instant.now(), null, null));
        return study;
    }

    /** 명부에 MEMBER 참여자를 추가한다 — 정원 판정은 명부 기준 (결정 D4-A). */
    private void enroll(Study study) {
        enroll(study, ParticipantStatus.ACTIVE);
    }

    private void enroll(Study study, ParticipantStatus status) {
        var group = studyGroupRepo.findByStudyId(study.getId()).get(0);
        participantRepo.save(
                StudyParticipant.builder()
                        .accountId(accountIdSeq.getAndIncrement())
                        .studyId(study.getId())
                        .studyGroupId(group.getId())
                        .status(status)
                        .participantRole(ParticipantRole.MEMBER)
                        .joinedAt(Instant.now())
                        .build());
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> firstListItem() {
        var response = rest.getForEntity("/api/studies", Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        var items = (java.util.List<Map<String, Object>>) response.getBody().get("items");
        assertThat(items).hasSize(1);
        return items.get(0);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> detailBody(Long studyId) {
        var response = rest.getForEntity("/api/studies/" + studyId, Map.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }
}

package com.studyclub.api.study;

import com.studyclub.domain.study.RecruitmentRegion;
import com.studyclub.domain.study.RecruitmentTimeZoneMode;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyPhase;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.TypedQuery;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Repository;

/**
 * {@link StudyListDao} 의 JPQL 구현 — <b>조건을 받아 쿼리를 조립</b>한다. 걸리지 않은 필터는 절 자체가 만들어지지 않는다.
 *
 * <p>판정(무엇이 모집 중인가·어느 모집 시간대에 맞는가)은 도메인이 한다 — {@link Study#phase} · {@code
 * RecruitmentTimeZones#matches} · {@link Study#recruitStatus}. 여기 {@link #PHASE_RANK} 는 <b>같은 규칙을
 * DB 에서 한 번 더</b> 쓴 것이다. 페이지네이션 때문에 거르고 정렬하는 일이 DB 에서 일어나야 해서 생긴 복제라, 한쪽을 고치면 다른 쪽도 고친다 — {@code
 * StudyListIntegrationTest} 가 {@code status} 필터 결과와 응답 {@code phase} 를 함께 본다.
 */
@Repository
class StudyListJpqlDao implements StudyListDao {

    /** 현재 모집 마감 시각 — 가장 최근(id 최대) 회차의 값. 없으면 null(상시 모집). */
    private static final String CURRENT_DEADLINE =
            "(SELECT r.recruitDeadlineAt FROM StudyRecruitment r WHERE r.id ="
                    + " (SELECT MAX(r2.id) FROM StudyRecruitment r2 WHERE r2.studyId = s.id))";

    /** 현재 모집 정원 — 가장 최근(id 최대) 회차의 값. 없으면 null(무제한). */
    private static final String CURRENT_CAPACITY =
            "(SELECT r.recruitmentCapacity FROM StudyRecruitment r WHERE r.id ="
                    + " (SELECT MAX(r2.id) FROM StudyRecruitment r2 WHERE r2.studyId = s.id))";

    /**
     * 정원을 차지하는 현재 명부 인원 — ACTIVE + 정원 역할(MEMBER·LEADER). 서비스(StudyListService)가 응답 phase 를 계산할 때 쓰는
     * 값과 같아야 필터·정렬이 카드와 어긋나지 않는다 (study-recruit-status/spec.md 결정 D4-A).
     */
    private static final String CURRENT_CREW_COUNT =
            "(SELECT COUNT(p) FROM StudyParticipant p WHERE p.studyId = s.id"
                    + " AND p.status = com.studyclub.domain.participant.ParticipantStatus.ACTIVE"
                    + " AND p.participantRole IN ("
                    + "com.studyclub.domain.participant.ParticipantRole.MEMBER,"
                    + "com.studyclub.domain.participant.ParticipantRole.LEADER))";

    /** 단계 등수 — 0 모집 중 · 1 진행 중 · 2 종료. {@link StudyPhase} 선언 순서와 같다. */
    private static final String PHASE_RANK =
            "CASE"
                    + " WHEN s.status IN (com.studyclub.domain.study.StudyStatus.ENDED,"
                    + " com.studyclub.domain.study.StudyStatus.CLOSED)"
                    + "   OR (s.endAt IS NOT NULL AND s.endAt <= :now) THEN 2"
                    + " WHEN s.startAt IS NOT NULL AND s.startAt <= :now THEN 1"
                    + " WHEN ("
                    + CURRENT_DEADLINE
                    + " IS NULL OR "
                    + CURRENT_DEADLINE
                    + " > :now)"
                    + "   AND ("
                    + CURRENT_CAPACITY
                    + " IS NULL OR "
                    + CURRENT_CREW_COUNT
                    + " < "
                    + CURRENT_CAPACITY
                    + ") THEN 0"
                    + " ELSE 2 END";

    /**
     * 모집 지역 필터 — {@link com.studyclub.domain.study.RecruitmentRegion#admits} 와 같은 규칙. 최신 모집 회차가 없거나
     * 지역이 미정(unset, 또는 한국 · 미국 밖만 고른 옛 값)이면 통과. {@code all} 은 동시로 본다. {@code :needKr} · {@code
     * :needUs} 가 true 면 그 나라가 있어야 한다 (KR → 한국, US → 미국, BOTH → 둘 다).
     */
    private static final String HAS_KR =
            "EXISTS (SELECT zk.id FROM StudyRecruitment rk JOIN rk.zones zk WHERE rk.id = r.id AND"
                    + " zk.timeZone = :krZone)";

    private static final String HAS_US =
            "EXISTS (SELECT zu.id FROM StudyRecruitment ru JOIN ru.zones zu WHERE ru.id = r.id AND"
                    + " zu.timeZone IN :usZones)";

    private static final String RECRUITMENT_REGION_MATCH =
            "(NOT EXISTS (SELECT r0.id FROM StudyRecruitment r0 WHERE r0.studyId = s.id)"
                    + " OR EXISTS (SELECT r.id FROM StudyRecruitment r WHERE r.id ="
                    + " (SELECT MAX(r2.id) FROM StudyRecruitment r2 WHERE r2.studyId = s.id)"
                    + " AND (r.timeZoneMode = :unsetMode OR r.timeZoneMode = :allMode"
                    + " OR (NOT "
                    + HAS_KR
                    + " AND NOT "
                    + HAS_US
                    + ")"
                    + " OR ((:needKr = false OR "
                    + HAS_KR
                    + ") AND (:needUs = false OR "
                    + HAS_US
                    + ")))))";

    /**
     * 모집 시간대 필터 — {@code RecruitmentTimeZones#matches} 와 같은 규칙. 모집 회차가 없거나 최신 회차가 {@code selected}
     * 가 아니면(= {@code all} · {@code unset}) 통과, {@code selected} 면 그 지역이 있어야 통과.
     */
    private static final String RECRUITMENT_ZONE_MATCH =
            "(NOT EXISTS (SELECT r0.id FROM StudyRecruitment r0 WHERE r0.studyId = s.id)"
                    + " OR EXISTS (SELECT r.id FROM StudyRecruitment r WHERE r.id ="
                    + " (SELECT MAX(r2.id) FROM StudyRecruitment r2 WHERE r2.studyId = s.id)"
                    + " AND (r.timeZoneMode <> :selectedMode OR EXISTS (SELECT z.id FROM"
                    + " StudyRecruitment r3 JOIN r3.zones z WHERE r3.id = r.id AND z.timeZone ="
                    + " :recruitmentZone))))";

    /**
     * 공개 대상 — 숨김·작성 중(DRAFT)은 뺀다. 필터와 무관하게 항상 걸린다.
     *
     * <p>기수를 묶지 않는다. 같은 프로그램의 3기가 진행 중이고 4기가 모집 중이면 <b>둘 다</b> 나와야 한다 — 기획도 스터디 단위로
     * 나열한다(01-planning/stories/crew-browse-studies). 묶어서 최신 1건만 주면 진행 중인 기수가 목록에서 사라진다.
     */
    private static final String VISIBLE =
            "s.status <> com.studyclub.domain.study.StudyStatus.DRAFT";

    /** 모집 중 → 진행 중 → 종료, 같은 단계에서는 최근 등록 순. 사용자가 고르는 정렬은 없다. */
    private static final String ORDER_BY = " ORDER BY " + PHASE_RANK + " ASC, s.id DESC";

    @PersistenceContext private EntityManager em;

    @Override
    public List<Study> search(StudyListFilter filter, int offset, int limit) {
        Assembled where = assemble(filter);
        String jpql = "SELECT s FROM Study s" + where.jpql() + ORDER_BY;
        return bind(em.createQuery(jpql, Study.class), jpql, where)
                .setFirstResult(Math.max(offset, 0))
                .setMaxResults(limit)
                .getResultList();
    }

    @Override
    public long count(StudyListFilter filter) {
        Assembled where = assemble(filter);
        String jpql = "SELECT COUNT(s) FROM Study s" + where.jpql();
        return bind(em.createQuery(jpql, Long.class), jpql, where).getSingleResult();
    }

    @Override
    public List<String> recruitmentZones() {
        return em.createQuery(
                        "SELECT DISTINCT z.timeZone FROM StudyRecruitment r JOIN r.zones z"
                                + " JOIN Study s ON s.id = r.studyId"
                                + " WHERE "
                                + VISIBLE
                                + " AND r.timeZoneMode = :selectedMode"
                                + " AND r.id = (SELECT MAX(r2.id) FROM StudyRecruitment r2"
                                + " WHERE r2.studyId = r.studyId)",
                        String.class)
                .setParameter("selectedMode", RecruitmentTimeZoneMode.SELECTED)
                .getResultList();
    }

    /** 조립 결과 — WHERE 절과 그 절이 쓰는 값. */
    private record Assembled(String jpql, Map<String, Object> params) {}

    private static Assembled assemble(StudyListFilter filter) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();

        conditions.add(VISIBLE);

        if (filter.category() != null) {
            conditions.add("s.category = :category");
            params.put("category", filter.category());
        }
        String keyword = likePattern(filter.keyword());
        if (keyword != null) {
            conditions.add(
                    "(LOWER(s.title) LIKE :keyword OR LOWER(s.oneLineSummary) LIKE :keyword)");
            params.put("keyword", keyword);
        }
        if (filter.recruitmentZone() != null) {
            conditions.add(RECRUITMENT_ZONE_MATCH);
            params.put("selectedMode", RecruitmentTimeZoneMode.SELECTED);
            params.put("recruitmentZone", filter.recruitmentZone());
        }
        if (filter.recruitmentRegion() != null) {
            RecruitmentRegion region = filter.recruitmentRegion();
            conditions.add(RECRUITMENT_REGION_MATCH);
            params.put("unsetMode", RecruitmentTimeZoneMode.UNSET);
            params.put("allMode", RecruitmentTimeZoneMode.ALL);
            params.put("krZone", RecruitmentRegion.KR_ZONE);
            params.put("usZones", RecruitmentRegion.US_ZONES);
            params.put(
                    "needKr", region == RecruitmentRegion.KR || region == RecruitmentRegion.BOTH);
            params.put(
                    "needUs", region == RecruitmentRegion.US || region == RecruitmentRegion.BOTH);
        }
        if (filter.phase() != null) {
            conditions.add(PHASE_RANK + " = :phaseRank");
            params.put("phaseRank", filter.phase().ordinal());
        }
        // 종료 임박 — 지금 신청할 수 있는 스터디 중에서만 고른다
        if (filter.recruitDeadlineBefore() != null) {
            conditions.add(
                    "("
                            + PHASE_RANK
                            + " = 0 AND "
                            + CURRENT_DEADLINE
                            + " IS NOT NULL AND "
                            + CURRENT_DEADLINE
                            + " < :deadlineBefore)");
            params.put("deadlineBefore", filter.recruitDeadlineBefore());
        }

        return new Assembled(" WHERE " + String.join(" AND ", conditions), params);
    }

    /**
     * 조립된 값과, 단계 판정이 쓰는 {@code :now} 를 바인딩한다. 단계 판정은 필터로도 정렬로도 들어올 수 있어, 최종 JPQL 에 그 이름이 실제로 남았을 때만
     * 넣는다 (없는 파라미터를 넣으면 Hibernate 가 예외를 던진다).
     */
    private <T> TypedQuery<T> bind(TypedQuery<T> query, String jpql, Assembled where) {
        where.params().forEach(query::setParameter);
        if (jpql.contains(":now")) {
            query.setParameter("now", Instant.now());
        }
        return query;
    }

    private static String likePattern(String keyword) {
        return (keyword == null || keyword.isBlank())
                ? null
                : "%" + keyword.trim().toLowerCase(Locale.ROOT) + "%";
    }
}

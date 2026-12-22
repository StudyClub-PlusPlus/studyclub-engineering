package com.studyclub.api.study;

import com.studyclub.domain.study.RecruitStatus;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyLifecycleQuery;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Repository;

/**
 * 관리자 목록의 검색·필터·정렬·페이지를 DB에서 처리한다. MySQL JSON 함수로 기존 신청 폼의 질문 배열을 검사하므로 native SQL을 사용한다. 전체 건수와
 * 페이지는 같은 조건·asOf를 사용하며 정렬식은 enum으로만 선택한다.
 */
@Repository
class BackofficeStudyQueryDao implements BackofficeStudyDao {
    // 정원을 차지하는 인원 — 명부 ACTIVE 중 정원 역할 (결정 D4-A, study-recruit-status/spec.md).
    // Study.recruitStatus() 에 crewCount 로 넘기는 값과 같은 기준이다.
    private static final String CAPACITY_HOLDER_COUNT =
            "(SELECT COUNT(p.ID) FROM STUDY_PARTICIPANT p"
                    + " WHERE p.STUDY_ID = s.ID"
                    + " AND p.STATUS = 'ACTIVE'"
                    + " AND p.PARTICIPANT_ROLE IN ('MEMBER', 'LEADER'))";

    // 보이는 인원 — 완료(COMPLETED)도 센다. 「인원」 정렬이 끝난 스터디를 0명으로 밀어내지 않게.
    // StudyParticipantRepository.countCrewByStudyIds 와 같은 기준이다.
    private static final String CREW_COUNT =
            "(SELECT COUNT(p.ID) FROM STUDY_PARTICIPANT p"
                    + " WHERE p.STUDY_ID = s.ID"
                    + " AND p.STATUS IN ('ACTIVE', 'COMPLETED')"
                    + " AND p.PARTICIPANT_ROLE IN ('MEMBER', 'LEADER'))";

    // Study.recruitStatus()의 조회 조건. 명부 ACTIVE 인원을 세며 신청서 수를 쓰지 않는다 (결정 D4-A).
    // OPEN의 null 마감·null 정원·모집 회차 없음도 기존 엔티티와 동일하게 처리한다. END_AT 이 지난 OPEN 은 끝난 스터디라 모집 마감이다.
    // 정책 변경 시 AdminStudyQueryIntegrationTest의 엔티티 대비 검증도 함께 유지한다.
    private static final String RECRUITING =
            "(s.STATUS = 'OPEN'"
                    + " AND (s.END_AT IS NULL OR s.END_AT > :asOf)"
                    + " AND (r.RECRUIT_DEADLINE_AT IS NULL OR r.RECRUIT_DEADLINE_AT > :asOf)"
                    + " AND (r.RECRUITMENT_CAPACITY IS NULL OR "
                    + CAPACITY_HOLDER_COUNT
                    + " < r.RECRUITMENT_CAPACITY))";

    private static final String RECRUIT_ORDER = "CASE WHEN " + RECRUITING + " THEN 0 ELSE 1 END";

    // 객체/배열과 과거 JSON 문자열로 이중 저장된 값을 모두 기존 hasQuestions()와 같이 읽는다.
    private static final String FORM_DOCUMENT =
            "(CASE WHEN JSON_VALID(s.APPLICATION_FORM) = 1 THEN"
                    + " CASE WHEN JSON_TYPE(s.APPLICATION_FORM) = 'STRING' THEN"
                    + " CASE WHEN JSON_VALID(JSON_UNQUOTE(s.APPLICATION_FORM)) = 1"
                    + " THEN JSON_UNQUOTE(s.APPLICATION_FORM) ELSE NULL END"
                    + " ELSE CONCAT('', s.APPLICATION_FORM) END ELSE NULL END)";
    private static final String QUESTIONS =
            "(CASE WHEN JSON_TYPE("
                    + FORM_DOCUMENT
                    + ") = 'ARRAY' THEN "
                    + FORM_DOCUMENT
                    + " ELSE JSON_EXTRACT("
                    + FORM_DOCUMENT
                    + ", '$.questions') END)";
    private static final String HAS_FORM =
            "CASE WHEN JSON_TYPE("
                    + QUESTIONS
                    + ") = 'ARRAY' AND JSON_LENGTH("
                    + QUESTIONS
                    + ") > 0 THEN 1 ELSE 0 END";

    @PersistenceContext private EntityManager em;

    @Override
    @SuppressWarnings("unchecked")
    public List<Study> getStudies(
            BackofficeStudyListFilter filter, Instant asOf, int offset, int limit) {
        Sql sql = assemble(filter, asOf, true);
        Query query =
                em.createNativeQuery("SELECT s.*" + sql.fromWhere() + orderBy(filter), Study.class);
        sql.params().forEach(query::setParameter);
        return query.setFirstResult(offset).setMaxResults(limit).getResultList();
    }

    @Override
    public long count(BackofficeStudyListFilter filter, Instant asOf) {
        Sql sql = assemble(filter, asOf, false);
        Query query = em.createNativeQuery("SELECT COUNT(*)" + sql.fromWhere());
        sql.params().forEach(query::setParameter);
        return ((Number) query.getSingleResult()).longValue();
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<IdAndTitle> getIdAndTitles(
            BackofficeStudyListFilter filter, Instant asOf, int offset, int limit) {
        Sql sql = assemble(filter, asOf, false);
        // 제목이 검색어와 똑같은 스터디는 오래돼도 첫 페이지에 온다 — 더 좁힐 검색어가 없는 짧은 제목을 찾을 수 있게
        String order =
                filter.keyword() == null
                        ? " ORDER BY s.ID DESC"
                        : " ORDER BY CASE WHEN LOWER(TRIM(s.TITLE)) = :exactTitle THEN 0 ELSE 1 END,"
                                + " s.ID DESC";
        Query query = em.createNativeQuery("SELECT s.ID, s.TITLE" + sql.fromWhere() + order);
        sql.params().forEach(query::setParameter);
        if (filter.keyword() != null) {
            query.setParameter("exactTitle", filter.keyword().strip().toLowerCase(Locale.ROOT));
        }
        List<Object[]> rows = query.setFirstResult(offset).setMaxResults(limit).getResultList();
        return rows.stream()
                .map(row -> new IdAndTitle(((Number) row[0]).longValue(), (String) row[1]))
                .toList();
    }

    private record Sql(String fromWhere, Map<String, Object> params) {}

    private static Sql assemble(BackofficeStudyListFilter filter, Instant asOf, boolean sorted) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new LinkedHashMap<>();
        if (filter.category() != null) {
            conditions.add("s.CATEGORY = :category");
            params.put("category", filter.category().name());
        }
        if (filter.studyKind() != null) {
            conditions.add(
                    "s.PROGRAM_ID IN (SELECT p.ID FROM STUDY_PROGRAM p WHERE p.STUDY_KIND = :kind)");
            params.put("kind", filter.studyKind().name());
        }
        if (filter.status() != null) {
            conditions.add(StudyLifecycleQuery.STATUS_SQL + " = :status");
            params.put("status", filter.status().name());
            params.put("asOf", Timestamp.from(asOf));
        }
        if (filter.statuses() != null) {
            conditions.add(StudyLifecycleQuery.STATUS_SQL + " IN (:statuses)");
            params.put("statuses", filter.statuses().stream().map(Enum::name).toList());
            params.put("asOf", Timestamp.from(asOf));
        }
        if (filter.studyId() != null) {
            conditions.add("s.ID = :studyId");
            params.put("studyId", filter.studyId());
        }
        if (filter.visibility() != null) {
            conditions.add(
                    filter.visibility() == StudyVisibility.PUBLIC
                            ? "s.STATUS <> 'DRAFT'"
                            : "s.STATUS = 'DRAFT'");
        }
        if (filter.keyword() != null) {
            conditions.add(
                    "(LOWER(s.TITLE) LIKE :keyword ESCAPE '!'"
                            + " OR LOWER(s.ONE_LINE_SUMMARY) LIKE :keyword ESCAPE '!')");
            String keyword =
                    filter.keyword()
                            .strip()
                            .toLowerCase(Locale.ROOT)
                            .replace("!", "!!")
                            .replace("%", "!%")
                            .replace("_", "!_");
            params.put("keyword", "%" + keyword + "%");
        }
        if (filter.hasApplicationForm() != null) {
            conditions.add("(" + HAS_FORM + ") = :hasForm");
            params.put("hasForm", filter.hasApplicationForm() ? 1 : 0);
        }
        boolean recruitFilter = filter.recruitStatus() != null || filter.recruitFilter() != null;
        if (filter.recruitStatus() != null) {
            conditions.add("s.STATUS = 'OPEN'");
            conditions.add(
                    filter.recruitStatus() == RecruitStatus.RECRUITING
                            ? RECRUITING
                            : "NOT " + RECRUITING);
        }
        if (filter.recruitFilter() != null) {
            conditions.add(
                    filter.recruitFilter() == AdminStudyRecruitFilter.RECRUITING
                            ? RECRUITING
                            : "NOT " + RECRUITING);
        }
        BackofficeStudySort sort = filter.effectiveSort();
        boolean recruitSort =
                sorted
                        && switch (sort) {
                            case RECRUITMENT, RECRUITMENT_FIRST, RECRUIT_ASC, RECRUIT_DESC -> true;
                            default -> false;
                        };
        boolean recruitmentDataSort =
                sorted
                        && switch (sort) {
                            case RECRUIT_START_ASC,
                                    RECRUIT_START_DESC,
                                    RECRUIT_END_ASC,
                                    RECRUIT_END_DESC,
                                    APPLICANTS_ASC,
                                    APPLICANTS_DESC,
                                    TIMEZONE_ASC,
                                    TIMEZONE_DESC ->
                                    true;
                            default -> false;
                        };
        boolean statusSort =
                sorted
                        && (sort == BackofficeStudySort.STATUS_ASC
                                || sort == BackofficeStudySort.STATUS_DESC);
        if (recruitFilter || recruitSort || statusSort) {
            params.put("asOf", Timestamp.from(asOf));
        }
        // 일반 필터·건수 조회에는 필요 없는 모집/작성자/담당 캡틴 JOIN을 붙이지 않는다.
        String from = " FROM STUDY s";
        if (recruitFilter || recruitSort || recruitmentDataSort) {
            from +=
                    " LEFT JOIN STUDY_RECRUITMENT r ON r.ID ="
                            + " (SELECT MAX(latest.ID) FROM STUDY_RECRUITMENT latest WHERE latest.STUDY_ID = s.ID)";
        }
        if (sorted
                && (sort == BackofficeStudySort.AUTHOR_ASC
                        || sort == BackofficeStudySort.AUTHOR_DESC)) {
            from += " LEFT JOIN ACCOUNT author ON author.ID = s.CREATED_BY";
        }
        if (sorted
                && (sort == BackofficeStudySort.OWNER_CAPTAIN_ASC
                        || sort == BackofficeStudySort.OWNER_CAPTAIN_DESC)) {
            from += " LEFT JOIN ACCOUNT captain ON captain.ID = s.OWNER_CAPTAIN_ID";
        }
        return new Sql(
                from + (conditions.isEmpty() ? "" : " WHERE " + String.join(" AND ", conditions)),
                params);
    }

    private static String orderBy(BackofficeStudyListFilter filter) {
        BackofficeStudySort sort = filter.effectiveSort();
        if (sort == BackofficeStudySort.ID_DESC) return " ORDER BY s.ID DESC";
        if (sort == BackofficeStudySort.RECRUITMENT
                || sort == BackofficeStudySort.RECRUITMENT_FIRST
                || sort == BackofficeStudySort.RECRUIT_ASC) {
            return " ORDER BY "
                    + RECRUIT_ORDER
                    + " ASC,"
                    + " CASE WHEN r.RECRUIT_DEADLINE_AT IS NULL THEN 1 ELSE 0 END ASC,"
                    + " r.RECRUIT_DEADLINE_AT ASC, s.TITLE ASC, s.ID ASC";
        }
        String name = sort.name();
        String column = name.substring(0, name.lastIndexOf('_'));
        String expression =
                switch (column) {
                    case "PROGRAM" -> "s.PROGRAM_ID";
                    case "TITLE" -> "s.TITLE";
                    case "STATUS" ->
                            "CASE "
                                    + StudyLifecycleQuery.STATUS_SQL
                                    + " WHEN 'DRAFT' THEN 0 WHEN 'OPEN' THEN 1"
                                    + " WHEN 'ONGOING' THEN 2 WHEN 'ENDED' THEN 3 WHEN 'CLOSED' THEN 4 END";
                    case "CATEGORY" ->
                            "CASE s.CATEGORY WHEN 'AI_ML' THEN 'AI · ML'"
                                    + " WHEN 'ALGORITHM' THEN '알고리즘' WHEN 'DATA' THEN '데이터'"
                                    + " WHEN 'SOFTWARE' THEN '소프트웨어 개발' WHEN 'CAREER' THEN '커리어'"
                                    + " WHEN 'BOOK_CLUB' THEN '북클럽' WHEN 'LANGUAGE' THEN '어학'"
                                    + " WHEN 'LIFESTYLE' THEN '라이프스타일' WHEN 'PRODUCT' THEN '기획 · PM'"
                                    + " WHEN 'BUSINESS' THEN '비즈니스' WHEN 'OTHER' THEN '기타' END";
                    // 모집 시간대 방식 — 지역을 고름 → 전 지역 → 미정(모집 회차 없음 포함)
                    case "TIMEZONE" ->
                            "CASE r.RECRUITMENT_TZ_MODE WHEN 'selected' THEN 0 WHEN 'all' THEN 1"
                                    + " ELSE 2 END";
                    case "RECRUIT_START" -> "r.START_AT";
                    case "RECRUIT_END" -> "r.RECRUIT_DEADLINE_AT";
                    case "RECRUIT" -> RECRUIT_ORDER;
                    case "APPLICANTS" -> CREW_COUNT;
                    case "START_AT" -> "s.START_AT";
                    case "FORM" -> HAS_FORM;
                    case "VISIBILITY" -> "CASE WHEN s.STATUS = 'DRAFT' THEN 0 ELSE 1 END";
                    case "AUTHOR" -> "NULLIF(author.NICKNAME, '')";
                    case "OWNER_CAPTAIN" -> "NULLIF(captain.NICKNAME, '')";
                    default -> throw new IllegalArgumentException("지원하지 않는 정렬: " + sort);
                };
        String direction = name.endsWith("_DESC") ? " DESC" : " ASC";
        return " ORDER BY CASE WHEN ("
                + expression
                + ") IS NULL THEN 1 ELSE 0 END ASC, ("
                + expression
                + ")"
                + direction
                + ", s.ID ASC";
    }
}

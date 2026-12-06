package com.studyclub.api.participant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * V77 이 남은 쉬는 중(PAUSED) 행을 바꾸는지 본다.
 *
 * <p>V77 은 MySQL 전용 SQL(UPDATE … JOIN, UTC_TIMESTAMP)이라 H2 로는 돌지 않는다. 빈 MySQL 8 DB 를 {@code
 * MIGRATION_TEST_DB_URL} · {@code MIGRATION_TEST_DB_USERNAME} · {@code MIGRATION_TEST_DB_PASSWORD}
 * 로 주면 돈다. 그 DB 는 테스트마다 비우므로, 다른 DB 를 잘못 가리켜 지우지 않게 DB 이름이 {@code _migration_test} 로 끝날 때만 돈다.
 */
@EnabledIfEnvironmentVariable(named = "MIGRATION_TEST_DB_URL", matches = ".+")
class PausedParticipantMigrationIntegrationTest {

    private static final LocalDateTime NOW_UTC = LocalDateTime.now(ZoneOffset.UTC);
    private static final LocalDateTime PAST = NOW_UTC.minusDays(1);
    private static final LocalDateTime FUTURE = NOW_UTC.plusDays(30);

    private DriverManagerDataSource dataSource;
    private JdbcTemplate jdbc;

    @BeforeEach
    void migrateUpToV75() {
        dataSource =
                new DriverManagerDataSource(
                        requiredEnv("MIGRATION_TEST_DB_URL"),
                        requiredEnv("MIGRATION_TEST_DB_USERNAME"),
                        requiredEnv("MIGRATION_TEST_DB_PASSWORD"));
        jdbc = new JdbcTemplate(dataSource);
        String schema = jdbc.queryForObject("SELECT DATABASE()", String.class);
        if (schema == null || !schema.endsWith("_migration_test")) {
            throw new IllegalStateException(
                    "MIGRATION_TEST_DB_URL must point to a database whose name ends with"
                            + " _migration_test, because the test drops every table in it: "
                            + schema);
        }
        Flyway beforeV77 = flyway("75");
        beforeV77.clean();
        beforeV77.migrate();
    }

    @Test
    @DisplayName("끝난 스터디의 PAUSED 는 COMPLETED, 나머지 PAUSED 는 ACTIVE 가 되고 다른 상태는 그대로다")
    void completesPausedRowsOfEndedStudiesAndActivatesTheRest() {
        insertStudy(1, "ENDED", null);
        insertStudy(2, "ONGOING", PAST);
        insertStudy(3, "OPEN", PAST);
        insertStudy(4, "ONGOING", FUTURE);
        insertStudy(5, "ONGOING", null);
        insertStudy(6, "CLOSED", PAST);
        insertStudy(7, "DRAFT", PAST);
        for (long studyId = 1; studyId <= 7; studyId++) {
            insertParticipant(studyId * 10, studyId, "PAUSED");
        }
        insertParticipant(11, 1, "ACTIVE");
        insertParticipant(12, 1, "WITHDRAWN");
        insertParticipant(41, 4, "COMPLETED");
        insertParticipant(42, 4, "DELETED");
        List<Map<String, Object>> untouchedBefore = snapshot("ID NOT IN (10,20,30,40,50,60,70)");

        flyway("77").migrate();

        assertThat(statusById())
                .containsEntry(10L, "COMPLETED")
                .containsEntry(20L, "COMPLETED")
                .containsEntry(30L, "COMPLETED")
                .containsEntry(40L, "ACTIVE")
                .containsEntry(50L, "ACTIVE")
                .containsEntry(60L, "ACTIVE")
                .containsEntry(70L, "ACTIVE");
        assertThat(snapshot("ID NOT IN (10,20,30,40,50,60,70)")).isEqualTo(untouchedBefore);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_PARTICIPANT WHERE STATUS = 'PAUSED'"
                                        + " OR LEFT_AT IS NOT NULL",
                                Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("PAUSED 행이 없으면 아무 행도 바꾸지 않는다")
    void changesNothingWithoutPausedRows() {
        insertStudy(1, "ENDED", null);
        insertStudy(2, "ONGOING", FUTURE);
        insertParticipant(11, 1, "ACTIVE");
        insertParticipant(12, 1, "COMPLETED");
        insertParticipant(21, 2, "ACTIVE");
        insertParticipant(22, 2, "WITHDRAWN");
        List<Map<String, Object>> before = snapshot("1 = 1");

        flyway("77").migrate();

        assertThat(snapshot("1 = 1")).isEqualTo(before);
    }

    private Flyway flyway(String target) {
        return Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .cleanDisabled(false)
                .target(target)
                .load();
    }

    private void insertStudy(long id, String status, LocalDateTime endAt) {
        jdbc.update(
                "INSERT INTO STUDY (ID, PROGRAM_ID, STATUS, END_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, 1, ?, ?, ?, ?)",
                id,
                status,
                endAt,
                PAST,
                PAST);
    }

    /** 스터디마다 반 하나(반 ID = 스터디 ID), 계정 ID = 명부 행 ID. */
    private void insertParticipant(long id, long studyId, String status) {
        jdbc.update(
                "INSERT INTO STUDY_PARTICIPANT (ID, ACCOUNT_ID, STUDY_GROUP_ID, STUDY_ID, STATUS,"
                        + " PARTICIPANT_ROLE, JOINED_AT, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, 'MEMBER', ?, ?, ?)",
                id,
                id,
                studyId,
                studyId,
                status,
                PAST,
                PAST,
                PAST);
    }

    private List<Map<String, Object>> snapshot(String where) {
        return jdbc.queryForList(
                "SELECT ID, STATUS, LEFT_AT, UPDATED_AT FROM STUDY_PARTICIPANT WHERE "
                        + where
                        + " ORDER BY ID");
    }

    private Map<Long, String> statusById() {
        return jdbc.queryForList("SELECT ID, STATUS FROM STUDY_PARTICIPANT").stream()
                .collect(
                        Collectors.toMap(
                                row -> ((Number) row.get("ID")).longValue(),
                                row -> (String) row.get("STATUS")));
    }

    private static String requiredEnv(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(name + " is required for the migration test");
        }
        return value;
    }
}

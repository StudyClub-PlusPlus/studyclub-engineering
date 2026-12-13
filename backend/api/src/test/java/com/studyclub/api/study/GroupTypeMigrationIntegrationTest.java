package com.studyclub.api.study;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * V78 이 기존 킥오프 회차(MEETING_TYPE = KICKOFF)를 하나도 지우지 않고 킥오프 반으로 옮긴 뒤 컬럼을 지우는지 본다.
 *
 * <p>V78 은 MySQL 전용 SQL(UPDATE … JOIN, UTC_TIMESTAMP)이라 H2 로는 돌지 않는다. 빈 MySQL 8 DB 를 {@code
 * MIGRATION_TEST_DB_URL} · {@code MIGRATION_TEST_DB_USERNAME} · {@code MIGRATION_TEST_DB_PASSWORD}
 * 로 주면 돈다. 그 DB 는 테스트마다 비우므로, DB 이름이 {@code _migration_test} 로 끝날 때만 돈다.
 */
@EnabledIfEnvironmentVariable(named = "MIGRATION_TEST_DB_URL", matches = ".+")
class GroupTypeMigrationIntegrationTest {

    private static final LocalDateTime BASE = LocalDateTime.now(ZoneOffset.UTC).withNano(0);

    private DriverManagerDataSource dataSource;
    private JdbcTemplate jdbc;

    @BeforeEach
    void migrateUpToV76() {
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
        Flyway beforeV78 = flyway("76");
        beforeV78.clean();
        beforeV78.migrate();
    }

    @Test
    @DisplayName("반이 둘인 스터디는 두 반의 킥오프를 모두 킥오프 반으로 옮기고, 회차 · 출석 · 회고를 하나도 지우지 않는다")
    void movesEveryKickoffWithoutDeleting() {
        // 스터디 1: A반(10) · B반(11). B반 킥오프(101)가 A반 킥오프(100)보다 이르다
        insertGroup(10, 1, "A반");
        insertGroup(11, 1, "B반");
        insertMeeting(100, 10, BASE.minusDays(5), "KICKOFF");
        insertMeeting(101, 11, BASE.minusDays(6), "KICKOFF");
        insertMeeting(102, 10, BASE.minusDays(1), "REGULAR");
        insertAttendance(1000, 1, 10, 100);
        insertAttendance(1001, 1, 11, 101);
        insertAttendance(1002, 1, 10, 102);
        insertRetroWithLike(2000, 100);
        insertRetroWithLike(2001, 101);

        flyway("78").migrate();

        Long kickoffGroupId =
                jdbc.queryForObject(
                        "SELECT ID FROM STUDY_GROUP WHERE STUDY_ID = 1 AND GROUP_TYPE = 'KICKOFF'",
                        Long.class);
        assertThat(groupTypeOf(10)).isEqualTo("REGULAR");
        assertThat(groupTypeOf(11)).isEqualTo("REGULAR");
        assertThat(meetingIds()).containsExactly(100L, 101L, 102L);
        // 킥오프 반의 회차 — 이른 순으로 101, 100. 화면 · API 는 첫 회차(101)를 킥오프로 쓴다
        assertThat(
                        jdbc.queryForList(
                                "SELECT ID FROM STUDY_MEETING WHERE STUDY_GROUP_ID = ?"
                                        + " ORDER BY SCHEDULED_AT, ID",
                                Long.class,
                                kickoffGroupId))
                .containsExactly(101L, 100L);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT STUDY_GROUP_ID FROM STUDY_MEETING WHERE ID = 102",
                                Long.class))
                .isEqualTo(10L);
        assertThat(jdbc.queryForList("SELECT ID FROM STUDY_ATTENDANCE ORDER BY ID", Long.class))
                .containsExactly(1000L, 1001L, 1002L);
        assertThat(
                        jdbc.queryForList(
                                "SELECT MEETING_ID FROM STUDY_MEETING_RETRO ORDER BY MEETING_ID",
                                Long.class))
                .containsExactly(100L, 101L);
        assertThat(
                        jdbc.queryForObject(
                                "SELECT COUNT(*) FROM STUDY_MEETING_RETRO_LIKE", Integer.class))
                .isEqualTo(2);
        assertThat(meetingTypeColumnExists()).isFalse();
    }

    @Test
    @DisplayName("킥오프가 없는 스터디는 킥오프 반을 만들지 않고 회차도 그대로다")
    void leavesStudiesWithoutKickoffAlone() {
        insertGroup(20, 2, "기본반");
        insertMeeting(200, 20, BASE.minusDays(1), "REGULAR");

        flyway("78").migrate();

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM STUDY_GROUP", Integer.class))
                .isEqualTo(1);
        assertThat(groupTypeOf(20)).isEqualTo("REGULAR");
        assertThat(
                        jdbc.queryForObject(
                                "SELECT STUDY_GROUP_ID FROM STUDY_MEETING WHERE ID = 200",
                                Long.class))
                .isEqualTo(20L);
        assertThat(meetingTypeColumnExists()).isFalse();
    }

    @Test
    @DisplayName("같은 스터디에 이미 「킥오프」 반이 있으면 킥오프 반은 다른 이름으로 만든다")
    void avoidsGroupNameCollision() {
        insertGroup(30, 3, "킥오프");
        insertMeeting(300, 30, BASE.minusDays(2), "KICKOFF");

        flyway("78").migrate();

        assertThat(
                        jdbc.queryForObject(
                                "SELECT NAME FROM STUDY_GROUP WHERE STUDY_ID = 3 AND GROUP_TYPE ="
                                        + " 'KICKOFF'",
                                String.class))
                .isEqualTo("킥오프 (자동)");
        assertThat(groupTypeOf(30)).isEqualTo("REGULAR");
    }

    private Flyway flyway(String target) {
        return Flyway.configure()
                .dataSource(dataSource)
                .locations("classpath:db/migration")
                .cleanDisabled(false)
                .target(target)
                .load();
    }

    private void insertGroup(long id, long studyId, String name) {
        jdbc.update(
                "INSERT INTO STUDY_GROUP (ID, STUDY_ID, NAME, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?)",
                id,
                studyId,
                name,
                BASE,
                BASE);
    }

    private void insertMeeting(long id, long groupId, LocalDateTime scheduledAt, String type) {
        jdbc.update(
                "INSERT INTO STUDY_MEETING (ID, STUDY_GROUP_ID, SCHEDULED_AT, TITLE, MEETING_TYPE,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, ?, ?, ?, ?, ?)",
                id,
                groupId,
                scheduledAt,
                "KICKOFF".equals(type) ? "킥오프" : "정규",
                type,
                BASE,
                BASE);
    }

    private void insertAttendance(long id, long studyId, long groupId, long meetingId) {
        jdbc.update(
                "INSERT INTO STUDY_ATTENDANCE (ID, ACCOUNT_ID, STUDY_ID, STUDY_GROUP_ID,"
                        + " STUDY_MEETING_ID, STATUS, CREATED_AT, UPDATED_AT)"
                        + " VALUES (?, ?, ?, ?, ?, 'PRESENT', ?, ?)",
                id,
                id,
                studyId,
                groupId,
                meetingId,
                BASE,
                BASE);
    }

    private void insertRetroWithLike(long retroId, long meetingId) {
        jdbc.update(
                "INSERT INTO STUDY_MEETING_RETRO (ID, MEETING_ID, PARTICIPANT_ID, GOOD, IMPROVE,"
                        + " CREATED_AT, UPDATED_AT) VALUES (?, ?, 1, 'g', 'i', ?, ?)",
                retroId,
                meetingId,
                BASE,
                BASE);
        jdbc.update(
                "INSERT INTO STUDY_MEETING_RETRO_LIKE (RETRO_ID, SECTION, ACCOUNT_ID, CREATED_AT,"
                        + " UPDATED_AT) VALUES (?, 'GOOD', 1, ?, ?)",
                retroId,
                BASE,
                BASE);
    }

    private String groupTypeOf(long groupId) {
        return jdbc.queryForObject(
                "SELECT GROUP_TYPE FROM STUDY_GROUP WHERE ID = ?", String.class, groupId);
    }

    private List<Long> meetingIds() {
        return jdbc.queryForList("SELECT ID FROM STUDY_MEETING ORDER BY ID", Long.class);
    }

    private boolean meetingTypeColumnExists() {
        List<Map<String, Object>> rows =
                jdbc.queryForList(
                        "SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
                                + " AND TABLE_NAME = 'STUDY_MEETING' AND COLUMN_NAME ="
                                + " 'MEETING_TYPE'");
        return !rows.isEmpty();
    }

    private static String requiredEnv(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(name + " is required for the migration test");
        }
        return value;
    }
}

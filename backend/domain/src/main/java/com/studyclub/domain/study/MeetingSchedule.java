package com.studyclub.domain.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 한 분반의 회차 일정 규칙 — 같은 날 중복 금지 · 한 번에 1년 · 지난 시각 금지 (specs/study-meeting/spec.md).
 *
 * <p>「같은 날」 은 UTC 가 아니라 분반 시간대의 현지 날짜다. 미주반 저녁 회차는 UTC 로 다음 날이 되기 때문이다. 1년도 같은 현지 날짜로 잰다 — UTC 경과
 * 시간으로 재면 서머타임이 낀 기간이 1시간 길어져 정상 요청이 걸린다.
 *
 * <p>킥오프 반(GROUP_TYPE=KICKOFF)의 회차는 이 클래스를 통하지 않는다 — 킥오프는 스터디 수정 API 로만 바꾼다.
 */
public class MeetingSchedule {

    /** {@code STUDY_GROUP.TIMEZONE} 이 비어 있을 때. 손으로 넣은 옛 분반만 해당한다 — 반 편성은 시간대를 받는다. */
    public static final ZoneId DEFAULT_ZONE = ZoneId.of("Asia/Seoul");

    // 첫 날부터 1년 뒤 같은 날까지 (2/29 시작이면 다음 해 2/28). 같은 날 중복이 막히므로 개수도 여기서 묶인다
    static final int MAX_SPAN_YEARS = 1;
    // 1년 안의 서로 다른 날은 많아야 367일(2/29 를 낀 1년 + 끝날). 이보다 길면 하나씩 보기 전에 거절한다
    static final int MAX_MEETINGS_PER_ADD = 367;

    private static final DateTimeFormatter SHORT_DAY =
            DateTimeFormatter.ofPattern("M/d(E)", Locale.KOREAN);

    private final ZoneId zone;
    private final List<StudyMeeting> meetings;

    public MeetingSchedule(String timezone, List<StudyMeeting> meetings) {
        this.zone = zoneOf(timezone);
        this.meetings = meetings;
    }

    public static ZoneId zoneOf(String timezone) {
        return timezone == null || timezone.isBlank() ? DEFAULT_ZONE : ZoneId.of(timezone);
    }

    /**
     * 새 회차 시각들을 검증한다. 반복은 화면이 날짜로 펼쳐 보내므로 여기서는 결과 목록만 본다. 기존 회차와 같은 날은 건너뛰지 않고 막는다 — 화면이 미리보기에서 이미
     * 뺐으니, 남아 있다면 그 사이 누가 그 날에 회차를 만든 것이다.
     */
    public void checkAdd(Collection<Instant> scheduledAts, Instant now) {
        if (scheduledAts.isEmpty() || scheduledAts.size() > MAX_MEETINGS_PER_ADD) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "회차는 한 번에 1~" + MAX_MEETINGS_PER_ADD + "개까지 추가합니다.");
        }
        Set<LocalDate> days = new HashSet<>();
        for (Instant scheduledAt : scheduledAts) {
            assertFuture(scheduledAt, now);
            if (!days.add(localDate(scheduledAt))) {
                throw new BusinessException(ErrorCode.INVALID_INPUT, "같은 날에 회차를 두 번 넣을 수 없습니다.");
            }
        }
        LocalDate first = days.stream().min(LocalDate::compareTo).orElseThrow();
        LocalDate last = days.stream().max(LocalDate::compareTo).orElseThrow();
        if (last.isAfter(first.plusYears(MAX_SPAN_YEARS))) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "반복은 시작일부터 " + MAX_SPAN_YEARS + "년 안에서만 만듭니다.");
        }
        for (LocalDate day : days) {
            assertDayFree(day, null);
        }
    }

    /** 회차 하나를 옮길 때 — 자기 자신을 뺀 다른 회차와 같은 날이면 막는다 (결정 11). */
    public void checkReschedule(StudyMeeting target, Instant scheduledAt) {
        LocalDate day = localDate(scheduledAt);
        assertDayFree(day, target);
    }

    /**
     * 고른 회차들을 한꺼번에 지울 수 있는지 — 하나라도 막히면 전부 거절한다 (결정 13). 시작한 회차는 출석이 있어 지우지 않는다. 시작한 회차가 여럿이면 번호를 모두
     * 적어 화면이 어느 줄인지 알린다. {@code targets} 는 이 일정의 회차여야 한다.
     */
    public void checkDelete(Collection<StudyMeeting> targets, Instant now) {
        Map<StudyMeeting, Integer> numbers = numbersByMeeting();
        List<Integer> started =
                targets.stream().filter(m -> m.isStarted(now)).map(numbers::get).sorted().toList();
        if (!started.isEmpty()) {
            throw new BusinessException(
                    ErrorCode.MEETING_ALREADY_STARTED,
                    started.stream().map(n -> n + "회차").collect(Collectors.joining(", "))
                            + "는 이미 시작해 지울 수 없습니다.");
        }
    }

    // 저장 전 회차(ID 없음)도 셀 수 있게 객체로 짝짓는다
    private Map<StudyMeeting, Integer> numbersByMeeting() {
        Map<StudyMeeting, Integer> numbers = new java.util.IdentityHashMap<>();
        int next = 1;
        for (StudyMeeting meeting : meetings) {
            numbers.put(meeting, next++);
        }
        return numbers;
    }

    /**
     * 회차 번호 — 저장하지 않고 센다. 정규 회차는 예정 시각 오름차순으로 1부터. {@code meetings} 는 예정 시각 오름차순이어야 한다.
     *
     * <p>킥오프 회차(번호 0)는 별도로 처리한다 — 킥오프 반의 회차는 이 목록에 포함하지 않는다.
     *
     * @return 회차 ID → 번호
     */
    public static Map<Long, Integer> numbersOf(List<StudyMeeting> meetings) {
        Map<Long, Integer> numbers = new HashMap<>();
        int next = 1;
        for (StudyMeeting meeting : meetings) {
            numbers.put(meeting.getId(), next++);
        }
        return numbers;
    }

    /**
     * 저장 정밀도(초)로 자른다. 운영 컬럼은 소수초 없는 DATETIME 이라 MySQL 이 반올림한다 — 자정 0.9초 전 회차가 다음 날로 저장되어, 검증한 날짜와
     * 저장된 날짜가 달라진다. 검증과 저장이 같은 값을 쓰게 한다.
     */
    static Instant storable(Instant instant) {
        return instant.truncatedTo(ChronoUnit.SECONDS);
    }

    static void assertFuture(Instant scheduledAt, Instant now) {
        if (!storable(scheduledAt).isAfter(now)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "지난 시각에는 회차를 잡을 수 없습니다.");
        }
    }

    private void assertDayFree(LocalDate day, StudyMeeting except) {
        for (StudyMeeting meeting : meetings) {
            if (meeting != except && localDate(meeting.getScheduledAt()).equals(day)) {
                throw new BusinessException(
                        ErrorCode.MEETING_DATE_CONFLICT, day + " 에 이미 회차가 있습니다.");
            }
        }
    }

    private LocalDate localDate(Instant instant) {
        return storable(instant).atZone(zone).toLocalDate();
    }
}

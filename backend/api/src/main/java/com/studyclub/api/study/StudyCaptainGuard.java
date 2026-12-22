package com.studyclub.api.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * 권한 판정을 한곳에서 한다. 정책은 POL-0001(역할과 권한) — 층이 둘이다.
 *
 * <ul>
 *   <li><b>캡틴</b>({@code ACCOUNT.SYSTEM_ROLE=ADMIN}) — 사이트 전체 권한. 백오피스는 캡틴만 들어간다
 *   <li><b>네비게이터</b>({@code STUDY_PARTICIPANT.PARTICIPANT_ROLE=LEADER}) — 맡은 스터디에 한정
 * </ul>
 *
 * <p>그래서 같은 기능이라도 <b>어느 화면에서 부르느냐</b>에 따라 판정이 다르다. 사용자 사이트에서는 네비게이터도 자기 스터디를 고칠 수 있지만, 백오피스
 * 경로({@code /api/admin})는 캡틴만 통과한다.
 */
@Component
public class StudyCaptainGuard {

    private static final List<ParticipantRole> NAVIGATOR_ROLES = List.of(ParticipantRole.LEADER);

    /**
     * 분반의 활성 명부. 공지 받는 사람 · 발표자 후보 · 새 회차의 출석 행처럼 앞으로의 일에 끼는 사람을 고를 때 쓴다. 완료(COMPLETED)는 끝난 스터디에만
     * 있어 넣지 않는다.
     */
    public static final List<ParticipantStatus> ROSTER_STATUSES = List.of(ParticipantStatus.ACTIVE);

    /** 그 스터디를 보는 참여자 — 참여 중단 · 탈퇴만 뺀다. 완료한 사람도 끝난 스터디의 일정 · 출석부 · 회고 · 자료 링크를 계속 본다. */
    public static final List<ParticipantStatus> VIEWER_STATUSES =
            List.of(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);

    /**
     * 네비게이터 권한을 주는 명부 행 — 완료한 네비게이터도 끝난 스터디의 출석 · 규칙을 고친다. 회차는 끝난 스터디라
     * 막힌다(Study.assertMeetingsChangeable).
     */
    public static final List<ParticipantStatus> NAVIGATOR_STATUSES =
            List.of(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);

    private final AccountRepository accountRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyGroupRepository studyGroupRepository;

    public StudyCaptainGuard(
            AccountRepository accountRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyGroupRepository studyGroupRepository) {
        this.accountRepository = accountRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyGroupRepository = studyGroupRepository;
    }

    /** 백오피스 전용 — 캡틴(ADMIN)만. 네비게이터는 통과하지 못한다. */
    public void assertCaptain(Long accountId, String message) {
        if (account(accountId).getSystemRole() != SystemRole.ADMIN) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
    }

    /** 사용자 사이트 — 캡틴이거나 그 스터디의 네비게이터. */
    public void assertCaptainOrNavigator(Long accountId, Long studyId, String message) {
        if (account(accountId).getSystemRole() == SystemRole.ADMIN) {
            return;
        }
        if (!isNavigatorOfStudy(accountId, studyId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
    }

    /**
     * 출석 등 authz-guards 분반 단위 가드 — 캡틴이거나 <b>그 분반</b> 네비게이터(LEADER). 분반이 스터디에 속하는지 먼저 확인하고, 타 분반
     * 네비게이터는 막는다.
     */
    public void assertCaptainOrNavigatorOfGroup(
            Long accountId, Long studyId, Long studyGroupId, String message) {
        StudyGroup group =
                studyGroupRepository
                        .findById(studyGroupId)
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.NOT_FOUND, "분반을 찾을 수 없습니다."));
        if (!studyId.equals(group.getStudyId())) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "studyGroupId가 이 스터디에 속하지 않습니다.");
        }
        if (account(accountId).getSystemRole() == SystemRole.ADMIN) {
            return;
        }
        if (!isNavigatorOfGroup(accountId, studyGroupId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
    }

    /**
     * 출석부에서 참여 중단 — <b>담당 캡틴</b>({@code STUDY.OWNER_CAPTAIN_ID}, NULL 이면 캡틴 누구나)이거나 <b>그 분반의
     * 네비게이터</b>({@link #NAVIGATOR_STATUSES}). 크루로 참여한 다른 캡틴은 막는다 — 출석 쓰기 가드({@link
     * #assertCaptainOrNavigatorOfGroup})는 ADMIN 이면 누구나 통과시키므로 쓰지 않는다
     * (specs/study-participant/spec.md 권한).
     *
     * @return 담당 캡틴이면 true, 네비게이터면 false — 네비게이터는 같은 분반의 행만 중단할 수 있다
     */
    public boolean assertCanWithdrawInGroup(
            Long accountId, Long ownerCaptainId, Long studyGroupId, String message) {
        if (isOwnerCaptain(accountId, account(accountId), ownerCaptainId)) {
            return true;
        }
        boolean navigator =
                studyParticipantRepository
                        .findByStudyGroupIdAndAccountId(studyGroupId, accountId)
                        .filter(p -> p.getParticipantRole() == ParticipantRole.LEADER)
                        .filter(p -> NAVIGATOR_STATUSES.contains(p.getStatus()))
                        .isPresent();
        if (!navigator) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
        return false;
    }

    /**
     * 백오피스 출석부에서 참여 중단 — <b>담당 캡틴</b>({@code STUDY.OWNER_CAPTAIN_ID}, NULL 이면 캡틴 누구나)만. 백오피스는 캡틴만
     * 들어오지만, 담당이 아닌 캡틴은 출석만 고친다 (specs/study-participant/spec.md 권한, 2026-10-23 기획 결정).
     */
    public void assertOwnerCaptain(Long accountId, Long ownerCaptainId, String message) {
        if (!isOwnerCaptain(accountId, account(accountId), ownerCaptainId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
    }

    private static boolean isOwnerCaptain(Long accountId, Account caller, Long ownerCaptainId) {
        return ownerCaptainId == null
                ? caller.getSystemRole() == SystemRole.ADMIN
                : accountId.equals(ownerCaptainId);
    }

    /**
     * 사용자 사이트 「스터디 일정」 고치기 — <b>그 스터디의 담당 캡틴</b>({@code STUDY.OWNER_CAPTAIN_ID})이거나 그 분반
     * 네비게이터(LEADER). 다른 ADMIN 은 여기서 특별 대우하지 않는다 — 참여했으면 크루다. 운영자 전체 관리는 백오피스 몫
     * (specs/study-meeting/spec.md 결정 3).
     */
    public boolean canEditGroup(Long accountId, Long ownerCaptainId, Long studyGroupId) {
        account(accountId);
        return accountId.equals(ownerCaptainId) || isNavigatorOfGroup(accountId, studyGroupId);
    }

    public void assertCanEditGroup(
            Long accountId, Long ownerCaptainId, Long studyGroupId, String message) {
        if (!canEditGroup(accountId, ownerCaptainId, studyGroupId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
    }

    /**
     * 「스터디 일정」 보기 — 고칠 수 있는 사람이거나 <b>그 스터디</b>의 참여자({@link #VIEWER_STATUSES}). 크루 · 네비게이터도 캡틴처럼 같은
     * 스터디의 다른 반을 본다 — 보기만 하고 고치기는 {@link #canEditGroup} 그대로다. 참여를 중단한 사람은 들어오지 못한다. 분반이 이 스터디 소속인지는
     * 부르는 쪽이 먼저 확인한다.
     *
     * @return 고칠 수 있으면 true
     */
    public boolean assertCanViewGroup(
            Long accountId, Long ownerCaptainId, Long studyId, Long studyGroupId, String message) {
        if (canEditGroup(accountId, ownerCaptainId, studyGroupId)) {
            return true;
        }
        if (!isViewerOfStudy(accountId, studyId)) {
            throw new BusinessException(ErrorCode.FORBIDDEN, message);
        }
        return false;
    }

    /**
     * 분반 출석부 보기 — 위 {@link #assertCaptainOrNavigatorOfGroup} 에 더해 <b>그 분반의 참여자</b>({@link
     * #VIEWER_STATUSES})도 본다. 크루는 내 분반 전원의 출석을 보기만 한다 (specs/study-meeting/spec.md 구현 메모). 다른 분반은
     * 403.
     */
    public void assertCaptainNavigatorOrMemberOfGroup(
            Long accountId, Long studyId, Long studyGroupId, String message) {
        boolean member =
                accountId != null
                        && studyParticipantRepository
                                .findByStudyGroupIdAndAccountId(studyGroupId, accountId)
                                .filter(p -> VIEWER_STATUSES.contains(p.getStatus()))
                                .filter(p -> studyId.equals(p.getStudyId()))
                                .isPresent();
        if (member) {
            return;
        }
        assertCaptainOrNavigatorOfGroup(accountId, studyId, studyGroupId, message);
    }

    /**
     * 출석부 보기 — 캡틴 · 그 분반 네비게이터에 더해 <b>그 스터디</b>의 참여자({@link #VIEWER_STATUSES})도 본다. 크루 · 네비게이터는 같은
     * 스터디의 다른 반 출석도 보기만 한다. 다른 스터디의 분반이면 400.
     */
    public void assertCaptainNavigatorOrMemberOfStudy(
            Long accountId, Long studyId, Long studyGroupId, String message) {
        if (!canViewAttendanceAsParticipant(accountId, studyId, studyGroupId)) {
            assertCaptainOrNavigatorOfGroup(accountId, studyId, studyGroupId, message);
        }
    }

    /** 개인 출결 알림은 참여자 본인의 열람 권한만 본다. 캡틴의 운영 권한은 포함하지 않는다. */
    public boolean canViewAttendanceAsParticipant(Long accountId, Long studyId, Long studyGroupId) {
        return accountId != null
                && studyId != null
                && studyGroupId != null
                && studyGroupRepository
                        .findById(studyGroupId)
                        .filter(group -> studyId.equals(group.getStudyId()))
                        .isPresent()
                && isViewerOfStudy(accountId, studyId);
    }

    /** 예외 대신 참·거짓 — 비공개 스터디를 권한 없는 사람에게 404 로 숨길 때 쓴다. 비로그인·없는 계정은 {@code false}. */
    public boolean isCaptainOrNavigator(Long accountId, Long studyId) {
        if (accountId == null) {
            return false;
        }
        return accountRepository
                .findById(accountId)
                .map(
                        account ->
                                account.getSystemRole() == SystemRole.ADMIN
                                        || isNavigatorOfStudy(accountId, studyId))
                .orElse(false);
    }

    /*
     * 네비게이터 권한은 NAVIGATOR_STATUSES 인 명부 행의 LEADER 에만 준다. 백오피스에서 담당 캡틴이 네비게이터를 중단시키면 그 행은
     * WITHDRAWN · LEADER 로 남는다 — 역할을 MEMBER 로 내리지 않는 것은 중단 직전 역할을 withdrawn 이벤트가 실어야 하기 때문이다 (DSC-06
     * 네비게이터 role 회수). 그래서 역할만 보지 않고 상태도 본다.
     */
    private boolean isNavigatorOfStudy(Long accountId, Long studyId) {
        return studyParticipantRepository
                .existsByStudyIdAndAccountIdAndParticipantRoleInAndStatusIn(
                        studyId, accountId, NAVIGATOR_ROLES, NAVIGATOR_STATUSES);
    }

    private boolean isViewerOfStudy(Long accountId, Long studyId) {
        return studyParticipantRepository.existsByStudyIdAndAccountIdAndStatusIn(
                studyId, accountId, VIEWER_STATUSES);
    }

    private boolean isNavigatorOfGroup(Long accountId, Long studyGroupId) {
        return studyParticipantRepository
                .existsByStudyGroupIdAndAccountIdAndParticipantRoleInAndStatusIn(
                        studyGroupId, accountId, NAVIGATOR_ROLES, NAVIGATOR_STATUSES);
    }

    /**
     * 디스코드 채널·자료실 링크를 볼 수 있는지 — 캡틴이거나, 참여 중단이 아닌 참여자. 네비게이터도 명부 행이라 참여 상태로 함께 걸러진다 — 하차한 네비게이터는 못
     * 본다. 링크가 곧 입장권이라 공개 상세에서도 이 사람들에게만 채운다 (share/2026-09-30-study-detail-private-urls.md). 비로그인은
     * {@code false}.
     */
    public boolean canSeePrivateLinks(Long accountId, Long studyId) {
        if (accountId == null) {
            return false;
        }
        return studyParticipantRepository.existsByStudyIdAndAccountIdAndStatusIn(
                        studyId, accountId, VIEWER_STATUSES)
                || accountRepository
                        .findById(accountId)
                        .map(account -> account.getSystemRole() == SystemRole.ADMIN)
                        .orElse(false);
    }

    private Account account(Long accountId) {
        if (accountId == null) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        return accountRepository
                .findById(accountId)
                .orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
    }
}

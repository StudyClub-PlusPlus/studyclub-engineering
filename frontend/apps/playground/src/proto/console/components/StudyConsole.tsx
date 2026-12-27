'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';

import { ApplicationFormTab } from '@console/components/ApplicationFormTab';
import { AttendanceTab } from '@console/components/AttendanceTab';
import { ClassPicker } from '@console/components/ClassPicker';
import { ClassScheduleDialog } from '@console/components/ClassScheduleDialog';
import { ClubStudyAttendance, useClubCohort } from '@console/components/ClubBookSection';
import { CrewTab } from '@console/components/CrewTab';
import { LIFECYCLE_LABEL, LIFECYCLE_TONE } from '@console/components/lifecycle';
import { NextCohortDialog } from '@console/components/NextCohortDialog';
import { PublishFullWarning } from '@console/components/PublishFullWarning';
import { ResultsTab } from '@console/components/ResultsTab';
import { StudyCreateDialog } from '@console/components/StudyCreateDialog';
import { StudyInfoTab } from '@console/components/StudyInfoTab';
import { classView, FIRST_CLASS, type ClassView } from '@console/lib/class-view';
import { classTime, hasSchedule, type StudyClass } from '@console/lib/classes';
import { CLUB_MONTHS, clubRoster } from '@console/lib/club-seed';
import { clubAverageRate, clubOfStudy } from '@console/lib/clubs';
import { tx } from '@console/lib/l10n';
import { useStudiesListHref } from '@console/lib/list-return';
import { type ScheduleRule } from '@console/lib/schedule';
import { seedClasses } from '@console/lib/seed-classes';
import { studyOwnerCaptain } from '@console/lib/users';
import { RetroBoard } from '@core/components/MeetingRetro';
import { NotificationReadReceipt } from '@core/components/NotificationsProvider';
import { ScheduleManager } from '@core/components/ScheduleManager';
import { StudyInfoCard } from '@core/components/StudyInfoCard';
import { discordUrl, driveUrl } from '@core/lib/joined';
import { isKickoff, wallParts, zonedInstant, type ProtoMeeting } from '@core/lib/meetings';
import { dropPresenters } from '@core/lib/schedule-source';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import { getStudyCrew } from '@studyclub/mock';
import { type AttendanceStatus, type Crew, type Study } from '@studyclub/types';
import { Badge, Button, DatePicker, Input, Modal, Tabs } from '@studyclub/ui';
import {
  attendancePoint,
  attendanceRate,
  applyFormUrl,
  lifecycleState,
  publishState,
  recruitmentTimeZones,
  toISODate,
} from '@studyclub/utils';
import { ArrowLeft, ArrowRight, CalendarPlus, Lock, Plus } from 'lucide-react';

import { canCopyStudy, isReusedDraft, reusedDraftVisibility } from '../lib/reused-drafts';
import { useAnnotate } from '@/proto/annotate';
import { recruitState, recruitmentDeadlineLabel, recruitmentDaysLeft } from '@/proto/lib/recruitment-deadline';
import { useRecruitmentStudies } from '@/proto/lib/recruitment-zone-store';
import { kindRules } from '@/proto/lib/study-kind';
import { useRecruitmentClock } from '@/proto/lib/use-recruitment-clock';

/**
 * 스터디 운영 콘솔.
 *
 * 한 스터디를 놓고 캡틴이 하는 일은 여섯이라 탭도 여섯이다:
 * **정보**(무엇을 알리는가) · **신청 폼**(어떻게 물어보는가) · **신청 결과**(뭐라고 답했는가) ·
 * **신청자**(누가 들어오고 어느 반인가) · **일정**(반마다 언제 모이는가) · **출석**(누가 나오는가).
 *
 * 반은 신청자 탭에서 제목으로 만들고, 그 반이 언제 모이는지는 일정 탭에서 정한다 — 정하면 회차가 깔린다.
 *
 * 상태는 이 컴포넌트가 들고 있다 — 반 배정이 출석부 명단을 바꾸므로 탭마다 따로 두면 어긋난다.
 * 일정·출석은 반을 하나 골라 보고, 두 탭이 고른 반을 함께 쓴다 — 일정에서 고친 회차가 곧 출석부의 열이다.
 * 일정 표는 사용자 사이트 스터디 일정과 같은 것을 쓴다. 처음부터 있던 반은 사용자 사이트의 그 분반과 같은 회차다.
 * TODO(api): 반 편성·출석 체크는 화면 상태로만 처리. 저장 API 연결 필요.
 */

const TABS = [
  { key: 'info', label: '정보' },
  { key: 'form', label: '신청 폼' },
  { key: 'results', label: '신청 결과' },
  { key: 'crew', label: '신청자' },
  { key: 'schedule', label: '일정' },
  { key: 'attendance', label: '출석' },
  // 사용자 사이트 스터디 일정의 탭(일정 · 출석 · 회고)은 백오피스에도 둔다 — 네비게이터가 보는 화면은 캡틴도 본다
  { key: 'retro', label: '회고' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

/** 저장하지 않은 고침을 들고 있을 수 있는 탭. */
type DirtyTab = 'crew' | 'schedule' | 'attendance' | 'form';

type LeaveIntent = { kind: 'tab'; tab: TabKey } | { kind: 'href'; href: string } | { kind: 'class'; id: string };

const LEAVE_COPY: Record<DirtyTab, string> = {
  form: '신청 폼을 등록하지 않으면 스터디 모집을 시작할 수 없습니다.',
  crew: '저장을 누르지 않으면 고친 반 · 역할이 사라집니다. 나가기 전에 저장하세요.',
  schedule: '저장을 누르지 않으면 고친 일정·규칙이 사라집니다. 나가기 전에 저장해 주세요.',
  attendance: '저장을 누르지 않으면 고친 출석이 사라집니다. 나가기 전에 저장하세요.',
};

type AttendanceBook = Record<string, Record<string, AttendanceStatus>>;

const NO_BOOK: AttendanceBook = {};

/** 한 권의 출석(크루 → 회차 → 상태)을 반별로 나눈다. 크루는 지금 속한 반으로 간다. */
function splitBook(book: AttendanceBook, assign: Record<string, string>): Record<string, AttendanceBook> {
  const out: Record<string, AttendanceBook> = {};
  for (const [crewId, row] of Object.entries(book)) {
    const cls = assign[crewId];
    if (!cls) continue;
    (out[cls] ??= {})[crewId] = row;
  }
  return out;
}

export function StudyConsole({
  study,
  onSave,
}: {
  study: Study;
  /** 화면에서 등록한 스터디만 — 고친 값을 탭 저장분에 남긴다. */
  onSave?: (patch: Partial<Study>) => void;
}) {
  const router = useRouter();
  // 방금 등록한 스터디에는 신청자가 없다 — 데모 명단을 만들지 않는다
  const initial = useMemo(
    () =>
      isReusedDraft(study)
        ? { capacity: study.recruitment?.capacity ?? 0, crew: [], meetings: [], attendance: {} }
        : getStudyCrew(study),
    [study],
  );
  // 모집 지역 — 정보 탭에서 고친 값이 있으면 그 값. 반 편성안의 반 시간대 후보가 된다
  const [recruitStudy] = useRecruitmentStudies(useMemo(() => [study], [study]));
  // 반 (ERD STUDY_CLASS). 회차·출석은 반에 붙는다 — 반이 다르면 모이는 날이 다르다.
  // 프로토는 이미 회차가 있는 스터디를 여므로, 그 회차가 반 하나를 기본으로 둔다. 분반 mock 이 있으면 그 반들도.
  const seed = useMemo(() => seedClasses(study, initial, FIRST_CLASS), [study, initial]);
  const [crew] = useState<Crew[]>(initial.crew);
  // 출석은 반마다 따로 든다 — 출석 탭은 반 칩으로 고른 반의 출석부를 띄우고 그 반만 저장한다.
  const [books, setBooks] = useState<Record<string, AttendanceBook>>(() => splitBook(seed.attendance, seed.assign));
  // 회차는 진행 일정 규칙이 만든다. 규칙이 바뀌면 오늘 이후 회차만 다시 깔린다 — 찍은 출석은 남는다.
  const [classes, setClasses] = useState<StudyClass[]>(seed.classes);
  const [classId, setClassId] = useState(FIRST_CLASS);
  // 반 일정을 정할 때 깔리는 회차. 일정 탭에서 더하고 고치고 지운 것은 이 위에 얹힌다.
  const [meetings, setMeetings] = useState<Record<string, typeof initial.meetings>>(seed.meetings);
  // 크루가 어느 반에 속하는가. 반 이동은 이 값을 바꾼다.
  const [assign, setAssign] = useState<Record<string, string>>(seed.assign);
  // 이 스터디를 맡은 크루. 역할은 스터디마다 따로 서므로 전역 역할 값과 섞지 않는다.
  // TODO(api): STUDY_PARTICIPANT 에 담당 표시가 필요하다. 지금은 화면 상태로만 둔다.
  const [navigators, setNavigators] = useState<string[]>([]);
  // 담당 캡틴 — 스터디당 한 명. 처음 값은 만든 캡틴이다. 명부와 따로 선다 (STUDY.OWNER_CAPTAIN_ID)
  const [ownerCaptainId, setOwnerCaptainId] = useState<string>(() => studyOwnerCaptain(study).id);
  // 참여 중단한 크루 — 출석부에서 고른다. 하차 · 제명을 가르지 않고, 되돌리지 않는다 (사용자 사이트와 같다).
  // TODO(api): STUDY_PARTICIPANT.STATUS = WITHDRAWN · LEFT_AT
  const [left, setLeft] = useState<Record<string, { at: string }>>({});
  // 출석부 회차 머리도 백오피스 공통 헤더의 시간대로 표시한다.
  const zone = useDisplayTimeZone();
  // 일정 탭의 「스터디 시간 정하기 · 수정」 창
  const [ruleOpen, setRuleOpen] = useState(false);

  const [tab, setTab] = useState<TabKey>('info');
  // 종류마다 다른 것(탭 · 반 · 출석률 설명 · 다음 기수)은 한 표에서 읽는다 — 화면에서 종류를 직접 가르지 않는다
  const rules = kindRules(study);
  const tabs = TABS.filter((t) => !rules.hiddenTabs.includes(t.key));
  // 클럽 기수면 출석은 날짜별 출석부(구글 시트를 대신한다) — 위 숫자 칸 · 출석 탭 · 다음 달 기수 창이 같은 시트를 본다
  const club = clubOfStudy(study);
  const [clubSheet] = useClubCohort(club);
  // 정보 탭에서 종료일을 당기면 「다음 달 기수 만들기」가 그 날짜로 계산한다
  const [endAt, setEndAt] = useState(() => toISODate(study.endAt) ?? undefined);
  const clubStats = useMemo(
    () =>
      club && {
        rate: clubAverageRate(clubSheet.book),
        attendees: clubSheet.members.filter((m) => !m.leftOn).length,
      },
    [club, clubSheet.book, clubSheet.members],
  );
  const [nextOpen, setNextOpen] = useState(false);
  // 프로토 — 다음 달 기수를 만들었으면 버튼을 닫는다. TODO(api): 같은 프로그램에 다음 달 기수가 있는지 서버 값으로
  const [nextMade, setNextMade] = useState(false);
  // 회고 탭에서 고른 회차 — 없으면 가장 최근에 끝난 회차
  const [retroMeetingId, setRetroMeetingId] = useState<string | undefined>();
  const [crewDirty, setCrewDirty] = useState(false);
  // 반별 출석부 중 하나라도 저장 전 고침이 있으면 출석 탭이 「고친 것 있음」
  const [dirtyBooks, setDirtyBooks] = useState<Record<string, boolean>>({});
  const [tableDirty, setTableDirty] = useState(false);
  const [rulesDirty, setRulesDirty] = useState(false);
  // 일정 탭은 고칠 곳이 둘이다 — 일정 표와 반 규칙. 어느 쪽이든 저장 전이면 나가기 전에 묻는다.
  const scheduleDirty = tableDirty || rulesDirty;
  const [leave, setLeave] = useState<LeaveIntent | null>(null);
  const [reuseOpen, setReuseOpen] = useState(false);
  /** 출석 탭의 「회차 추가」로 넘어왔으면 일정 탭에서 회차 추가 창을 바로 연다. */
  const [addOnOpen, setAddOnOpen] = useState(false);

  // 스토리 칩을 고르면 그 Story 의 요소가 **보이는 탭**으로 옮겨 준다.
  // 「참석자 목록」을 골랐는데 정보 탭이 떠 있으면 명단 번호가 화면에 없어 대조할 수가 없다.
  const { spec, on } = useAnnotate();
  const storyTab: Partial<Record<string, TabKey>> = {
    attendee: 'crew',
    crew: 'crew',
    class: 'crew',
    schedule: 'schedule',
    attendance: 'attendance',
    edit: 'info',
    form: 'form',
    results: 'results',
  };
  const wanted = spec?.scope ? storyTab[spec.scope] : undefined;
  useEffect(() => {
    if (on && wanted) setTab(wanted);
  }, [on, wanted]);

  // 사용자 사이트의 「백오피스 출석부」 버튼이 `?tab=attendance` 로 연다 — 들어와서 탭을 다시 찾게 하지 않는다.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('tab');
    if (q && tabs.some((t) => t.key === q)) setTab(q as TabKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 처음 들어올 때 한 번만

  const active = crew;
  // 신청자 탭 명단 — 클럽 기수는 이번 기수 시트에서 참여 중인 멤버라, 위 카드 「참석자」와 같은 수가 된다
  const roster = useMemo(() => (club ? clubRoster(clubSheet.members, crew) : crew), [club, clubSheet.members, crew]);
  // 위 카드의 출석률 — 모든 반의 분자 · 분모를 합친다(반별 평균을 다시 평균하지 않는다).
  // 출석 탭과 같은 규칙: 휴가 · 킥오프 · 중단 뒤 회차는 뺀다. 프로토는 목 데이터로 셈하고, 실제는 서버 값을 그린다.
  const studyRate = useMemo(() => {
    // 클럽 기수는 날짜별 출석부 하나 — 같은 산식(가중평균)으로 이번 기수를 센다
    if (clubStats) return clubStats.rate;
    let score = 0;
    let total = 0;
    for (const cls of classes) {
      const v = classView({
        study,
        cls,
        base: meetings[cls.id] ?? [],
        crew: active.filter((c) => assign[c.id] === cls.id),
        navigators,
        left,
      });
      if (!v) continue;
      for (const c of v.crew) {
        const gone = new Set(
          v.meetings.filter((m) => c.left && `${m.date}T${m.time ?? v.group.startAt}` > c.left.at).map((m) => m.id),
        );
        for (const [mid, s] of Object.entries(books[cls.id]?.[c.id] ?? {})) {
          if (s === 'excused' || v.book.notCounted?.has(mid) || gone.has(mid)) continue;
          score += attendancePoint(s);
          total += 1;
        }
      }
    }
    return total === 0 ? undefined : Math.round((score / total) * 100);
  }, [clubStats, classes, study, meetings, active, assign, navigators, left, books]);
  useRecruitmentClock([study]);
  // 복제는 종류 표가 허락하고(스터디만) 끝난 스터디일 때
  const reusable = rules.reusable && canCopyStudy(study);
  // 캡틴의 즉시 마감 · 추가 모집 — 마감일 · 정원 자동 판정 위에 얹는다 (ST-049). 프로토라 화면 안에서만 바뀐다
  const [recruitOverride, setRecruitOverride] = useState<{ open: boolean; deadline?: string } | null>(null);
  const [recruitDialog, setRecruitDialog] = useState<'close' | 'reopen' | null>(null);
  const [reopenDeadline, setReopenDeadline] = useState('');
  const [reopenCapacity, setReopenCapacity] = useState('');
  const open = recruitOverride ? recruitOverride.open : recruitState(study) === 'apply';
  const deadline = recruitOverride?.deadline ?? recruitmentDeadlineLabel(study, zone);
  const dday = recruitOverride ? undefined : recruitmentDaysLeft(study, zone);
  // 목록에 걸어 둔 필터 · 정렬 · 페이지로 돌아간다
  const listHref = useStudiesListHref();
  // 사이트 공개 — 화면 상태로만 바꾼다(새로고침하면 되돌아간다). 목록 「스터디 공개」 칸과 같은 규칙 · 같은 확인 팝업
  const [published, setPublished] = useState(() => publishState(study) !== 'draft');
  const [publishConfirm, setPublishConfirm] = useState<boolean | null>(null);
  // 검토용 `?seats=full` — 목 명단은 늘 정원보다 적어, 정원이 찬 채 공개하는 상태를 이 값으로 본다
  const [forceFull, setForceFull] = useState(false);
  useEffect(() => {
    setForceFull(new URLSearchParams(window.location.search).get('seats') === 'full');
  }, []);
  const attendees = clubStats?.attendees ?? crew.length;
  // 정원 제한이 없는 스터디는 `?seats=full` 에서 지금 인원을 정원으로 본다
  const capacity = forceFull ? (study.recruitment?.capacity ?? attendees) : study.recruitment?.capacity;
  /** 신청 폼을 저장해 공개를 권하는 중인가. */
  const [afterFormSave, setAfterFormSave] = useState(false);
  // 아직 켜지 않은 스터디는 사이트에 없다 — 헤더에서 그 사실을 알린다.
  const draft = !published;
  // 이어받은 인원이 정원을 채우면 공개하자마자 모집이 마감된다. 막지 않고 알리기만 한다
  const carried = club
    ? (clubStats?.attendees ?? 0)
    : isReusedDraft(study)
      ? (study.stats?.participants ?? 0)
      : crew.filter((c) => !left[c.id]).length;
  const fullOnPublish = Boolean(study.recruitment?.capacity) && carried >= (study.recruitment?.capacity ?? 0);
  // 비공개 스터디가 질문 없는 신청 폼 탭에서 나가면 알린다 — 질문이 없으면 모집을 시작할 수 없다
  const formMissing = tab === 'form' && draft && !study.applicationForm?.some((q) => q.id !== 'discord');
  // 저장 전 고침은 보고 있는 탭에만 있다 — 탭을 옮기거나 반을 바꾸면 사라진다.
  const dirtyTab: DirtyTab | null =
    tab === 'crew' && crewDirty
      ? 'crew'
      : tab === 'schedule' && scheduleDirty
        ? 'schedule'
        : tab === 'attendance' && Object.values(dirtyBooks).some(Boolean)
          ? 'attendance'
          : formMissing
            ? 'form'
            : null;
  useEffect(() => {
    if (!formMissing) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [formMissing]);
  const reasonId = useId();
  const publishBlocked = published
    ? lifecycleState(study) !== 'OPEN' && lifecycleState(study) !== 'DRAFT'
      ? '진행 중이거나 종료된 스터디는 비공개로 돌릴 수 없습니다.'
      : undefined
    : applyFormUrl(study) || study.applicationForm?.length
      ? undefined
      : '신청 폼을 먼저 연결하세요.';

  /** 반을 만들거나 이름을 바꾼다. 회차는 건드리지 않는다 — 회차는 일정 탭에서 일정을 정할 때 깔린다. */
  function saveClass(cls: StudyClass) {
    const isNew = !classes.some((c) => c.id === cls.id);
    setClasses((list) => (isNew ? [...list, cls] : list.map((c) => (c.id === cls.id ? cls : c))));
    if (isNew) setClassId(cls.id);
  }

  /** 반의 스터디 시간(요일 · 시각 · 시간대)을 정하거나 고친다. 회차는 건드리지 않는다 — 회차는 일정 표에서만 만든다. */
  function saveRule(id: string, rule: ScheduleRule, moveUpcoming = false) {
    const previous = classView({
      study,
      cls: classes.find((c) => c.id === id),
      base: meetings[id] ?? [],
      crew: [],
      navigators: [],
    });
    if (previous && (previous.cls.rule.tz !== rule.tz || previous.cls.rule.time !== rule.time)) {
      // 옛 mock 회차에도 UTC를 먼저 확정해, 기준 시간대만 바꿔도 기존 일정이 이동하지 않게 한다.
      for (const meeting of previous.meetings) {
        if (!meeting.scheduledAt)
          previous.source.patch(meeting.id, { scheduledAt: previous.source.startOf(meeting).toISOString() });
      }
    }
    // 「옮기기」면 시작 전 정규 회차를 같은 날짜(옛 시간대 기준)의 새 시각 · 시간대로 옮긴다 — 서버의 moveUpcomingMeetings 와 같다.
    // 킥오프는 스터디 하나의 회차라 반 시각을 따라가지 않는다
    if (previous && moveUpcoming) {
      const now = Date.now();
      for (const meeting of previous.meetings) {
        const start = previous.source.startOf(meeting);
        if (isKickoff(meeting) || start.getTime() <= now) continue;
        const { date } = wallParts(start, previous.cls.rule.tz);
        previous.source.patch(meeting.id, { scheduledAt: zonedInstant(date, rule.time, rule.tz).toISOString() });
      }
    }
    setClasses((list) => list.map((c) => (c.id === id ? { ...c, rule } : c)));
  }

  function removeClass(id: string) {
    setClasses((list) => {
      const next = list.filter((c) => c.id !== id);
      setClassId((cur) => (cur === id ? (next[0]?.id ?? '') : cur));
      return next;
    });
    setMeetings((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  // 고른 반 출석부의 「고친 것 있음」. 출석부는 이 함수가 바뀔 때마다 다시 알리므로 반이 같으면 같은 함수를 넘긴다 —
  // 매번 새 함수면 알림 → 상태 변경 → 새 함수 → 알림이 끝없이 돈다
  const onBookDirty = useCallback(
    (d: boolean) => setDirtyBooks((m) => (m[classId] === d ? m : { ...m, [classId]: d })),
    [classId],
  );

  const view = classView({
    study,
    cls: classes.find((c) => c.id === classId),
    base: meetings[classId] ?? [],
    crew: active.filter((c) => assign[c.id] === classId),
    navigators,
    left,
  });
  // 끝난 스터디 — 실제 앱은 스터디 상세의 phase(CLOSED)로 같은 판정을 받는다 (사용자 사이트 일정 탭과 같다)
  const ended = study.status === 'closed';
  // 회고 탭 — 고른 반의 크루만 쓸 사람으로 본다. 반이 하나면 나누지 않는다(스터디 전체)
  const classCrewKey =
    classes.length > 1
      ? active
          .filter((c) => assign[c.id] === classId)
          .map((c) => c.id)
          .join(',')
      : '';
  const retroMembers = useMemo(() => (classCrewKey ? classCrewKey.split(',') : undefined), [classCrewKey]);

  function requestClass(id: string) {
    if (id === classId) return;
    if (dirtyTab) {
      setLeave({ kind: 'class', id });
      return;
    }
    setClassId(id);
  }

  /** 출석 저장 때 함께 불린다 — 확인 창은 출석부가 띄운다. 중단 시각은 지금, 그 반 시간대 벽시계로. */
  async function withdraw(v: ClassView, ids: string[]) {
    // TODO(api): 출석 저장과 한 요청으로 — POST /api/admin/studies/{id}/attendances 의 withdrawals[]
    await new Promise((r) => setTimeout(r, 200));
    const at = new Date();
    const now = wallParts(at, v.cls.rule.tz);
    // 중단한 뒤에 시작하는 회차의 발표자 칸은 비운다 — 이미 지난 회차의 발표 기록은 남긴다
    dropPresenters(v.source, ids, at);
    setLeft((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, { at: `${now.date}T${now.time}` }])) }));
  }

  /** 칸을 눌러 고친 값을 한 번에 반영한다. 한 칸마다 따로 보내지 않는다. */
  async function saveAttendance(groupId: string, next: AttendanceBook) {
    // TODO(api): POST /api/admin/studies/{id}/attendances — body: { studyGroupId, updates[] }
    await new Promise((r) => setTimeout(r, 400));
    setBooks((prev) => ({ ...prev, [groupId]: next }));
  }

  function requestTab(next: TabKey) {
    if (next === tab) return;
    if (dirtyTab) {
      setLeave({ kind: 'tab', tab: next });
      return;
    }
    setTab(next);
  }

  function confirmLeave() {
    if (!leave) return;
    const intent = leave;
    setLeave(null);
    setDirtyBooks({});
    setCrewDirty(false);
    setTableDirty(false);
    setRulesDirty(false);
    if (intent.kind === 'tab') {
      setTab(intent.tab);
      return;
    }
    if (intent.kind === 'class') {
      setClassId(intent.id);
      return;
    }
    if (/^https?:\/\//.test(intent.href)) {
      window.location.assign(intent.href);
      return;
    }
    router.push(intent.href);
  }

  useEffect(() => {
    if (!dirtyTab) return;

    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.('a[href]');
      if (!(el instanceof HTMLAnchorElement)) return;
      const href = el.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      if (el.target === '_blank' || el.hasAttribute('download')) return;

      const url = new URL(href, window.location.href);
      if (
        url.origin === window.location.origin &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      setLeave({
        kind: 'href',
        href: url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : url.href,
      });
    }

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirtyTab]);

  return (
    <div>
      {tab === 'crew' && <NotificationReadReceipt target={`/console/studies/${study.study_id}?tab=crew`} />}
      <Link
        href={listHref}
        className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary transition-colors hover:text-fg'
      >
        <ArrowLeft size={15} /> 스터디 관리
      </Link>

      {/*
        헤더는 **상태**만 말한다. 날짜 값은 정보 탭이 갖는다.
        같은 값을 두 곳에 두면 어느 쪽이 정본인지 매번 헷갈리고, 고칠 때 한 곳만 고치게 된다.
        헤더가 답할 질문은 둘뿐이다 — 지금 신청을 받는가, 사이트에 보이는가.
      */}
      <header data-anno='attendee:1' className='mt-3 flex flex-wrap items-start justify-between gap-4'>
        <div className='flex min-w-0 flex-wrap items-center gap-2'>
          <h1 data-anno='attendee:1-1' className='min-w-0 type-headline-md'>
            {tx(study.title)}
          </h1>
          <div data-anno='attendee:1-2' className='flex items-center gap-2'>
            {/* 스터디 상태(진행)와 모집 상태는 따로 보인다 — 진행 중이어도 모집중일 수 있다 (ST-049). 미공개는 「작성 중」 하나 */}
            {draft ? (
              <Badge tone='neutral' className='px-2.5 py-1 font-semibold'>
                작성 중
              </Badge>
            ) : (
              <>
                <Badge tone={LIFECYCLE_TONE[lifecycleState(study)]} className='px-2.5 py-1 font-semibold'>
                  {LIFECYCLE_LABEL[lifecycleState(study)]}
                </Badge>
                <span title={deadline}>
                  <Badge tone={open ? 'recruiting' : 'closed'} dot className='px-2.5 py-1 font-semibold'>
                    {/* 마감까지 남은 날은 상태의 일부다 — 날짜를 보려고 탭을 옮기게 하지 않는다 */}
                    {/* 마감일 당일에도 마감 순간 전까지만 신청을 받는다. 운영 화면이라 D-0 으로 적는다 — 「오늘 마감」은 신청을 재촉하는 말이다 */}
                    {open ? (dday === undefined ? '모집중' : `모집중 · D-${dday}`) : '모집 마감'}
                  </Badge>
                </span>
              </>
            )}
          </div>
        </div>
        {/* 오른쪽은 동작만 — 버튼은 가로 1줄로 두고, 잠김 안내는 헤더 아래 안내 바로 모은다 */}
        <div className='ml-auto flex w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto'>
          {/* 토글이 아니라 단추인 이유는 design-system.md §9 Switch */}
          {(draft || lifecycleState(study) === 'OPEN') && (
            <span data-anno='attendee:1-3' className='inline-flex'>
              <Button
                size='sm'
                variant={draft ? 'primary' : 'secondary'}
                aria-disabled={publishBlocked ? true : undefined}
                aria-describedby={publishBlocked ? reasonId : undefined}
                onClick={() => {
                  if (!publishBlocked) setPublishConfirm(draft);
                }}
              >
                {draft ? '사이트 공개' : '비공개 전환'}
              </Button>
            </span>
          )}
          {/* 기수를 잇는 것은 클럽뿐이다 — 스터디는 기수가 1개라 새 공고는 새 프로그램이다 */}
          {reusable && (
            <Button
              data-anno='reuse:1'
              size='sm'
              variant='secondary'
              leadingIcon={<Plus size={14} />}
              onClick={() => setReuseOpen(true)}
            >
              스터디 복제
            </Button>
          )}
          {/* 클럽 기수는 달마다 하나 — 다음 달 기수는 이번 기수를 복사해 만든다 (지금 다음 달 시트를 복사하는 일) */}
          {rules.monthlyCohort && club && (
            <Button
              data-anno='cohort:0'
              size='sm'
              variant='secondary'
              leadingIcon={<Plus size={14} />}
              disabled={nextMade}
              onClick={() => setNextOpen(true)}
            >
              {nextMade ? '다음 달 기수 만듦' : '다음 달 기수 만들기'}
            </Button>
          )}
          {/* 공개했고 끝나지 않았으면 진행 중이어도 모집을 닫거나 다시 연다 */}
          {!draft && (lifecycleState(study) === 'OPEN' || lifecycleState(study) === 'ONGOING') && (
            <Button size='sm' variant='secondary' onClick={() => setRecruitDialog(open ? 'close' : 'reopen')}>
              {open ? '모집 즉시 마감' : '추가 모집 열기'}
            </Button>
          )}
          <Modal
            open={recruitDialog === 'close'}
            onClose={() => setRecruitDialog(null)}
            title='모집 즉시 마감'
            description={tx(study.title)}
            footer={
              <>
                <Button variant='secondary' data-autofocus onClick={() => setRecruitDialog(null)}>
                  취소
                </Button>
                <Button
                  onClick={() => {
                    setRecruitOverride({ open: false });
                    setRecruitDialog(null);
                  }}
                >
                  지금 마감
                </Button>
              </>
            }
          >
            <p className='py-6 text-center type-body-sm text-fg-muted break-keep'>
              사용자 사이트의 신청이 바로 닫히고 모집 마감일이 지금으로 바뀝니다. 다시 받으려면 「추가 모집 열기」를
              누르세요.
            </p>
          </Modal>
          <Modal
            open={recruitDialog === 'reopen'}
            onClose={() => setRecruitDialog(null)}
            title='추가 모집 열기'
            description={tx(study.title)}
            footer={
              <>
                <Button variant='secondary' onClick={() => setRecruitDialog(null)}>
                  취소
                </Button>
                <Button
                  disabled={!reopenDeadline}
                  onClick={() => {
                    setRecruitOverride({ open: true, deadline: reopenDeadline });
                    setRecruitDialog(null);
                  }}
                >
                  모집 열기
                </Button>
              </>
            }
          >
            <div className='flex flex-col gap-4 py-4'>
              <p className='type-body-sm text-fg-muted break-keep'>
                새 모집 회차(2차 모집)를 엽니다. 진행 중이어도 신청을 받고, 신청서와 질문은 지금 것을 그대로 씁니다.
                정원은 이미 참여 중인 크루를 포함한 기수 전체 정원입니다.
              </p>
              <DatePicker
                id='reopen-deadline'
                label='모집 마감일'
                required
                value={reopenDeadline}
                onChange={setReopenDeadline}
                helper='진행 종료일보다 앞이어야 합니다.'
              />
              <Input
                id='reopen-capacity'
                label='정원'
                type='number'
                min={1}
                inputMode='numeric'
                value={reopenCapacity}
                onChange={(e) => setReopenCapacity(e.target.value)}
                helper='비우면 제한 없음. 지금 참여 인원보다 커야 합니다.'
              />
            </div>
          </Modal>
        </div>
      </header>

      {publishBlocked && (
        <div
          role='note'
          aria-label='버튼 사용 조건 안내'
          className='mt-3 flex flex-col gap-1.5 rounded-card border border-border/80 bg-surface-raised px-4 py-2.5 type-label-sm'
        >
          <div className='flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1.5'>
            <div className='flex items-center gap-2 text-fg'>
              <Lock size={13} className='shrink-0 text-brand' aria-hidden='true' />
              <span className='shrink-0 font-semibold text-brand'>사이트 공개</span>
              <span className='text-fg-muted' aria-hidden='true'>
                ·
              </span>
              <span id={reasonId}>{publishBlocked}</span>
            </div>
            {tab !== 'form' && (
              <Button
                size='sm'
                variant='tertiary'
                trailingIcon={<ArrowRight size={13} />}
                onClick={() => requestTab('form')}
                className='!h-7 shrink-0 !bg-brand/10 !px-2.5 !text-brand hover:!bg-brand/15'
              >
                신청 폼 작성하기
              </Button>
            )}
          </div>
        </div>
      )}

      <Modal
        open={publishConfirm !== null}
        onClose={() => {
          setPublishConfirm(null);
          setAfterFormSave(false);
        }}
        title={publishConfirm ? '사이트 공개' : '사이트 비공개'}
        footer={
          <>
            {/* 결정을 묻는 모달 — 안전한 쪽이 기본 포커스를 받는다. Enter 로 실행되면 안 된다 (POL-0008) */}
            <Button
              variant='secondary'
              data-autofocus
              onClick={() => {
                setPublishConfirm(null);
                setAfterFormSave(false);
              }}
            >
              {afterFormSave ? '닫기' : '취소'}
            </Button>
            <Button
              onClick={() => {
                if (publishConfirm !== null) {
                  setPublished(publishConfirm);
                  onSave?.(reusedDraftVisibility(study, publishConfirm));
                }
                setPublishConfirm(null);
                setAfterFormSave(false);
              }}
            >
              {publishConfirm ? '공개' : '비공개로 전환'}
            </Button>
          </>
        }
      >
        <div className='py-6 text-center'>
          <p className='type-label-lg text-fg'>
            {afterFormSave
              ? '신청 폼이 저장되었습니다. 지금 공개할까요?'
              : `‘${tx(study.title)}’ ${publishConfirm ? '스터디를 공개하시겠습니까?' : '스터디를 비공개로 전환하시겠습니까?'}`}
          </p>
          {afterFormSave && fullOnPublish && (
            <p data-anno='form:4-1' role='alert' className='mt-1.5 type-body-sm font-semibold text-warning-fg'>
              정원이 이미 찼습니다. 공개하면 바로 모집 마감됩니다.
            </p>
          )}
          <p className='mt-1.5 type-body-sm text-fg-muted'>
            {publishConfirm
              ? '공개하면 오늘이 모집 시작일이 되고, 스터디 상태가 「시작 전」이 되어 사용자 사이트에 노출됩니다.'
              : '사용자 사이트에서 내려가고 스터디 상태가 「작성 중」으로 돌아갑니다.'}
          </p>
          {publishConfirm && (
            <PublishFullWarning count={forceFull ? (capacity ?? 0) : attendees} capacity={capacity} />
          )}
        </div>
      </Modal>

      {/*
        운영자가 매일 확인하는 숫자 — 탭을 옮겨 다니지 않아도 보이게 위에 둔다 (백오피스와 같다).
        출석률은 모든 반을 합친 하나다. 서버가 출석 탭과 같은 산식으로 계산해 내려준다 — 화면이 따로 셈하지 않는다.
        TODO(api): GET /api/admin/studies/{studyId}/attendances/summary
      */}
      <div data-anno='attendee:1-4' className='mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3'>
        <SummaryStat label='진행 일정' value={study.schedule ? tx(study.schedule) : '미정 · 신청자 조율'} small />
        <SummaryStat
          label='참여 크루'
          value={String(attendees)}
          sub={capacity ? `정원 ${capacity}명` : <Badge tone='neutral'>정원 제한 없음</Badge>}
        />
        <SummaryStat label='출석률' value={studyRate === undefined ? '-' : `${studyRate}%`} sub={rules.rateScope} />
      </div>
      <div data-anno='attendee:2 crew:1 results:1' className='mt-6'>
        <Tabs
          activeKey={tab}
          items={tabs.map((tb) => ({ key: tb.key, label: tb.label }))}
          onChange={(key) => requestTab(key as TabKey)}
        />
      </div>

      <div className='mt-5'>
        {tab === 'crew' && (
          <CrewTab
            crew={roster}
            classes={classes}
            assign={assign}
            onSaveClass={saveClass}
            onSaveRule={saveRule}
            defaultMeetingCount={classes[0] ? (meetings[classes[0].id] ?? []).length : 0}
            onDirtyChange={setCrewDirty}
            grouping={rules.grouping}
            recruitment={recruitmentTimeZones(recruitStudy ?? study)}
            onGoSchedule={() => requestTab('schedule')}
            onRemoveClass={removeClass}
            onAssign={(crewId, id) => setAssign((a) => ({ ...a, [crewId]: id }))}
            navigators={navigators}
            ownerCaptainId={ownerCaptainId}
            onOwnerCaptainChange={setOwnerCaptainId}
            onToggleNavigator={(crewId) =>
              setNavigators((ns) => (ns.includes(crewId) ? ns.filter((n) => n !== crewId) : [...ns, crewId]))
            }
          />
        )}
        {tab === 'schedule' &&
          (view ? (
            <div>
              <ClassPicker classes={classes} classId={classId} onClass={requestClass} anno='schedule:0' />
              {/* 반을 바꾸면 카드와 표를 함께 새로 연다 — 고치던 규칙·줄은 그 반의 것이다. 키는 감싼 쪽 하나에만 둔다 */}
              {/* 킥오프는 스터디 하나의 회차라 반을 막 만들어도 있을 수 있다 — 정규 회차로만 가른다 */}
              {!hasSchedule(view.cls) && view.meetings.every(isKickoff) ? (
                // 신청자 탭에서 제목만으로 만든 반 — 언제 모일지 정해야 회차와 출석부가 생긴다
                <div data-anno='schedule:14' className='card px-6 py-10 text-center'>
                  <p className='type-label-lg text-fg'>아직 이 반의 스터디 시간이 없습니다.</p>
                  <Button
                    size='sm'
                    className='mt-4'
                    leadingIcon={<CalendarPlus size={15} />}
                    onClick={() => setRuleOpen(true)}
                  >
                    스터디 시간 정하기
                  </Button>
                </div>
              ) : (
                <div key={view.cls.id}>
                  {/* 반 정보 카드 — 사용자 사이트 정보 카드와 같은 카드. 규칙은 그 분반과 같은 값이다 */}
                  <StudyInfoCard
                    anno='schedule:13'
                    className='mb-5'
                    time={classTime(view.cls.rule)}
                    // 스터디 시간은 회차를 까는 값이라 일정과 같은 자리에서 고친다
                    onEditTime={() => setRuleOpen(true)}
                    navigator={view.navigatorNames}
                    // 캡틴은 참여 여부와 상관없이 늘 연다 — 운영자가 채널과 자료를 확인하는 자리다
                    discordHref={discordUrl(study)}
                    driveHref={driveUrl(study)}
                    rulesKey={view.key}
                    canEdit
                    onDirtyChange={setRulesDirty}
                  />
                  <ScheduleManager
                    study={study}
                    group={view.group}
                    // 끝난 스터디는 회차를 보기만 한다 — 서버가 회차 쓰기를 409 STUDY_ENDED 로 막는다. 규칙은 위 카드에서 고친다
                    canEdit={!ended}
                    source={view.source}
                    onDirtyChange={setTableDirty}
                    startAdding={addOnOpen}
                    onStartedAdding={() => setAddOnOpen(false)}
                    compact
                  />
                </div>
              )}
              <ClassScheduleDialog
                open={ruleOpen}
                cls={view.cls}
                // 끝난 스터디는 옮기기를 서버가 409 로 막으므로 묻지 않는다
                upcomingCount={
                  ended
                    ? 0
                    : view.meetings.filter((m) => !isKickoff(m) && view.source.startOf(m).getTime() > Date.now()).length
                }
                onClose={() => setRuleOpen(false)}
                onSave={(rule, moveUpcoming) => {
                  saveRule(view.cls.id, rule, moveUpcoming);
                  setRuleOpen(false);
                }}
              />
            </div>
          ) : (
            <div data-anno='schedule:11' className='card px-6 py-10 text-center'>
              <p className='type-label-lg text-fg'>아직 반이 없습니다.</p>
              <Button
                size='sm'
                className='mt-4'
                leadingIcon={<CalendarPlus size={15} />}
                onClick={() => requestTab('crew')}
              >
                반 만들기
              </Button>
            </div>
          ))}
        {tab === 'attendance' && club && (
          <ClubStudyAttendance
            club={club}
            months={CLUB_MONTHS}
            onDirtyChange={(d) => setDirtyBooks((m) => (m.club === d ? m : { ...m, club: d }))}
          />
        )}
        {tab === 'attendance' &&
          !club &&
          (classes.length === 0 ? (
            // 반이 없으면 출석부도 없다 — 안내와 갈 곳은 출석부 컴포넌트가 그린다
            <AttendanceTab
              study={study}
              crew={[]}
              classes={[]}
              classId=''
              onClass={() => {}}
              meetings={[]}
              attendance={NO_BOOK}
              onSave={async () => {}}
              onGoCrew={() => requestTab('crew')}
            />
          ) : (
            // 반 칩으로 한 반씩 본다 — 전체 보기는 두지 않는다. 반마다 회차가 달라 표 하나로 합칠 수 없고,
            // 모든 반을 이어 붙이면 반마다 작업 바가 붙어 어느 바가 어느 표의 것인지 흐려진다 (2026-10-17 기획 결정).
            // 반 칩은 출석부가 그린다(반이 하나면 숨김). 고른 반은 일정 탭과 같은 값이다
            view &&
            (() => {
              // 중단한 사람은 맨 아래로. 누구나 골라 출석을 바꿀 수 있고, 네비게이터는 참여 중단만 못 한다 —
              // 네비게이터를 내보내려면 신청자 탭에서 역할을 크루로 바꾼 뒤 중단한다.
              const rows = view.crew
                .map((c) => ({
                  ...c,
                  left: c.left && { label: '참여 중단', at: c.left.at },
                  manageable: true,
                  withdrawable: c.role !== 'navigator',
                }))
                .sort((a, b) => Number(Boolean(a.left)) - Number(Boolean(b.left)));
              const instantOf = (m: ProtoMeeting) =>
                m.scheduledAt
                  ? new Date(m.scheduledAt)
                  : zonedInstant(m.date, m.time ?? view.group.startAt, view.group.timeZone);
              const cls = view.cls;
              return (
                // 반을 바꾸면 출석부를 새로 연다 — 고치던 칸은 그 반의 것이다
                <AttendanceTab
                  key={cls.id}
                  study={study}
                  crew={rows}
                  classes={classes}
                  classId={cls.id}
                  onClass={requestClass}
                  meetings={view.meetings}
                  attendance={books[cls.id] ?? NO_BOOK}
                  onSave={(next) => saveAttendance(cls.id, next)}
                  onDirtyChange={onBookDirty}
                  onGoCrew={() => requestTab('crew')}
                  onAddMeeting={() => {
                    // 고친 출석이 남아 있으면 먼저 묻는다 — 창은 일정 탭에 바로 들어갈 때만 연다.
                    // 스터디 시간이 없는 반은 회차 추가가 아니라 스터디 시간 정하기 창을 연다.
                    if (!dirtyTab) {
                      if (hasSchedule(cls)) setAddOnOpen(true);
                      else setRuleOpen(true);
                    }
                    requestTab('schedule');
                  }}
                  presentersOf={view.book.presentersOf}
                  notCounted={view.book.notCounted}
                  headOf={view.book.headOf}
                  onWithdraw={(ids) => withdraw(view, ids)}
                  startAt={view.group.startAt}
                  // 제목 줄 — 「출석」 · 「전체 N」. 반 이름은 위 칩, 표시 시간대는 공통 헤더에 둔다.
                  title='출석'
                  instantOf={instantOf}
                  whenOf={(m) => wallParts(instantOf(m as ProtoMeeting), zone)}
                />
              );
            })()
          ))}
        {tab === 'retro' && (
          // 사용자 사이트 회고 탭과 같은 화면 — 캡틴으로 열람만 한다(작성 버튼 없음 · 작성 현황 m/n). 작성은 사용자 사이트에서.
          // TODO(api): 회고는 반의 회차에 붙는다 — 서버는 groupId 로 그 반 회차 · 참여자를 준다. 프로토는 스터디 회차에 그 반 크루만 걸러 본다
          <div>
            {/* 반 칩 — 일정 · 출석 탭과 같은 줄 · 같은 값. 반이 하나면 그리지 않는다 */}
            <ClassPicker classes={classes} classId={classId} onClass={requestClass} anno='retro-lead:3' />
            <RetroBoard
              key={classId}
              study={study}
              role='captain'
              locale='ko'
              meetingId={retroMeetingId}
              onMeetingChange={setRetroMeetingId}
              members={retroMembers}
              readOnly
            />
          </div>
        )}
        {tab === 'form' && (
          <ApplicationFormTab
            study={study}
            club={club ? { rosterLabel: club.rosterQuestion?.label } : undefined}
            onSave={onSave}
            onSaved={() => {
              if (!draft) return;
              setAfterFormSave(true);
              setPublishConfirm(true);
            }}
          />
        )}
        {tab === 'results' && <ResultsTab study={study} crew={crew} club={Boolean(club)} onGoCrew={() => requestTab('crew')} />}
        {tab === 'info' && <StudyInfoTab
            study={study}
            onSave={(patch) => {
              setEndAt(toISODate(patch.endAt) ?? undefined);
              onSave?.(patch);
            }}
          />}
      </div>

      {reusable && <StudyCreateDialog open={reuseOpen} onClose={() => setReuseOpen(false)} reuseOf={study} />}
      {club && (
        <NextCohortDialog
          open={nextOpen}
          onClose={() => setNextOpen(false)}
          sheet={clubSheet}
          endAt={endAt}
          onCreated={() => setNextMade(true)}
          onGoAttendance={() => requestTab('attendance')}
        />
      )}

      <Modal
        open={leave !== null}
        onClose={() => setLeave(null)}
        title={dirtyTab === 'form' ? '신청 폼이 아직 없습니다' : '저장하지 않은 변경이 있습니다'}
        footer={
          <>
            <Button variant='secondary' onClick={confirmLeave}>
              {dirtyTab === 'form' ? '나가기' : '저장하지 않고 나가기'}
            </Button>
            <Button onClick={() => setLeave(null)}>
              {dirtyTab === 'form' ? '신청 폼 작성하기' : '이 화면에 머물기'}
            </Button>
          </>
        }
      >
        <p data-anno='attendance:9 schedule:12' className='type-body-sm text-fg-secondary'>
          {LEAVE_COPY[dirtyTab ?? 'attendance']}
        </p>
      </Modal>
    </div>
  );
}

/** 위 요약 카드 하나 — 백오피스 StudyConsole 의 Stat 과 같은 모양. */
function SummaryStat({
  label,
  value,
  /** 일정처럼 글자로 된 값 — 숫자와 같은 크기로 두면 줄이 넘쳐 카드 높이가 어긋난다 */
  small,
  sub,
}: {
  label: string;
  value: string;
  small?: boolean;
  sub?: ReactNode;
}) {
  return (
    <div className='card px-4 py-3'>
      <p className='type-label-sm text-fg-muted'>{label}</p>
      <p
        className={`mt-0.5 font-semibold text-fg ${small ? 'truncate type-body-sm' : 'tnum type-title-lg'}`}
        title={small ? value : undefined}
      >
        {value}
      </p>
      {sub && <p className='tnum -mt-0.5 type-label-sm text-fg-muted'>{sub}</p>}
    </div>
  );
}

export { attendanceRate };

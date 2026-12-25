import { type Study, type StudyStatus } from '@studyclub/types';
import { CATEGORY_DISPLAY, formattedTimeLabel } from '@studyclub/utils';

import type { ApiStudy, ApiStudyDetail, StudySearch } from './types';

const PHASE_STATUS: Record<ApiStudy['phase'], StudyStatus> = {
  RECRUITING: 'recruiting',
  UPCOMING: 'upcoming',
  ONGOING: 'ongoing',
  CLOSED: 'closed',
};

function l10n(text: string): { ko: string; en: string } {
  return { ko: text, en: text };
}

export function toStudy(api: ApiStudy): Study {
  return {
    id: String(api.studyId),
    study_id: api.studyId,
    format: 'online', // 진행 방식 컬럼은 V30 에서 삭제 — 전부 온라인
    title: l10n(api.title),
    summary: l10n(api.oneLineSummary),
    status: PHASE_STATUS[api.phase],
    kind: api.studyKind === 'CLUB' ? 'club' : 'study',
    program:
      api.programId != null
        ? {
            id: String(api.programId),
            title: l10n(api.title),
            kind: api.studyKind === 'CLUB' ? 'club' : 'study',
          }
        : undefined,
    category: CATEGORY_DISPLAY[api.category] ?? api.category,
    image: api.thumbnailUrl ?? undefined,
    schedule: api.schedule ? l10n(api.schedule) : undefined,
    recruitmentTimeZones: api.recruitmentTimeZones,
    recruitmentTimeZoneLabel: api.recruitmentTimeZoneLabel,
    canApply: api.canApply,
    recruitDeadlineAt: api.recruitDeadlineAt ?? undefined,
    deadlineLabel: api.recruitDeadlineFormatted ? formattedTimeLabel(api.recruitDeadlineFormatted) : undefined,
    deadlineDays: api.recruitDeadlineFormatted?.dDay,
    deadlineReadAt: api.recruitDeadlineFormatted ? Date.now() : undefined,
    displayTimeZone: api.recruitDeadlineFormatted?.displayTimeZone ?? api.startAtFormatted?.displayTimeZone,
    startLocalDate: api.startAtFormatted?.localDate,
    kickoffLocalDate: api.kickoffAtFormatted?.localDate,
    date: api.endAt?.slice(0, 10),
    startAt: api.startAt ?? undefined,
    seats: api.capacity ? { total: api.capacity, taken: api.currentApplicants } : undefined,
    recruitment: {
      status: api.recruitStatus !== 'RECRUITING' ? 'closed' : api.recruitDeadlineAt ? 'open' : 'always',
      deadline: api.recruitDeadlineFormatted?.localDate,
    },
  };
}

/** 화면 조건 → 백엔드 쿼리. enum 은 대문자로 올린다. */
export function studyQuery(search: StudySearch): URLSearchParams {
  // ponytail: 목록 화면이 페이지를 나누지 않아 한 번에 100건까지 받는다. 넘으면 무한 스크롤로 offset 을 쓴다
  const q = new URLSearchParams({ limit: '100' });
  const keyword = search.keyword?.trim();
  if (keyword) q.set('keyword', keyword);
  if (search.status) q.set('status', search.status.toUpperCase());
  if (search.recruitmentZone) q.set('recruitmentZone', search.recruitmentZone);
  if (search.category) q.set('category', search.category);
  return q;
}

const LIFECYCLE_STATUS: Record<ApiStudyDetail['status'], StudyStatus> = {
  DRAFT: 'recruiting',
  OPEN: 'recruiting',
  ONGOING: 'ongoing',
  ENDED: 'closed',
  CLOSED: 'closed',
};

export function toStudyFromDetail(api: ApiStudyDetail): Study {
  return {
    id: String(api.id),
    study_id: api.id,
    format: 'online', // 진행 방식 컬럼은 V30 에서 삭제 — 전부 온라인
    title: l10n(api.title),
    summary: l10n(api.oneLineSummary),
    description: api.description ? l10n(api.description) : undefined,
    status: api.phase ? PHASE_STATUS[api.phase] : LIFECYCLE_STATUS[api.status],
    kind: api.studyKind === 'CLUB' ? 'club' : 'study',
    program: {
      id: String(api.programId),
      title: l10n(api.programTitle),
      kind: api.studyKind === 'CLUB' ? 'club' : 'study',
    },
    category: CATEGORY_DISPLAY[api.category] ?? api.category,
    image: api.thumbnailUrl ?? undefined,
    schedule: api.schedule ? l10n(api.schedule) : undefined,
    recruitmentTimeZones: api.recruitmentTimeZones,
    recruitmentTimeZoneLabel: api.recruitmentTimeZoneLabel,
    canApply: api.canApply,
    recruitDeadlineAt: api.recruitDeadlineAt ?? undefined,
    deadlineLabel: api.recruitDeadlineFormatted ? formattedTimeLabel(api.recruitDeadlineFormatted) : undefined,
    deadlineDays: api.recruitDeadlineFormatted?.dDay,
    deadlineReadAt: api.recruitDeadlineFormatted ? Date.now() : undefined,
    displayTimeZone: api.recruitDeadlineFormatted?.displayTimeZone ?? api.startAtFormatted?.displayTimeZone,
    startLocalDate: api.startAtFormatted?.localDate,
    startAt: api.startAt ?? undefined,
    cohortMonth: api.cohortMonth ?? undefined,
    kickoffLabel: api.kickoffAtFormatted ? formattedTimeLabel(api.kickoffAtFormatted) : undefined,
    discord_url: api.discordChannelUrl ?? undefined,
    driveUrl: api.driveUrl ?? undefined,
    captainNickname: api.captainNickname ?? undefined,
    viewCount: api.viewCount,
    seats:
      api.capacity && api.currentApplicants !== undefined
        ? { total: api.capacity, taken: api.currentApplicants }
        : undefined,
    recruitment: {
      status: api.recruitStatus !== 'RECRUITING' ? 'closed' : api.recruitDeadlineAt ? 'open' : 'always',
      deadline: api.recruitDeadlineFormatted?.localDate,
    },
  };
}

import {
  WEEKDAY_KEYS,
  type ExistingGroup,
  type PresetDays,
  type SuggestCrew,
  type UnscheduledGroup,
  type WeekdayKey,
} from '@studyclub/utils';

import { deleteGroup, editGroup, saveGroupAssignments } from '@/features/participants/repository';
import type { GroupChange, Participant, ParticipantsResponse, StudyGroup } from '@/features/participants/types';
import scheduleRepository from '@/features/schedule/repository';
import { ApiError } from '@/lib/http';

/**
 * 반 편성안 (captain-suggest-classes PRD) — 명단을 편성 계산(`suggestGroups`)의 입력으로 옮기고, 고친 편성안을 서버에 적용한다.
 * 요일은 0 = 월 … 6 = 일 (편성 계산과 같다).
 */

/** 반별 스터디 시간이 정해진 반 — 요일과 시각이 모두 있다. 요일만 있는 반은 시각이 없는 반으로 본다 */
export const hasGroupSchedule = (g: Pick<StudyGroup, 'daysOfWeek' | 'startTime'>) =>
  g.daysOfWeek.length > 0 && !!g.startTime;

const dayIndexes = (days: readonly string[]) =>
  days.map((d) => WEEKDAY_KEYS.indexOf(d as WeekdayKey)).filter((i) => i >= 0);

/** 일정 탭에서 시각 없이 정해 둔 요일 — 편성안이 시간을 고르면 바뀌므로 적용 확인에 알린다 */
const presetOf = (g: StudyGroup): { presetDays?: PresetDays } =>
  g.daysOfWeek.length > 0
    ? { presetDays: { days: dayIndexes(g.daysOfWeek).sort((a, b) => a - b), zone: g.timezone } }
    : {};

/** 명단 → 편성 계산 입력. 편성 대상은 기본반에 있고 참여 중(ACTIVE)인 크루다 */
export function suggestInput(data: ParticipantsResponse) {
  const active = data.participants.filter((p) => p.status === 'ACTIVE');
  const defaultGroup = data.groups.find((g) => g.isDefault);
  const targets = active.filter((p) => defaultGroup && p.groupId === defaultGroup.groupId);
  const toCrew = (p: Participant): SuggestCrew => ({
    id: String(p.participantId),
    name: p.nickname,
    days: p.availableDays,
    timeZone: p.timeZone,
  });
  const crew = targets.map(toCrew);
  // 시각이 정해진 반은 후보 반이다. 기본반도 시각이 있으면 든다 — 그 반에 맞는 크루는 옮기지 않고 남는다
  const existing: ExistingGroup[] = data.groups.filter(hasGroupSchedule).map((g) => {
    const members = g.isDefault ? [] : active.filter((p) => p.groupId === g.groupId);
    return {
      id: String(g.groupId),
      title: g.name,
      isDefault: g.isDefault,
      days: dayIndexes(g.daysOfWeek),
      time: g.startTime!,
      zone: g.timezone,
      memberCount: members.length,
      navigators: members.filter((p) => p.participantRole === 'LEADER').map((p) => p.nickname),
    };
  });
  // 반별 스터디 시간이 없는 다른 반 — 「반 추가」로 손수 나눈 반. 크루가 있으면 그 크루는 두고 편성안이 시간을 고른다
  const unscheduledGroups = data.groups.filter((g) => !g.isDefault && !hasGroupSchedule(g));
  const unscheduledExisting: UnscheduledGroup[] = unscheduledGroups.flatMap((g) => {
    const members = active.filter((p) => p.groupId === g.groupId);
    if (members.length === 0) return [];
    return [
      {
        id: String(g.groupId),
        title: g.name,
        ...presetOf(g),
        members: members.map(toCrew),
        navigators: members.filter((p) => p.participantRole === 'LEADER').map((p) => p.nickname),
      },
    ];
  });
  return {
    crew,
    unscheduledExisting,
    /** 시간도 크루도 없는 반 — 편성에 쓰지 않는다(설명에 이름만 보인다) */
    emptyUnscheduled: unscheduledGroups.filter((g) => !active.some((p) => p.groupId === g.groupId)).map((g) => g.name),
    targetNavigators: targets.filter((p) => p.participantRole === 'LEADER').map((p) => String(p.participantId)),
    existing,
    takenTitles: data.groups.map((g) => g.name),
    defaultGroup,
    /** 시각이 정해지지 않은 기본반 — 편성안의 반 하나를 맡는다 */
    unscheduledDefault:
      defaultGroup && !hasGroupSchedule(defaultGroup)
        ? { id: String(defaultGroup.groupId), title: defaultGroup.name, ...presetOf(defaultGroup) }
        : undefined,
  };
}

/** 반별 스터디 시간 — 요일(0 = 월) · 시각 · 반 시간대 */
export type SuggestSlot = { days: number[]; time: string; zone: string };

/** 적용할 편성 */
export type SuggestPlan = {
  /** 만들 새 반 — 크루가 한 명 이상인 반만 */
  newGroups: (SuggestSlot & { key: string; title: string })[];
  /** 크루 id → 반 key (새 반 key 또는 `existing-{groupId}`). 기본반에 남는 크루는 들지 않는다 */
  moves: Record<string, string>;
  /** 반 key → 이번에 고른 네비게이터 크루 id. 이미 네비게이터인 크루는 들지 않는다 */
  navigators: Record<string, string[]>;
  /** 시각이 없던 기본반에 저장할 반별 스터디 시간 — 기본반이 편성안의 반을 맡고 남는 크루가 있을 때만 */
  defaultSchedule?: SuggestSlot;
  /** 시간이 없던 기존 반에 저장할 반별 스터디 시간 — 편성안이 그 반 크루로 시간을 골랐을 때 */
  existingSchedules?: (SuggestSlot & { groupId: number })[];
};

/** 크루 이동 · 네비게이터 지정을 한 요청의 줄로 — 같은 크루는 한 줄에 반과 역할을 함께 싣는다 */
export function assignmentChanges(
  plan: Pick<SuggestPlan, 'moves' | 'navigators'>,
  groupIdOf: (key: string) => number | undefined,
): GroupChange[] {
  const lines = new Map<number, GroupChange>();
  for (const [crewId, key] of Object.entries(plan.moves)) {
    const groupId = groupIdOf(key);
    if (groupId !== undefined) lines.set(Number(crewId), { participantId: Number(crewId), groupId });
  }
  for (const ids of Object.values(plan.navigators)) {
    for (const id of ids) {
      const participantId = Number(id);
      lines.set(participantId, { ...(lines.get(participantId) ?? { participantId }), participantRole: 'LEADER' });
    }
  }
  return [...lines.values()];
}

/** 다시 적용할 때 이어 갈 자리 — 새 반 key → 만든 반, 반 key → 저장한 반별 스터디 시간 */
export type ApplyProgress = {
  created: Record<string, { groupId: number; title: string }>;
  timed: Record<string, string>;
};

export const emptyProgress = (): ApplyProgress => ({ created: {}, timed: {} });

/** 어느 단계에서 멈췄나 — 화면이 단계마다 다른 안내를 보인다 */
export class SuggestApplyError extends Error {
  constructor(
    readonly stage: 'remove' | 'create' | 'time' | 'assign',
    readonly cause: unknown,
    /** 반 만들기에서 멈췄으면 그 새 반 key */
    readonly key?: string,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'SuggestApplyError';
  }
}

const DEFAULT_KEY = 'default';
const slotSignature = (slot: SuggestSlot) => `${slot.days.join(',')}|${slot.time}|${slot.zone}`;

/**
 * 시간 저장 전에 멈춘 새 반을 지운다 — 명단을 다시 받기 전에 부른다. 다시 받으면 크루도 시간도 없는 반이라 편성에 쓰이지 않고 남는다.
 * 시간을 저장한 반은 다시 받으면 후보 반이 되므로 둔다. 못 지우면 그대로 둔다(반 목록에서 지울 수 있다)
 */
export async function removeUntimedGroups(studyId: number, progress: ApplyProgress): Promise<void> {
  for (const [key, made] of Object.entries(progress.created)) {
    if (progress.timed[key]) continue;
    try {
      await deleteGroup(studyId, made.groupId);
      delete progress.created[key];
    } catch {
      // 명단 다시 받기를 막지 않는다
    }
  }
}

/** 반별 스터디 시간 저장 — 이미 깔린 회차는 옮기지 않는다(일정 탭과 달리 묻지 않는다) */
function saveSlot(studyId: number, groupId: number, slot: SuggestSlot) {
  return scheduleRepository.updateGroupTime(studyId, groupId, {
    daysOfWeek: slot.days.map((d) => WEEKDAY_KEYS[d]!),
    startTime: slot.time,
    timezone: slot.zone,
    moveUpcomingMeetings: false,
  });
}

/**
 * 적용 — 새 반마다 만들기 → 반별 스터디 시간 저장, 시각을 새로 받는 기본반 · 시간이 없던 기존 반은 시간 저장만, 그다음 크루 이동 ·
 * 네비게이터 지정 한 번.
 * `progress` 에 해낸 단계를 적어 둔다. 실패한 뒤 다시 부르면 만든 반을 다시 만들지 않고 이어서 진행한다.
 * 멈춘 뒤 편성안에서 크루를 모두 빼 이번 안에 없는 새 반은 먼저 지운다 — 배정 전이라 크루 · 출석 기록이 없어 지울 수 있다.
 */
export async function applySuggestPlan(
  studyId: number,
  plan: SuggestPlan,
  defaultGroupId: number | undefined,
  progress: ApplyProgress,
): Promise<void> {
  const planned = new Set(plan.newGroups.map((g) => g.key));
  for (const [key, made] of Object.entries(progress.created)) {
    if (planned.has(key)) continue;
    try {
      await deleteGroup(studyId, made.groupId);
    } catch (error) {
      // 404 — 지난번 삭제가 서버에 반영된 뒤 응답만 놓쳤다
      if (!(error instanceof ApiError && error.status === 404)) throw new SuggestApplyError('remove', error);
    }
    delete progress.created[key];
    delete progress.timed[key];
  }
  for (const group of plan.newGroups) {
    let made = progress.created[group.key];
    try {
      if (!made) {
        const res = await editGroup(studyId, undefined, group.title);
        made = { groupId: res.groupId, title: group.title };
        progress.created[group.key] = made;
      } else if (made.title !== group.title) {
        // 멈춘 뒤 제목을 고쳤으면 만든 반의 제목도 맞춘다
        await editGroup(studyId, made.groupId, group.title);
        made.title = group.title;
      }
    } catch (error) {
      throw new SuggestApplyError('create', error, group.key);
    }
    if (progress.timed[group.key] !== slotSignature(group)) {
      try {
        await saveSlot(studyId, made.groupId, group);
      } catch (error) {
        throw new SuggestApplyError('time', error);
      }
      progress.timed[group.key] = slotSignature(group);
    }
  }
  if (plan.defaultSchedule && defaultGroupId !== undefined) {
    if (progress.timed[DEFAULT_KEY] !== slotSignature(plan.defaultSchedule)) {
      try {
        await saveSlot(studyId, defaultGroupId, plan.defaultSchedule);
      } catch (error) {
        throw new SuggestApplyError('time', error);
      }
      progress.timed[DEFAULT_KEY] = slotSignature(plan.defaultSchedule);
    }
  }
  for (const schedule of plan.existingSchedules ?? []) {
    const key = `existing-${schedule.groupId}`;
    if (progress.timed[key] === slotSignature(schedule)) continue;
    try {
      await saveSlot(studyId, schedule.groupId, schedule);
    } catch (error) {
      throw new SuggestApplyError('time', error);
    }
    progress.timed[key] = slotSignature(schedule);
  }
  const changes = assignmentChanges(plan, (key) =>
    key.startsWith('existing-') ? Number(key.slice('existing-'.length)) : progress.created[key]?.groupId,
  );
  if (changes.length === 0) return;
  try {
    await saveGroupAssignments(studyId, changes);
  } catch (error) {
    throw new SuggestApplyError('assign', error);
  }
}

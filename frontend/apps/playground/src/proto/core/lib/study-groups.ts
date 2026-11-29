import { classView, FIRST_CLASS, type ClassView } from '@console/lib/class-view';
import { classLabel } from '@console/lib/classes';
import { seedClasses } from '@console/lib/seed-classes';
import type { AttendanceBook } from '@core/lib/navigator-attendance';
import { getStudyCrew } from '@studyclub/mock';
import type { Study } from '@studyclub/types';


/**
 * 같은 스터디의 다른 반 — 크루 · 네비게이터도 캡틴처럼 일정 · 출석을 본다. 보기만 한다 (고치기는 내 반 네비게이터 · 담당 캡틴).
 *
 * 반 · 반별 회차 · 크루의 반은 백오피스 프로토와 같은 시드에서 읽는다. 처음 반(c1)이 내 반이다.
 * 다른 반 회차는 백오피스와 같은 저장 키를 읽어, 캡틴이 백오피스에서 고친 회차가 여기에도 보인다.
 * TODO(api): GET /api/studies/{id}/meetings?studyGroupId= 의 groups[] · GET /api/me/studies/{id}/attendances?studyGroupId=
 */
export type OtherGroupView = ClassView & { attendance: AttendanceBook };

/** 내 반을 뺀 이 스터디의 반 — 반 칩에 쓴다. 반이 하나뿐이면 빈 배열. */
export function otherGroupsOf(study: Study): { id: string; title: string }[] {
  return seed(study)
    .classes.filter((c) => c.id !== FIRST_CLASS)
    .map((c) => ({ id: c.id, title: classLabel(c) }));
}

/** 다른 반 한 곳의 일정 · 출석부. 없는 반이거나 내 반이면 undefined. */
export function otherGroupView(study: Study, groupId: string): OtherGroupView | undefined {
  if (groupId === FIRST_CLASS) return undefined;
  const s = seed(study);
  const crew = getStudyCrew(study).crew.filter((c) => s.assign[c.id] === groupId);
  const view = classView({
    study,
    cls: s.classes.find((c) => c.id === groupId),
    base: s.meetings[groupId] ?? [],
    crew,
    navigators: s.navigators,
  });
  if (!view) return undefined;
  const attendance = Object.fromEntries(crew.map((c) => [c.id, s.attendance[c.id] ?? {}]));
  return { ...view, attendance };
}

function seed(study: Study) {
  return seedClasses(study, getStudyCrew(study), FIRST_CLASS);
}

import { zonedInstant } from '@core/lib/meetings';
import type { Study } from '@studyclub/types';
import { lifecycleState, todayISO } from '@studyclub/utils';

import type { StudyFormValues } from '../components/StudyForm';

const key = 'playground.study-reuse.drafts.v1';

export function isReusedDraft(study: Study) {
  return study.id.startsWith('reused-draft-');
}

export function readReusedDrafts(): Study[] {
  return JSON.parse(sessionStorage.getItem(key) ?? '[]');
}

export function canCopyStudy(study: Study) {
  const state = lifecycleState(study);
  return (study.program?.kind ?? study.kind) === 'study' && (state === 'ENDED' || state === 'CLOSED');
}

export function reusedDraftVisibility(study: Study, published: boolean): Partial<Study> {
  return {
    published,
    publish_at: published ? todayISO() : undefined,
    recruitment: {
      ...study.recruitment,
      status: published ? (study.recruitment?.deadline ? 'open' : 'always') : 'closed',
    },
  };
}

// blob 미리보기는 새로고침하면 사라지므로 탭에 저장할 때만 파일 내용을 직렬화한다.
export async function persistThumbnail(preview: string): Promise<string> {
  if (!preview.startsWith('blob:')) return preview;
  const blob = await (await fetch(preview)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function updateReusedDraft(study: Study) {
  const drafts = readReusedDrafts().map((draft) => (draft.id === study.id ? study : draft));
  sessionStorage.setItem(key, JSON.stringify(drafts));
}

/** 폼 값 → 저장본에 덮어쓸 필드. 등록과 정보 탭 저장이 같이 쓴다. */
export async function draftFields(form: StudyFormValues, zone: string) {
  const image = await persistThumbnail(form.thumbnail);
  const deadline = form.deadline ? zonedInstant(form.deadline, '23:59', zone) : undefined;
  deadline?.setUTCSeconds(59);
  const localized = (value: string) => ({ ko: value, en: value });
  return {
    title: localized(form.title),
    summary: localized(form.summary),
    description: localized(form.description),
    category: form.category,
    schedule: form.schedule.trim() ? localized(form.schedule) : undefined,
    startAt: form.startAt,
    endAt: form.endAt,
    kickoffAt: form.kickoffAt ? `${form.kickoffAt}T${form.kickoffTime}` : undefined,
    recruitmentTimeZones: form.recruitmentTimeZones,
    image,
    discord_url: form.discordUrl,
    driveUrl: form.driveUrl,
    recruitment: {
      status: 'closed' as const,
      deadline: deadline?.toISOString(),
      capacity: form.unlimited ? undefined : Number(form.capacity),
    },
  };
}

export async function saveReusedDraft(form: StudyFormValues, source: Study | undefined, zone: string) {
  const fields = await draftFields(form, zone);
  if (fields.recruitment.deadline && Date.parse(fields.recruitment.deadline) <= Date.now())
    throw new RangeError('모집 마감일은 미래여야 합니다.');
  const drafts = readReusedDrafts();
  const number = Math.max(Date.now(), (drafts[0]?.study_id ?? 0) + 1);
  const draft: Study = {
    ...fields,
    id: `reused-draft-${number}`,
    study_id: number,
    kind: form.kind,
    format: 'online',
    program: {
      id: form.programId || String(number),
      title: form.kind === 'club' ? { ko: form.programTitle, en: form.programTitle } : fields.title,
      kind: form.kind,
    },
    published: false,
    status: 'recruiting',
    applicationForm: structuredClone(source?.applicationForm ?? []),
    applicantCount: 0,
    stats: { participants: 0 },
  };
  // TODO(api): 원본 ID로 스터디와 신청 질문을 단일 트랜잭션에서 생성한다.
  sessionStorage.setItem(key, JSON.stringify([draft, ...drafts]));
  return draft;
}

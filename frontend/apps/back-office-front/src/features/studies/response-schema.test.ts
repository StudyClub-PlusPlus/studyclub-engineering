import { studies } from '@studyclub/mock';
import { describe, expect, it } from 'vitest';

import { apiStudyDetailSchema } from './response-schema';
import { studyToApiStudyDetail } from '../../../../../packages/mock/src/msw/data';
import { studyDetailFixture } from '../../../e2e/fixtures/study-detail';

describe('StudyDetailResponse wire contract', () => {
  it('accepts the complete smoke fixture including nullable fields', () => {
    const fixture = studyDetailFixture();
    expect(apiStudyDetailSchema.parse(fixture)).toEqual(fixture);
  });
  it.each(['programId', 'programTitle', 'recruitmentTimeZones', 'discordLinked'] as const)(
    'rejects an omitted %s rather than letting an incomplete detail reach the page',
    (field) => {
      const fixture: Record<string, unknown> = { ...studyDetailFixture() };
      delete fixture[field];
      expect(apiStudyDetailSchema.safeParse(fixture).success).toBe(false);
    },
  );
  it('rejects malformed server policy fields', () => {
    expect(apiStudyDetailSchema.safeParse({ ...studyDetailFixture(), discordLinked: 'false' }).success).toBe(false);
  });
});

it('shared MSW study detail seeds satisfy the admin API contract', () => {
  for (const study of studies) {
    expect(() => apiStudyDetailSchema.parse(studyToApiStudyDetail(study)), `study ${study.study_id}`).not.toThrow();
  }
});

describe('MSW 상세의 종료일', () => {
  const base = studies.find((s) => s.status === 'ongoing')!;

  it('canChangeEndAt 은 실제 API 처럼 끝난 스터디(운영 종료 · 종료일 지난 공개 스터디)만 잠근다 — 모집 마감은 잠그지 않는다', () => {
    const recruitClosed = { ...base, recruitment: { ...base.recruitment!, status: 'closed' as const } };
    expect(studyToApiStudyDetail({ ...recruitClosed, date: '2099-12-31' }).canChangeEndAt).toBe(true);
    expect(studyToApiStudyDetail({ ...base, date: '2099-12-31' }).canChangeEndAt).toBe(true);
    expect(studyToApiStudyDetail({ ...base, date: '2020-01-31' }).canChangeEndAt).toBe(false);
    expect(studyToApiStudyDetail({ ...base, status: 'closed', date: '2099-12-31' }).canChangeEndAt).toBe(false);
  });

  it('시드 날짜를 마지막 진행일로 보고 그다음 날 0시(서울)에 끝난다 — endDate 는 그 날짜', () => {
    const detail = studyToApiStudyDetail({ ...base, date: '2026-12-15' });
    expect(detail.endAt).toBe('2026-12-15T15:00:00.000Z');
    expect(detail.endDate).toBe('2026-12-15');
  });
});

import { latestCohort, studies } from '@studyclub/mock';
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

  it('일반 스터디만 종료 시각이 지나면 복제할 수 있고 응답 검증 뒤에도 판정이 남는다', () => {
    const ended = { ...base, kind: 'study' as const, date: '2020-01-31' };
    expect(apiStudyDetailSchema.parse(studyToApiStudyDetail(ended)).canCopy).toBe(true);
    expect(studyToApiStudyDetail({ ...ended, kind: 'club' }).canCopy).toBe(false);
    expect(studyToApiStudyDetail({ ...ended, date: '2099-12-31' }).canCopy).toBe(false);
  });

  it('시드 날짜를 마지막 진행일로 보고 그다음 날 0시(서울)에 끝난다 — endDate 는 그 날짜', () => {
    const detail = studyToApiStudyDetail({ ...base, date: '2026-12-15' });
    expect(detail.endAt).toBe('2026-12-15T15:00:00.000Z');
    expect(detail.endDate).toBe('2026-12-15');
  });
});

describe('MSW 상세의 운영 종료', () => {
  // 목업의 최신 기수는 latestCohort(모집 마감일 기준) — 시드의 study_id 는 만든 순서가 아니다
  const older = studies.find((s) => s.program && latestCohort(s.program.id)!.study_id !== s.study_id)!;
  const latest = latestCohort(older.program!.id)!;
  const ended = (s: typeof older) => ({ ...s, status: 'closed' as const, channelDeleted: false });

  it('canClose 는 실제 API 처럼 종료(ENDED)된 그 프로그램의 최신 기수만 true — 채널까지 지운 시드는 운영 종료(CLOSED)', () => {
    expect(studyToApiStudyDetail(ended(latest))).toMatchObject({ status: 'ENDED', canClose: true, closeBlockedReason: null });
    expect(studyToApiStudyDetail(ended(older))).toMatchObject({
      status: 'ENDED',
      canClose: false,
      closeBlockedReason: 'NOT_LATEST_COHORT',
    });
    expect(studyToApiStudyDetail({ ...latest, status: 'closed', channelDeleted: true })).toMatchObject({
      status: 'CLOSED',
      canClose: false,
      closeBlockedReason: 'ALREADY_CLOSED',
    });
    expect(studyToApiStudyDetail({ ...latest, status: 'ongoing' })).toMatchObject({
      canClose: false,
      closeBlockedReason: 'NOT_ENDED',
    });
  });
});

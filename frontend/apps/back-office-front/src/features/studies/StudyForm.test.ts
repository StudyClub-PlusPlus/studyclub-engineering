import { describe, expect, it } from 'vitest';

import {
  EMPTY_FORM,
  detailToForm,
  endAtToLastDay,
  formToCreatePayload,
  formToPayload,
  END_NOT_AFTER_DEADLINE,
  endAtMin,
  serverErrorToField,
  validateStudyForm,
  type StudyFormValues,
} from '@/features/studies/form-schema';
import type { ApiStudyDetail } from '@/features/studies/types';

const detail: ApiStudyDetail = {
  discordLinked: false,
  canLinkDiscord: true,
  closesOnPublish: false,
  creatorNickname: null,
  createdAtFormatted: null,
  id: 7,
  programId: 3,
  programTitle: 'AI 논문 스터디',
  title: 'AI 논문 스터디',
  oneLineSummary: '논문을 함께 읽습니다.',
  description: null,
  category: 'AI_ML',
  studyKind: 'STUDY',
  thumbnailUrl: null,
  status: 'OPEN',
  recruitStatus: 'RECRUITING',
  curriculum: null,
  capacity: null,
  schedule: '매주 목 20:00',
  recruitmentTimeZones: { mode: 'selected', zones: ['Asia/Seoul'] },
  recruitmentTimeZoneLabel: '한국',
  recruitDeadlineFormatted: null,
  startAtFormatted: null,
  // KST 10월 1일 23:59:59 = UTC 10월 1일 14:59:59
  recruitDeadlineAt: '2026-10-01T14:59:59Z',
  // KST 10월 15일 00:00 = UTC 10월 14일 15:00 — UTC 로 자르면 하루 앞당겨진다
  startAt: '2026-10-14T15:00:00Z',
  endAt: null,
  endDate: null,
  canChangeEndAt: true,
  canClose: false,
  closeBlockedReason: 'NOT_ENDED',
  discordChannelUrl: 'https://discord.com/channels/1/2',
  driveUrl: null,
  kickoffAt: null,
};

describe('detailToForm', () => {
  it('날짜를 KST 날짜로 읽는다', () => {
    const form = detailToForm(detail, 'Asia/Seoul');
    expect(form.deadline).toBe('2026-10-01');
    expect(form.startAt).toBe('2026-10-15');
  });

  it('정원이 없으면 제한 없음으로, 빈 값은 빈 문자열로 연다', () => {
    const form = detailToForm(detail, 'Asia/Seoul');
    expect(form.unlimited).toBe(true);
    expect(form.capacity).toBe('');
    expect(form.description).toBe('');
    expect(form.driveUrl).toBe('');
  });

  it('종료일은 서버가 저장한 다음 날 0시의 하루 전, 그날까지 진행하는 마지막 날로 연다', () => {
    // KST 2027-01-01 00:00 = UTC 2026-12-31 15:00 — 폼에는 12월 31일
    expect(detailToForm({ ...detail, endAt: '2026-12-31T15:00:00Z' }, 'Asia/Seoul').endAt).toBe('2026-12-31');
    expect(detailToForm(detail, 'Asia/Seoul').endAt).toBe('');
  });

  it('시간대는 응답 값 그대로, 없으면 미정(빈 값)으로 연다', () => {
    expect(detailToForm(detail, 'Asia/Seoul').recruitmentTimeZones.zones).toEqual(['Asia/Seoul']);
    expect(
      detailToForm({ ...detail, recruitmentTimeZones: { mode: 'unset', zones: [] } }, 'Asia/Seoul').recruitmentTimeZones
        .mode,
    ).toBe('unset');
  });
});

describe('formToPayload', () => {
  const initial = detailToForm(detail, 'Asia/Seoul');

  it('아무것도 안 바꾸면 빈 바디다 — 지난 마감일을 다시 보내지 않는다', () => {
    expect(formToPayload(initial, initial, 'Asia/Seoul')).toEqual({});
  });

  it('바뀐 칸만 보낸다', () => {
    const form: StudyFormValues = { ...initial, title: '  새 제목 ' };
    expect(formToPayload(form, initial, 'Asia/Seoul')).toEqual({ title: '새 제목' });
  });

  it('마감일과 시작일은 헤더에서 입력한 달력 날짜로 보낸다', () => {
    const form: StudyFormValues = { ...initial, deadline: '2026-11-01', startAt: '2026-11-10' };
    expect(formToPayload(form, initial, 'Asia/Seoul')).toEqual({
      recruitDeadline: '2026-11-01',
      startAt: '2026-11-10',
    });
  });

  it('정원을 정하면 숫자로, 다시 제한 없음으로 돌리면 null 로 보낸다', () => {
    const limited: StudyFormValues = { ...initial, unlimited: false, capacity: '12' };
    expect(formToPayload(limited, initial, 'Asia/Seoul')).toEqual({ capacity: 12 });
    expect(formToPayload({ ...limited, unlimited: true, capacity: '' }, limited, 'Asia/Seoul')).toEqual({
      capacity: null,
    });
  });

  it('종료일을 넣으면 달력 날짜로, 비우면 null 로 보낸다', () => {
    expect(formToPayload({ ...initial, endAt: '2026-12-31' }, initial, 'Asia/Seoul')).toEqual({ endAt: '2026-12-31' });
    const withEnd = { ...initial, endAt: '2026-12-31' };
    expect(formToPayload({ ...withEnd, endAt: '' }, withEnd, 'Asia/Seoul')).toEqual({ endAt: null });
  });

  it('비운 주소·시작일은 null 로 보내 서버 값도 비운다', () => {
    const form: StudyFormValues = { ...initial, discordUrl: '  ', startAt: '' };
    expect(formToPayload(form, initial, 'Asia/Seoul')).toEqual({ discordChannelUrl: null, startAt: null });
  });

  it('시간대를 바꾸면 값을, 미정으로 돌리면 null 을 보낸다', () => {
    expect(
      formToPayload({ ...initial, recruitmentTimeZones: { mode: 'all', zones: [] } }, initial, 'Asia/Seoul'),
    ).toEqual({
      recruitmentTimeZones: { mode: 'all', zones: [] },
    });
    expect(
      formToPayload({ ...initial, recruitmentTimeZones: { mode: 'unset', zones: [] } }, initial, 'Asia/Seoul'),
    ).toEqual({
      recruitmentTimeZones: { mode: 'unset', zones: [] },
    });
  });
});

describe('validateStudyForm', () => {
  const valid: StudyFormValues = {
    ...EMPTY_FORM,
    kind: 'CLUB',
    title: '제목',
    summary: '소개',
    category: 'DATA',
    deadline: '2026-11-01',
    startAt: '2026-10-01',
    endAt: '2026-12-31',
    programTitle: '얼리버드',
  };

  it('새 클럽은 프로그램 제목이 필수다 — 스터디는 보지 않는다', () => {
    expect(validateStudyForm({ ...valid, programTitle: ' ' })).toEqual({ programTitle: '프로그램 제목을 입력하세요.' });
    expect(validateStudyForm({ ...valid, kind: 'STUDY', programTitle: '' })).toEqual({});
  });

  it('필수 칸이 차 있으면 통과한다', () => {
    expect(validateStudyForm(valid)).toEqual({});
  });

  it('마감일은 필수다 — 상시 모집은 없다', () => {
    expect(validateStudyForm({ ...valid, deadline: '' })).toHaveProperty('deadline');
  });

  it('클럽은 진행 시작일이 필수다 — 그 달 날마다 출석 칸을 만든다. 스터디는 비워도 된다', () => {
    expect(validateStudyForm({ ...valid, startAt: '' })).toEqual({ startAt: '진행 시작일을 입력하세요.' });
    expect(validateStudyForm({ ...valid, kind: 'STUDY', programMode: 'existing', startAt: '' })).toEqual(
      {},
    );
  });

  it('클럽은 진행 종료일도 필수다. 스터디는 비워도 된다', () => {
    expect(validateStudyForm({ ...valid, endAt: '' })).toEqual({ endAt: '진행 종료일을 입력하세요.' });
    expect(validateStudyForm({ ...valid, kind: 'STUDY', programMode: 'existing', endAt: '' })).toEqual({});
  });

  it('제목의 연월은 막지 않는다', () => {
    expect(validateStudyForm({ ...valid, title: '얼리버드 2027년 1월', programTitle: '얼리버드 2027년 1월' })).toEqual({});
  });

  it('진행 시작일은 모집 마감일 앞이어도 된다 — 진행 중에도 모집할 수 있다 (ST-049)', () => {
    expect(validateStudyForm({ ...valid, startAt: '2026-10-31' })).toEqual({});
    expect(validateStudyForm({ ...valid, startAt: '2026-11-01' })).toEqual({});
    expect(validateStudyForm({ ...valid, startAt: '2026-11-02' })).toEqual({});
  });

  it('진행 종료일은 진행 시작일보다 빠를 수 없다 — 같은 날은 하루 진행이다', () => {
    const started = { ...valid, startAt: '2026-11-10' };
    expect(validateStudyForm({ ...started, endAt: '2026-11-09' })).toHaveProperty('endAt');
    expect(validateStudyForm({ ...started, endAt: '2026-11-10' })).toEqual({});
    expect(validateStudyForm({ ...valid, endAt: '2026-12-31' })).toEqual({});
  });

  it('진행 종료일은 모집 마감일 다음 날부터다 — 날짜로 비교해 같은 날은 거절한다', () => {
    const deadline = { ...valid, deadline: '2026-12-10' };
    expect(validateStudyForm({ ...deadline, endAt: '2026-12-10' })).toEqual({ endAt: END_NOT_AFTER_DEADLINE });
    expect(validateStudyForm({ ...deadline, endAt: '2026-12-09' })).toEqual({ endAt: END_NOT_AFTER_DEADLINE });
    expect(validateStudyForm({ ...deadline, endAt: '2026-12-11' })).toEqual({});
  });

  it('수정은 바꾼 칸이 있을 때만 날짜 순서를 보고, 오류를 바꾼 칸에 붙인다 (서버 같은 기준)', () => {
    const saved = { ...valid, deadline: '2026-12-31', endAt: '2026-12-10' };
    expect(validateStudyForm({ ...saved, title: '새 제목' }, saved)).toEqual({});
    expect(validateStudyForm({ ...saved, deadline: '2026-12-20' }, saved)).toEqual({
      deadline: END_NOT_AFTER_DEADLINE,
    });
    expect(validateStudyForm({ ...saved, endAt: '2026-12-11' }, saved)).toEqual({ endAt: END_NOT_AFTER_DEADLINE });
    const started = { ...valid, startAt: '2026-11-01', endAt: '2026-12-10' };
    expect(validateStudyForm({ ...started, startAt: '2026-12-11' }, started)).toEqual({
      startAt: '진행 종료일은 진행 시작일보다 빠를 수 없어요.',
    });
  });

  it('종료일 달력은 진행 시작일과 마감일 다음 날 가운데 늦은 날부터 열린다', () => {
    expect(endAtMin({ startAt: '', deadline: '2026-12-31' })).toBe('2027-01-01');
    expect(endAtMin({ startAt: '2027-01-05', deadline: '2026-12-31' })).toBe('2027-01-05');
    expect(endAtMin({ startAt: '2026-12-31', deadline: '2026-12-31' })).toBe('2027-01-01');
    expect(endAtMin({ startAt: '', deadline: '' })).toBeUndefined();
  });

  it('정원은 1 이상의 정수여야 한다', () => {
    expect(validateStudyForm({ ...valid, unlimited: false, capacity: '0' })).toHaveProperty('capacity');
    expect(validateStudyForm({ ...valid, unlimited: false, capacity: '5' })).toEqual({});
  });

  it('주소는 http(s):// 로 시작해야 한다', () => {
    expect(validateStudyForm({ ...valid, driveUrl: 'drive.google.com/x' })).toHaveProperty('driveUrl');
    expect(validateStudyForm({ ...valid, driveUrl: 'https://drive.google.com/x' })).toEqual({});
  });

});

describe('formToCreatePayload', () => {
  const base: StudyFormValues = {
    ...EMPTY_FORM,
    title: '제목',
    summary: '소개',
    category: 'DATA',
    deadline: '2026-11-01',
  };

  it('등록은 늘 새 프로그램이다 — studyKind 를 보내고 기존 클럽에 붙이는 studyProgramId 는 보내지 않는다 (POL-0012)', () => {
    expect(formToCreatePayload({ ...base, kind: 'STUDY' }, 'Asia/Seoul').studyKind).toBe('STUDY');
    const payload = formToCreatePayload({ ...base, kind: 'CLUB' }, 'Asia/Seoul');
    expect(payload.studyKind).toBe('CLUB');
    expect(payload).not.toHaveProperty('studyProgramId');
  });

  it('프로그램 제목은 클럽만 따로 싣는다 — 기수 제목의 연월이 클럽 이름에 남지 않게', () => {
    const club = { ...base, kind: 'CLUB' as const, title: '얼리버드 2027년 1월', programTitle: ' 얼리버드 ' };
    expect(formToCreatePayload(club, 'Asia/Seoul')).toMatchObject({ programTitle: '얼리버드', title: '얼리버드 2027년 1월' });
    expect(formToCreatePayload({ ...club, kind: 'STUDY' }, 'Asia/Seoul')).not.toHaveProperty('programTitle');
  });

  it('마감일은 달력 날짜로 보낸다', () => {
    expect(formToCreatePayload(base, 'Asia/Seoul').recruitDeadline).toBe('2026-11-01');
  });

  it('종료일은 달력 날짜로 싣고, 비우면 싣지 않는다', () => {
    expect(formToCreatePayload({ ...base, endAt: '2026-12-31' }, 'Asia/Seoul').endAt).toBe('2026-12-31');
    expect(formToCreatePayload(base, 'Asia/Seoul')).not.toHaveProperty('endAt');
  });

  it('비어 있는 선택 칸은 싣지 않는다', () => {
    const payload = formToCreatePayload(base, 'Asia/Seoul');
    expect(payload).not.toHaveProperty('schedule');
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('timezone');
  });

  it('고른 시간대를 싣는다', () => {
    expect(
      formToCreatePayload(
        { ...base, recruitmentTimeZones: { mode: 'selected', zones: ['America/Los_Angeles'] } },
        'Asia/Seoul',
      ).recruitmentTimeZones?.zones,
    ).toEqual(['America/Los_Angeles']);
  });
});

describe('endAtToLastDay', () => {
  it('클럽 기수의 다음 달 1일 0시(KST)는 그달 말일로 보인다', () => {
    expect(endAtToLastDay('2027-01-31T15:00:00Z', 'Asia/Seoul')).toBe('2027-01-31');
  });

  it('비었거나 읽을 수 없으면 빈 문자열이다', () => {
    expect(endAtToLastDay(null, 'Asia/Seoul')).toBe('');
    expect(endAtToLastDay('not-a-date', 'Asia/Seoul')).toBe('');
  });
});

describe('serverErrorToField', () => {
  it('서버 필드 이름을 폼 칸으로 옮긴다', () => {
    expect(serverErrorToField('recruitDeadline: 모집 마감일은 미래여야 합니다.')).toEqual({
      deadline: '모집 마감일은 미래여야 합니다.',
    });
    expect(serverErrorToField('capacity: 1 이상의 정수여야 합니다.')).toEqual({
      capacity: '1 이상의 정수여야 합니다.',
    });
  });

  it('칸을 모르는 메시지는 null 이다', () => {
    expect(serverErrorToField('스터디 수정 권한이 없습니다.')).toBeNull();
    expect(serverErrorToField('status: 바꿀 수 없습니다.')).toBeNull();
  });

  it('쉼표로 이은 여러 칸의 오류를 칸마다 나눠 붙인다', () => {
    expect(
      serverErrorToField(
        'recruitDeadline: 모집 마감일은 미래여야 합니다., capacity: 1 이상의 정수여야 합니다., endAt: 종료일은 지금보다 늦어야 합니다.',
      ),
    ).toEqual({
      deadline: '모집 마감일은 미래여야 합니다.',
      capacity: '1 이상의 정수여야 합니다.',
      endAt: '종료일은 지금보다 늦어야 합니다.',
    });
    expect(serverErrorToField('endAt: 종료일은 지금보다 늦어야 합니다., unknownField: 무엇')).toBeNull();
  });
});

describe('썸네일', () => {
  const withThumb = detailToForm({ ...detail, thumbnailUrl: 'https://cdn.test/gigs/thumbnails/a.jpg' }, 'Asia/Seoul');

  it('새로 올렸으면 번호를 보낸다 — 등록과 수정 둘 다', () => {
    const uploaded = { ...withThumb, thumbnailFileId: 7, thumbnailUrl: 'https://cdn.test/gigs/thumbnails/b.jpg' };
    expect(formToPayload(uploaded, withThumb, 'Asia/Seoul')).toEqual({ thumbnailFileId: 7 });
    expect(formToCreatePayload({ ...uploaded, programMode: 'new' }, 'Asia/Seoul').thumbnailFileId).toBe(7);
  });

  it('있던 것을 지웠으면 null 을 보낸다', () => {
    expect(formToPayload({ ...withThumb, thumbnailUrl: '' }, withThumb, 'Asia/Seoul')).toEqual({
      thumbnailFileId: null,
    });
  });

  it('그대로면 보내지 않는다 — 같은 번호를 두 번 연결하면 400', () => {
    expect(formToPayload(withThumb, withThumb, 'Asia/Seoul')).toEqual({});
    expect(formToCreatePayload({ ...withThumb, programMode: 'new' }, 'Asia/Seoul')).not.toHaveProperty(
      'thumbnailFileId',
    );
  });
});

describe('킥오프 일시', () => {
  const base: StudyFormValues = {
    ...EMPTY_FORM,
    title: '제목',
    summary: '소개',
    category: 'DATA',
    deadline: '2026-11-01',
    kickoffAt: '2026-11-05',
    kickoffTime: '20:30',
  };

  it('날짜와 시각을 헤더 시간대의 순간으로 보낸다', () => {
    expect(formToCreatePayload(base, 'Asia/Seoul').kickoffAt).toBe('2026-11-05T11:30:00.000Z');
  });

  it('저장된 순간을 날짜와 시각으로 되돌리고, 시각만 바꿔도 보낸다', () => {
    const initial = detailToForm({ ...detail, kickoffAt: '2026-11-05T11:30:00Z' }, 'Asia/Seoul');
    expect([initial.kickoffAt, initial.kickoffTime]).toEqual(['2026-11-05', '20:30']);
    expect(formToPayload({ ...initial, kickoffTime: '21:00' }, initial, 'Asia/Seoul')).toEqual({
      kickoffAt: '2026-11-05T12:00:00.000Z',
    });
  });

  it('킥오프는 비워 둘 수 있고, 일자만 채우면 시각을 묻는다', () => {
    const empty = { ...base, kickoffAt: '', kickoffTime: '' };
    expect(validateStudyForm(empty).kickoffAt).toBeUndefined();
    expect(validateStudyForm(empty).kickoffTime).toBeUndefined();
    expect(formToCreatePayload(empty, 'Asia/Seoul').kickoffAt).toBeUndefined();
    expect(validateStudyForm({ ...base, kickoffTime: '' }).kickoffTime).toBe('킥오프 시각을 입력하세요.');
  });

  it('진행 시작일 당일까지만 잡고, 오류는 바꾼 칸에 붙인다', () => {
    expect(validateStudyForm({ ...base, startAt: '2026-11-05' })).toEqual({});
    // 등록처럼 둘 다 새로 넣었으면 시작일에 붙인다
    expect(validateStudyForm({ ...base, startAt: '2026-11-04' })).toEqual({
      startAt: '진행 시작일은 킥오프보다 빠를 수 없어요.',
    });
    const saved = { ...base, startAt: '2026-11-10' };
    expect(validateStudyForm({ ...saved, startAt: '2026-11-04' }, saved).startAt).toBe(
      '진행 시작일은 킥오프보다 빠를 수 없어요.',
    );
    expect(validateStudyForm({ ...saved, kickoffAt: '2026-11-11' }, saved).kickoffAt).toBe(
      '킥오프는 진행 시작일보다 늦을 수 없어요.',
    );
  });
});

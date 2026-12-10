import { describe, expect, it } from 'vitest';

import { eventGoogleCalendarUrl } from './google-calendar';

const PAGE = 'https://studyclub.life/ko/events/7';

const event = {
  title: '연말 네트워킹 밋업',
  startsAt: '2026-12-05T10:00:00Z',
  endsAt: '2026-12-05T13:00:00Z',
  offline: { location: '서울 강남구 ○○빌딩 5층' },
};

function params(...args: Parameters<typeof eventGoogleCalendarUrl>) {
  const url = new URL(eventGoogleCalendarUrl(...args));
  expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
  expect(url.searchParams.get('action')).toBe('TEMPLATE');
  return url.searchParams;
}

describe('eventGoogleCalendarUrl', () => {
  it('제목 · 시작과 종료 · 행사 상세 주소를 넣는다', () => {
    const q = params(event, { channel: 'OFFLINE', onlineUrl: null }, 'ko', PAGE);
    expect(q.get('text')).toBe('연말 네트워킹 밋업');
    expect(q.get('dates')).toBe('20261205T100000Z/20261205T130000Z');
    expect(q.get('details')).toBe(PAGE);
  });

  it('종료 시각이 없으면 1시간으로 넣고 미정이라고 적는다', () => {
    const q = params({ ...event, endsAt: null }, { channel: 'OFFLINE', onlineUrl: null }, 'ko', PAGE);
    expect(q.get('dates')).toBe('20261205T100000Z/20261205T110000Z');
    expect(q.get('details')).toBe(`${PAGE}\n\n종료 시각은 아직 정해지지 않았어요.`);
  });

  it('영문 화면은 미정 안내도 영문이다', () => {
    const q = params({ ...event, endsAt: null }, { channel: 'OFFLINE', onlineUrl: null }, 'en', PAGE);
    expect(q.get('details')).toBe(`${PAGE}\n\nEnd time to be confirmed.`);
  });

  it('온라인 신청은 참여 링크를 장소로 넣는다', () => {
    const q = params({ ...event, offline: null }, { channel: 'ONLINE', onlineUrl: 'https://meet.example.com/a' }, 'ko', PAGE);
    expect(q.get('location')).toBe('https://meet.example.com/a');
  });

  it('온라인 링크가 아직 없으면 장소를 비운다', () => {
    const q = params({ ...event, offline: null }, { channel: 'ONLINE', onlineUrl: null }, 'ko', PAGE);
    expect(q.has('location')).toBe(false);
  });

  it('오프라인 신청은 행사 장소를 넣는다', () => {
    const q = params({ ...event, offline: { location: '부산 해운대' } }, { channel: 'OFFLINE', onlineUrl: null }, 'ko', PAGE);
    expect(q.get('location')).toBe('부산 해운대');
  });

  it.each([
    ['ONLINE', 'https://meet.example.com/h', 'https://meet.example.com/h'],
    ['OFFLINE', 'https://meet.example.com/h', '서울 강남구 ○○빌딩 5층'],
  ] as const)('병행 행사는 내 참여 방식(%s)의 장소를 쓴다', (channel, onlineUrl, expected) => {
    const q = params(event, { channel, onlineUrl }, 'ko', PAGE);
    expect(q.get('location')).toBe(expected);
  });
});

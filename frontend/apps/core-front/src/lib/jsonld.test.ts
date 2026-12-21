import type { Study, StudyclubEvent } from '@studyclub/types';
import { describe, expect, it } from 'vitest';

import { courseJsonLd, eventJsonLd } from './jsonld';

describe('courseJsonLd', () => {
  it('description 에 마크다운 기호를 싣지 않는다', () => {
    const md = '## 추천\n\n- **TypeScript** 를 [핸드북](https://example.com)으로 익힌 분';
    const study = {
      id: '7',
      study_id: 7,
      title: { ko: '타입 챌린지', en: '타입 챌린지' },
      summary: { ko: '한 줄 소개', en: '한 줄 소개' },
      description: { ko: md, en: md },
      status: 'recruiting',
    } as unknown as Study;

    const ld = courseJsonLd(study, 'ko', 'https://example.com/ko/studies/7');

    expect(ld.description).toBe('추천 TypeScript 를 핸드북으로 익힌 분');
  });
});

const ev: StudyclubEvent = {
  id: 'e1',
  title: { ko: '밋업', en: 'Meetup' },
  summary: { ko: '요약', en: 'Summary' },
  date: '2026-12-01',
  type: 'meetup',
  location: { ko: '서울', en: 'Seoul' },
};

describe('eventJsonLd', () => {
  it('모르는 상태 · 남은 자리는 내보내지 않는다', () => {
    const ld = eventJsonLd(ev, 'ko', 'https://example.com/ko/events/e1');
    expect(ld).not.toHaveProperty('eventStatus');
    expect(ld).not.toHaveProperty('offers');
    expect(ld).toMatchObject({ '@type': 'Event', name: '밋업', startDate: '2026-12-01' });
  });
});

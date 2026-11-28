import { afterEach, describe, expect, it, vi } from 'vitest';

import { getArchiveEvents, getEvent, getEvents } from './server';
import { FEATURES } from '@/lib/features';

vi.mock('@studyclub/mock', () => ({ events: [{ id: 'archive-second', order: 2 }, { id: 'archive-first', order: 1 }] }));
vi.mock('@/lib/features', () => ({ FEATURES: { EVENTS: true } }));

afterEach(() => { FEATURES.EVENTS = true; });

describe('행사 콘텐츠 공개', () => {
  it('행사 기능을 끄면 홈 목록과 콘텐츠 상세가 숨겨진다', async () => {
    FEATURES.EVENTS = false;
    expect(await getEvents()).toEqual([]);
    expect(await getEvent('archive-first')).toBeNull();
  });

  it('기능을 켜면 기존 순서로 과거 행사 콘텐츠를 읽는다', async () => {
    expect((await getEvents()).map((item) => item.id)).toEqual(['archive-first', 'archive-second']);
    expect(await getEvent('archive-first')).toMatchObject({ id: 'archive-first' });
    expect(getArchiveEvents()).toHaveLength(2);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { generateMetadata } from './page';

const description = [
  '## 이런 분께 추천해요',
  '',
  '- **TypeScript** 타입을 [핸드북](https://www.typescriptlang.org/docs/)으로 익힌 분',
  '- `infer` 가 낯선 분',
].join('\n');

vi.mock('@/features/studies/server', () => ({
  getStudies: async () => [],
  getStudy: async () => ({
    id: '7',
    study_id: 7,
    title: { ko: '타입 챌린지', en: '타입 챌린지' },
    summary: { ko: '한 줄 소개', en: '한 줄 소개' },
    description: { ko: description, en: description },
    status: 'recruiting',
  }),
}));

describe('스터디 상세 메타데이터', () => {
  it('description 에 마크다운 기호를 싣지 않는다', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ locale: 'ko' as const, id: '7' }) });

    expect(meta.description).toBe('이런 분께 추천해요 TypeScript 타입을 핸드북으로 익힌 분 infer 가 낯선 분');
  });
});

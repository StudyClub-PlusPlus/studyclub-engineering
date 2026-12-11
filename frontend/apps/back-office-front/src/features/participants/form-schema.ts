import { z } from 'zod';

/** 반 제목 최대 글자 수 — 반 추가 · 반 편성안이 같이 쓴다 */
export const GROUP_NAME_MAX = 20;

export const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, '반 제목을 입력해 주세요.')
    .refine((name) => [...name].length <= GROUP_NAME_MAX, `반 제목은 ${GROUP_NAME_MAX}자까지 입력할 수 있습니다.`),
});

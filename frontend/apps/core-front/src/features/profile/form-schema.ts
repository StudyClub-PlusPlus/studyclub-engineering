import type { Locale } from '@studyclub/types';
import { isNamedTimeZone, jobError, realNameError, regionError } from '@studyclub/utils';
import { z } from 'zod';

import { nicknameError } from '@/features/onboarding/model';

/** 형식 규칙은 온보딩과 같은 함수 하나를 쓴다 — 두 화면이 같은 값을 두고 다른 말을 하면 안 된다. */
export function profileSchema(locale: Locale) {
  return z
    .object({
      nickname: z.string().superRefine((value, ctx) => {
        const message = nicknameError(value, locale);
        if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }),
      realName: z.string().superRefine((value, ctx) => {
        const message = realNameError(value, locale);
        if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }),
      jobSelection: z.string(),
      jobCustom: z.string(),
      countryCode: z.string(),
      city: z.string(),
      timeZone: z
        .string()
        .refine(isNamedTimeZone, locale === 'ko' ? '시간대를 다시 선택해 주세요' : 'Choose a time zone'),
    })
    .superRefine((value, ctx) => {
      const role = jobError(value.jobSelection, value.jobCustom, locale);
      if (role) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['jobSelection'], message: role });
      const region = regionError(value.countryCode, value.city, locale);
      if (region) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['city'], message: region });
    });
}

export type ProfileFormValues = z.infer<ReturnType<typeof profileSchema>>;

import type { Locale } from '@studyclub/types';
import { jobError, realNameError, regionError } from '@studyclub/utils';
import { z } from 'zod';


import { isOnboardingTimeZone, nicknameError } from './model';

export function makeOnboardingSchema(locale: Locale) {
  const consentMessage = locale === 'ko' ? '필수 항목을 확인해 주세요.' : 'Confirm the required items to join.';
  return z.object({
    realName: z.string().superRefine((value, ctx) => {
      const message = realNameError(value, locale);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
    jobSelection: z.string(),
    jobCustom: z.string(),
    countryCode: z.string(),
    city: z.string(),
    nickname: z.string().superRefine((value, ctx) => {
      const message = nicknameError(value, locale);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
    timeZone: z
      .string()
      .refine(
        (value) => Boolean(isOnboardingTimeZone(value)),
        locale === 'ko' ? '시간대를 다시 선택해 주세요' : 'Choose a time zone again.',
      ),
    ageConfirmed: z.boolean().refine(Boolean, consentMessage),
    termsOfServiceAgreed: z.boolean().refine(Boolean, consentMessage),
    privacyPolicyAgreed: z.boolean().refine(Boolean, consentMessage),
    marketingAgreed: z.boolean(),
  }).superRefine((value, ctx) => {
    const role = jobError(value.jobSelection, value.jobCustom, locale);
    if (role) ctx.addIssue({ code: 'custom', path: ['jobSelection'], message: role });
    const region = regionError(value.countryCode, value.city, locale);
    if (region) ctx.addIssue({ code: 'custom', path: ['city'], message: region });
  });
}
export type OnboardingFormValues = z.infer<ReturnType<typeof makeOnboardingSchema>>;

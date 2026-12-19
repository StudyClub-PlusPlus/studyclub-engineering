import { describe, expect, it } from 'vitest';

import { makeOnboardingSchema } from './schema';
describe('onboarding form schema', () => {
  const valid = {
    realName: '홍길동',
    nickname: '테스터',
    jobSelection: 'BE',
    jobCustom: '',
    countryCode: 'KR',
    city: 'Seoul',
    timeZone: 'Asia/Seoul',
    ageConfirmed: true,
    termsOfServiceAgreed: true,
    privacyPolicyAgreed: true,
    marketingAgreed: false,
  };
  it('requires age and both mandatory consents, but allows marketing opt-out', () => {
    const schema = makeOnboardingSchema('ko');
    expect(schema.safeParse(valid).success).toBe(true);
    for (const key of ['ageConfirmed', 'termsOfServiceAgreed', 'privacyPolicyAgreed'])
      expect(schema.safeParse({ ...valid, [key]: false }).success).toBe(false);
  });
  it('requires name, role, and a city that belongs to the country', () => {
    const schema = makeOnboardingSchema('ko');
    expect(schema.safeParse({ ...valid, realName: '' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, realName: '홍/길동' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, jobSelection: '' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, jobSelection: '__custom__', jobCustom: '백엔드 개발자' }).success).toBe(true);
    expect(schema.safeParse({ ...valid, jobSelection: '__custom__', jobCustom: '가'.repeat(11) }).success).toBe(false);
    expect(schema.safeParse({ ...valid, countryCode: 'KR', city: 'Seattle' }).success).toBe(false);
    expect(schema.safeParse({ ...valid, countryCode: 'US', city: 'Seattle' }).success).toBe(true);
    expect(schema.safeParse({ ...valid, countryCode: '', city: '' }).success).toBe(false);
  });
  it('rejects invalid nicknames and unsupported onboarding zones', () => {
    expect(makeOnboardingSchema('en').safeParse({ ...valid, nickname: '!' }).success).toBe(false);
    expect(makeOnboardingSchema('en').safeParse({ ...valid, timeZone: 'UTC' }).success).toBe(true);
    expect(makeOnboardingSchema('en').safeParse({ ...valid, timeZone: '+09:00' }).success).toBe(false);
  });
});

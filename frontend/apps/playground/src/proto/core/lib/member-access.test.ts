import assert from 'node:assert/strict';
import test from 'node:test';

import { memberEntryPath, needsProfileBackfill, type SessionUser } from './auth';
import { returnPath } from './onboarding';
import { PREVIEW_USER } from './preview';

test('프로필 일부가 비어 있으면 신청 의도, 쿼리, 해시를 보존해 보충 입력으로 보낸다', () => {
  const member: SessionUser = { ...PREVIEW_USER, id: -1001, onboardingCompletedAt: '2026-09-01T00:00:00Z' };
  const target = '/proto/core/ko/studies/6?apply=1&from=home#details';
  for (const key of ['city', 'countryCode', 'jobTitle', 'realName'] as const) {
    const incomplete = { ...member, [key]: '  ' };
    assert.equal(needsProfileBackfill(incomplete), true, key);
    const entry = new URL(memberEntryPath(incomplete, 'ko', target)!, 'https://playground.invalid');
    assert.equal(entry.pathname, '/proto/core/ko/onboarding');
    assert.equal(returnPath(entry.searchParams.get('next'), 'ko'), target);
  }
  assert.equal(memberEntryPath(member, 'ko', target), null);
  assert.match(memberEntryPath(null, 'ko', target)!, /\/login\?/);
  assert.match(memberEntryPath({ ...member, onboardingCompletedAt: null }, 'ko', target)!, /\/onboarding\?next=/);
  assert.equal(memberEntryPath(PREVIEW_USER, 'ko', target), null);
});

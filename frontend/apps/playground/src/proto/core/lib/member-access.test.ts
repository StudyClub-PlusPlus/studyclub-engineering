import assert from 'node:assert/strict';
import test from 'node:test';

import { canViewRegistrations, memberEntryPath, needsProfileBackfill, type SessionUser } from './auth';
import { afterSignupPath, returnPath } from './onboarding';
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

test('로그인한 회원은 프로필 완성 전에도 탈퇴할 수 있다', () => {
  for (const locale of ['ko', 'en'] as const) {
    const path = `/proto/core/${locale}/my/leave`;
    const incomplete = { ...PREVIEW_USER, realName: null };
    assert.equal(memberEntryPath(incomplete, locale, path), null);
    assert.equal(memberEntryPath(incomplete, locale, path + '?navigator=0#reason'), null);
    assert.equal(memberEntryPath({ ...incomplete, onboardingCompletedAt: null }, locale, path), null);
    assert.match(memberEntryPath(null, locale, path)!, /\/login\?next=/);
    for (const suffix of ['', '/feedbacks?write=1', '/leave/other', '?next=' + path]) {
      assert.match(memberEntryPath(incomplete, locale, `/proto/core/${locale}/my${suffix}`)!, /scenario=backfill/);
    }
  }
});

test('기존 회원은 신청 내역과 스터디 일정을 볼 수 있지만 신규 신청과 다른 회원 기능은 보충 입력이 필요하다', () => {
  const legacy = { ...PREVIEW_USER, realName: null };
  const newUser = { ...legacy, onboardingCompletedAt: null };
  assert.equal(canViewRegistrations(legacy), true);
  assert.equal(canViewRegistrations(PREVIEW_USER), true);
  assert.equal(canViewRegistrations(null), false);
  assert.equal(canViewRegistrations(newUser), false);
  for (const locale of ['ko', 'en'] as const) {
    const base = `/proto/core/${locale}`;
    for (const suffix of ['/my/joined?status=active', '/my/joined/18/schedule?group=2#today', '/events/preview-event-live']) {
      const target = base + suffix;
      assert.equal(memberEntryPath(legacy, locale, target), null);
      assert.match(memberEntryPath(null, locale, target)!, /\/login\?/);
      assert.match(memberEntryPath(newUser, locale, target)!, /\/onboarding\?next=/);
    }
    for (const suffix of [
      '/events/demo?apply=1', '/studies/6?apply=1', '/my/joined?feedback=idea',
      '/my/joined/18/schedule/attendance', '/my/joined/18/schedule/retro', '/my/joined/18/schedule/notice',
      '/my/joined/18/schedule?feedback=idea', '/my/joined/18/attendance', '/my/feedbacks?write=1',
    ]) {
      assert.match(memberEntryPath(legacy, locale, base + suffix)!, /scenario=backfill/, suffix);
    }
  }
});

test('가입 후 신청·문의 의도는 원래 화면에서 이어가고 일반 가입은 디스코드 연결을 선택한다', () => {
  for (const locale of ['ko', 'en'] as const) {
    const base = `/proto/core/${locale}`;
    for (const suffix of [
      '/events/preview-event-coffee?from=home&apply=1#details', '/studies/6?apply=1',
      '/studies?feedback=idea', '/studies/6?feedback=idea', '/my/saved?feedback=idea',
      '/my/feedbacks?write=1', '/my/joined?feedback=idea', '/my/joined/18/schedule?group=2&feedback=idea',
    ]) {
      assert.equal(afterSignupPath(base + suffix, locale), base + suffix);
    }
    for (const suffix of ['', '/events/demo', '/studies/6', '/my/feedbacks', '/events/demo?apply=0']) {
      const next = base + suffix;
      assert.equal(afterSignupPath(next, locale), `${base}/onboarding?step=discord&next=${encodeURIComponent(next)}`);
    }
  }
});

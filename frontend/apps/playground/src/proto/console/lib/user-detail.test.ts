import assert from 'node:assert/strict';
import test from 'node:test';

import { filterParticipations, getUserDetail, summarizeUserDetail } from './user-detail';
import { consoleUsers } from './users';

test('getUserDetail returns null for deleted or unknown accounts', () => {
  assert.equal(getUserDetail('non-existent-user-id'), null);
});

test('captain detail includes owned studies and superAdmin status for alex', () => {
  const alex = getUserDetail('alex');
  assert.ok(alex);
  assert.equal(alex.superAdmin, true);
  assert.equal(alex.regionLabel, '미국/시애틀');
  assert.deepEqual(alex.loginProviders, ['Google']);
  assert.ok(alex.ownedStudies.length > 0);
});

test('legacy profile keeps job/region empty and provides discord nickname fallback', () => {
  const haesol = getUserDetail('activity-demo-old-completed');
  assert.ok(haesol);
  assert.equal(haesol.realName, null);
  assert.equal(haesol.jobTitle, null);
  assert.equal(haesol.regionLabel, null);
  assert.equal(haesol.legacyDiscordNickname, '김해솔/프론트/부산');
});

test('onboarding incomplete user has empty profile metadata and zero activity summary', () => {
  const pending = getUserDetail('activity-demo-unknown-login');
  assert.ok(pending);
  assert.equal(pending.onboardingCompletedAt, null);
  assert.equal(pending.timeZone, null);
  assert.equal(pending.marketingConsent, null);
  const summary = summarizeUserDetail(pending);
  assert.equal(summary.activeCount, 0);
  assert.equal(summary.totalParticipations, 0);
  assert.equal(summary.totalEventsCount, 0);
  assert.equal(summary.feedbackCount, 0);
  assert.equal(summary.unreviewedFeedbackCount, 0);
});

test('showcase navigator crew includes R1 club (early-bird) attendance rate and supports filtering', () => {
  const nav = consoleUsers.find((u) => u.navigatorOf.length >= 2);
  assert.ok(nav);
  const detail = getUserDetail(nav.id);
  assert.ok(detail);
  assert.equal(detail.regionLabel?.includes(' / '), false);
  assert.ok(detail.participations.some((p) => p.kind === 'STUDY'));
  const clubs = detail.participations.filter((p) => p.kind === 'CLUB');
  assert.ok(clubs.length > 0);
  assert.ok(clubs.every((c) => c.title.includes('얼리버드') && !c.attendanceSub));

  const active = filterParticipations(detail.participations, 'ACTIVE');
  const completed = filterParticipations(detail.participations, 'COMPLETED');
  const withdrawn = filterParticipations(detail.participations, 'WITHDRAWN');
  assert.ok(active.every((p) => p.status === 'ACTIVE' || p.status === 'PAUSED'));
  assert.ok(completed.every((p) => p.status === 'COMPLETED'));
  assert.ok(withdrawn.every((p) => p.status === 'WITHDRAWN'));
});

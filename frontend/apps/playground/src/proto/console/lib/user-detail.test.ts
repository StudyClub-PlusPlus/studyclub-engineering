import assert from 'node:assert/strict';
import test from 'node:test';

import { detailRoleBlockReason, filterParticipations, getUserDetail, summarizeUserDetail } from './user-detail';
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
  assert.ok(clubs.every((c) => c.title === '얼리버드' && !c.attendanceSub));
  assert.ok(detail.events.some((e) => e.status === 'CANCELLED' && e.cancelReason === 'SELF_CANCELLED'));
  assert.ok(detail.events.some((e) => e.status === 'CANCELLED' && e.cancelReason === 'EVENT_CANCELLED'));

  const active = filterParticipations(detail.participations, 'ACTIVE');
  const completed = filterParticipations(detail.participations, 'COMPLETED');
  const withdrawn = filterParticipations(detail.participations, 'WITHDRAWN');
  assert.ok(active.every((p) => p.status === 'ACTIVE'));
  assert.ok(completed.every((p) => p.status === 'COMPLETED'));
  assert.ok(withdrawn.every((p) => p.status === 'WITHDRAWN'));
});

test('summarizeUserDetail deduplicates uniqueStudyCount when captain owns and participates in same study', () => {
  const alex = getUserDetail('alex');
  assert.ok(alex);
  const ownedStudy = alex.ownedStudies[0];
  assert.ok(ownedStudy);
  const overlapping = {
    ...alex,
    participations: [
      {
        studyId: ownedStudy.studyId,
        title: ownedStudy.title,
        kind: ownedStudy.kind,
        groupName: '목요일반',
        role: 'MEMBER' as const,
        status: 'ACTIVE' as const,
        attendanceMain: '90%',
        attendanceSub: '(9/10)',
        period: '2026-10-01 ~',
      },
    ],
  };
  const summary = summarizeUserDetail(overlapping);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.uniqueStudyCount, alex.ownedStudies.length);
});

test('detailRoleBlockReason enforces all 5 priority rules including super admin', () => {
  assert.match(
    detailRoleBlockReason({
      isSelf: true,
      targetRole: 'captain',
      captainCount: 2,
      targetIsSuperAdmin: true,
      actorIsSuperAdmin: true,
      ownsOngoingStudy: true,
    }) ?? '',
    /자기 역할/,
  );
  assert.match(
    detailRoleBlockReason({
      isSelf: false,
      targetRole: 'captain',
      captainCount: 2,
      targetIsSuperAdmin: true,
      actorIsSuperAdmin: true,
      ownsOngoingStudy: false,
    }) ?? '',
    /최고 관리자입니다/,
  );
  assert.match(
    detailRoleBlockReason({
      isSelf: false,
      targetRole: 'captain',
      captainCount: 2,
      targetIsSuperAdmin: false,
      actorIsSuperAdmin: false,
      ownsOngoingStudy: false,
    }) ?? '',
    /최고 관리자만/,
  );
  assert.match(
    detailRoleBlockReason({
      isSelf: false,
      targetRole: 'captain',
      captainCount: 2,
      targetIsSuperAdmin: false,
      actorIsSuperAdmin: true,
      ownsOngoingStudy: true,
    }) ?? '',
    /바꾸세요/,
  );
  assert.equal(
    detailRoleBlockReason({
      isSelf: false,
      targetRole: 'crew',
      captainCount: 2,
      targetIsSuperAdmin: false,
      actorIsSuperAdmin: false,
      ownsOngoingStudy: false,
    }),
    null,
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';

import { detailRoleBlockReason, filterParticipations, getUserDetail, summarizeUserDetail } from './user-detail';
import { consoleUsers } from './users';
import { LIFECYCLE_LABEL } from '../components/lifecycle';

test('getUserDetail returns null for deleted or unknown accounts', () => {
  assert.equal(getUserDetail('non-existent-user-id'), null);
});

test('프로필을 채워도 연동된 캡틴의 별명을 표시하고 직군은 풀네임으로 보여 준다', () => {
  const alex = getUserDetail('alex');
  assert.ok(alex);
  assert.equal(alex.superAdmin, true);
  assert.equal(alex.regionLabel, '미국/시애틀');
  assert.equal(alex.jobTitle, '프로덕트 매니저 · 기획');
  assert.equal(alex.discordNickname, '서준호/PM/시애틀');
  assert.deepEqual(alex.loginProviders, ['Google']);
  assert.ok(alex.ownedStudies.length > 0);
});

test('보충 전 회원은 프로필을 비워 두고 디스코드 연동 상태에 따라 별명만 표시한다', () => {
  const haesol = getUserDetail('activity-demo-old-completed');
  assert.ok(haesol);
  assert.equal(haesol.realName, null);
  assert.equal(haesol.jobTitle, null);
  assert.equal(haesol.regionLabel, null);
  assert.equal(haesol.discordNickname, '김해솔/프론트/부산');
  assert.equal(getUserDetail('robin')?.discordNickname, null);
  const unlinked = getUserDetail('activity-demo-login');
  assert.ok(unlinked?.realName);
  assert.equal(unlinked.discordNickname, null);
});

test('온보딩 전에는 연동했어도 빈 별명을 빼고 프로필과 활동 이력을 비워 둔다', () => {
  const pending = getUserDetail('activity-demo-unknown-login');
  assert.ok(pending);
  assert.equal(pending.onboardingCompletedAt, null);
  assert.equal(pending.timeZone, null);
  assert.equal(pending.discordNickname, null);
  assert.equal(pending.marketingConsent, null);
  const summary = summarizeUserDetail(pending);
  assert.equal(summary.activeCount, 0);
  assert.equal(summary.totalParticipations, 0);
  assert.equal(summary.totalEventsCount, 0);
  assert.equal(summary.feedbackCount, 0);
  assert.equal(summary.unreviewedFeedbackCount, 0);
});

test('다음 달 공개 전 기수와 이번 달 기수 모두 월말까지 표시하고 참여 건수에 포함한다', () => {
  const nav = consoleUsers.find((u) => u.navigatorOf.length >= 2);
  assert.ok(nav);
  const detail = getUserDetail(nav.id);
  assert.ok(detail);
  assert.equal(detail.regionLabel?.includes(' / '), false);
  assert.ok(detail.participations.some((p) => p.kind === 'STUDY'));
  const clubs = detail.participations.filter((p) => p.kind === 'CLUB');
  assert.deepEqual(clubs.map((c) => c.period), [
    '2027-01-01 ~ 2027-01-31',
    '2026-12-01 ~ 2026-12-31',
    '2026-11-01 ~ 2026-11-30',
  ]);
  assert.equal(clubs[0]?.attendanceMain, '—');
  const summary = summarizeUserDetail({ ...detail, participations: clubs });
  assert.equal(summary.activeCount, 2);
  assert.equal(summary.uniqueStudyCount, 3);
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

test('현재 마케팅 수신 기록이 없는 예시는 날짜 없는 미동의로 표시한다', () => {
  assert.deepEqual(getUserDetail('activity-demo-unknown-end')?.marketingConsent, { agreed: false, date: null });
});

test('summarizeUserDetail deduplicates uniqueStudyCount when captain owns and participates in same study', () => {
  const alex = getUserDetail('alex');
  assert.ok(alex);
  const ownedStudy = alex.ownedStudies.find((s) => s.kind === 'STUDY');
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

test('담당 클럽과 참여 기수는 같은 달이면 한 번만 세고 동일한 기간을 표시한다', () => {
  const alex = getUserDetail('alex')!;
  const carried = getUserDetail('ai-paper-study-c2')!.participations.find((p) => p.kind === 'CLUB')!;
  const owned = alex.ownedStudies.find((s) => s.studyId === carried.studyId)!;
  assert.equal(owned.period, '2027-01-01 ~ 2027-01-31');
  const summary = summarizeUserDetail({ ...alex, ownedStudies: [owned], participations: [carried] });
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.ownedOngoingCount, 1);
  assert.equal(summary.uniqueStudyCount, 1);
  assert.equal(LIFECYCLE_LABEL.OPEN, '시작 전');
});

test('권한 변경 뒤 상세를 다시 조회해도 같은 회원의 별명과 원래 시연 데이터는 유지한다', () => {
  const before = getUserDetail('activity-demo-old-completed')!;
  const promoted = getUserDetail(before.user.id, 'captain')!;
  assert.equal(promoted.user.account, 'captain');
  assert.equal(promoted.discordNickname, before.discordNickname);
  assert.equal(getUserDetail(before.user.id)?.user.account, 'crew');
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

import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const temp = await mkdtemp(path.join(tmpdir(), 'notification-preview-'));
const values = new Map();
globalThis.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
};
try {
  await build({ entryPoints: [path.resolve(root, '../../packages/mock/src/data/event-preview.ts')], outfile: path.join(temp, 'events.mjs'), bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  await build({ entryPoints: [path.join(root, 'src/proto/events/examples.ts')], outfile: path.join(temp, 'event-examples.mjs'), bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  const { createEventPreviewState, EVENT_PREVIEW_MEMBER } = await import(pathToFileURL(path.join(temp, 'events.mjs')));
  const { populateEventExamples } = await import(pathToFileURL(path.join(temp, 'event-examples.mjs')));
  const eventState = createEventPreviewState(new Date(), await readFile(path.join(root, 'src/proto/mail/templates/event-announcement-email.html'), 'utf8'));
  const workspaceKey = 'studyclub-event-preview-v1';
  const workspace = populateEventExamples(eventState, eventState);
  values.set(workspaceKey, JSON.stringify(workspace));
  await build({ entryPoints: [path.join(root, 'src/proto/core/lib/notifications.ts')], outfile: path.join(temp, 'model.mjs'), bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  const { loadNotifications, saveNotifications, markNotificationRead, filterNotifications, notificationKey, notificationFeedbackExamples, notificationHref, NOTIFICATION_KINDS, NOTIFICATION_FILTERS, notificationFiltersFor, notificationsForRole, visibleNotifications, captureUnreadNotifications, markCapturedNotificationsRead, mergeNotificationReadState } = await import(pathToFileURL(path.join(temp, 'model.mjs')));
  const rows = loadNotifications(0);
  assert.equal(rows.length, 39);
  assert.equal(rows.filter((row) => !row.readAt).length, 21);
  assert.deepEqual(loadNotifications(0), rows, 'Opening the inbox preserves all unread states and timestamps');
  assert.deepEqual(loadNotifications(22), [], 'Another account must not see the preview persona’s notifications');
  assert.equal(loadNotifications(-1001).length, 39, 'Login/Discord demo persona receives examples too');
  assert.deepEqual(new Set(rows.map((row) => row.kind)), new Set(NOTIFICATION_KINDS));
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length, 'Each scenario has an independent read state');
  for (const row of rows.filter((row) => row.kind === 'event' && !row.id.endsWith('-unavailable'))) {
    const event = eventState.events.find((item) => `/events/${item.id}` === row.target);
    assert.ok(event, `Destination exists for ${row.id}`);
    assert.equal(row.context.ko, event.title);
  }
  for (const [key, expected] of Object.entries({ pending: 'PENDING', 'confirmed-online': 'CONFIRMED', 'confirmed-offline': 'CONFIRMED', 'link-pending': 'CONFIRMED', declined: 'DECLINED', 'registration-cancelled': 'CANCELLED' })) {
    const id = `preview-event-notification-${key}`;
    const registration = eventState.registrations.find((row) => row.eventId === id && row.memberId === EVENT_PREVIEW_MEMBER.memberId);
    assert.equal(registration?.status, expected, `Notification matches the member’s destination state: ${key}`);
  }
  assert.ok(eventState.events.find((event) => event.id === 'preview-event-notification-confirmed-online').onlineUrl);
  assert.equal(eventState.events.find((event) => event.id === 'preview-event-notification-link-pending').onlineUrl, '');
  const studyRows = filterNotifications(rows, false, 'study');
  const additions = ['kickoff-added', 'kickoff-rescheduled', 'kickoff-attendance', 'club-completed']
    .map((key) => studyRows.find((row) => row.id === 'notification-scenario-' + key));
  assert.ok(additions.every(Boolean), '킥오프와 클럽 완주 예시는 스터디 필터에서 보인다');
  const [added, moved, personal, cohort] = additions;
  assert.equal(added.target, moved.target);
  assert.equal(added.context.ko, moved.context.ko);
  assert.doesNotMatch(added.context.ko, / · /, '공통 일정에는 분반명 미표시');
  assert.match(personal.context.ko, /목요일반/, '개인 출결은 소속 분반을 표시');
  assert.equal(personal.target, added.target + '/attendance');
  for (const row of [added, moved, personal]) {
    assert.match(row.message.ko, /^킥오프/);
    assert.doesNotMatch(row.context.ko, /킥오프반|킥오프 반|0회차/);
  }
  assert.equal(cohort.context.ko, 'WeeklyX');
  assert.equal(cohort.message.ko, '2026년 8월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.');
  assert.equal(cohort.message.en, 'You completed the August 2026 cohort. View your history in My study room.');
  assert.equal(cohort.target, '/my/joined?status=ended');
  assert.deepEqual(studyRows.filter((row) => row.context.ko === cohort.context.ko), [cohort]);
  const previousClub = { ...cohort, context: { ko: '얼리버드', en: 'Early Bird' }, readAt: cohort.createdAt };
  values.set(notificationKey(0), JSON.stringify(rows.map((row) => row === cohort ? previousClub : row)));
  assert.deepEqual(loadNotifications(0).find((row) => row.id === cohort.id), { ...cohort, readAt: previousClub.readAt },
    '기존 완주 예시도 크루로 참여한 클럽으로 갱신하고 읽음 상태와 생성 시각은 보존한다');
  const oldInbox = rows.filter((row) => !additions.includes(row)).map((row) => ({ ...row, readAt: row.createdAt }));
  values.set(notificationKey(0), JSON.stringify(oldInbox));
  const upgraded = loadNotifications(0);
  assert.equal(upgraded.length, rows.length);
  assert.deepEqual(upgraded.filter((row) => oldInbox.some((old) => old.id === row.id)), oldInbox);
  assert.deepEqual(loadNotifications(0), upgraded, '기존 알림과 읽음 상태를 유지하고 새 예시는 한 번만 추가한다');
  values.set(notificationKey(0), JSON.stringify(rows));
  const management = rows.find((row) => row.kind === 'management');
  const managementUrl = new URL(notificationHref(management, 'ko'), 'https://preview.example');
  assert.ok(managementUrl.pathname.startsWith('/proto/console/studies/'));
  assert.equal(managementUrl.searchParams.get('tab'), 'crew');
  assert.equal(managementUrl.searchParams.get('notification'), management.id);
  assert.ok(rows.filter((row) => row.id.endsWith('-unavailable')).every((row) => row.readAt === null));
  const announcements = rows.filter((row) => row.eventMailId && !row.eventCancellation);
  assert.equal(announcements.length, 1, 'Operator announcements open the specific sent email');
  assert.equal(new Set(announcements.map((row) => row.eventMailId)).size, 1);
  assert.ok(announcements.every((row) => row.message.ko === '행사 안내가 도착했어요.' && row.eventMail?.body && row.eventMail?.subject));
  assert.ok(announcements.every((row) => row.eventMail.format === 'HTML'), 'Use the same HTML template as the event workspace');
  assert.deepEqual(NOTIFICATION_FILTERS, ['study', 'event', 'feedback', 'account', 'management']);
  assert.deepEqual(notificationFiltersFor('ADMIN'), NOTIFICATION_FILTERS);
  for (const role of ['MEMBER', 'LEADER', 'navigator', undefined, 'UNKNOWN']) {
    assert.deepEqual(notificationFiltersFor(role), ['study', 'event', 'feedback', 'account'], '캡틴 외 역할은 운영 카테고리 숨김');
    const permitted = notificationsForRole(rows, role);
    assert.equal(permitted.length, 38);
    assert.ok(!permitted.some((row) => row.kind === 'management'), '전체 목록과 헤더에도 운영 알림 노출 없음');
    const unreadManagement = { ...management, readAt: null };
    const roleRows = rows.map((row) => row.id === management.id ? unreadManagement : row);
    const marked = markCapturedNotificationsRead(roleRows, captureUnreadNotifications(notificationsForRole(roleRows, role)));
    assert.equal(marked.find((row) => row.id === management.id).readAt, null, '숨긴 운영 알림은 모두 읽음 대상에서도 제외');
    assert.equal(notificationsForRole(marked, role).filter((row) => !row.readAt).length, 0);
    assert.equal(roleRows.length, rows.length, '역할별 숨김은 저장된 알림을 삭제하지 않음');
  }
  assert.deepEqual(notificationsForRole(rows, 'ADMIN'), rows, '캡틴은 본인 저장함의 운영 알림까지 조회');
  const managementOnly = [{ ...management, readAt: null }];
  assert.equal(captureUnreadNotifications(notificationsForRole(managementOnly, 'MEMBER')).ids.length, 0);
  assert.equal(captureUnreadNotifications(notificationsForRole(managementOnly, 'ADMIN')).ids.length, 1);

  assert.equal(filterNotifications(rows, false, 'study').length, rows.filter((row) => ['notice', 'participation', 'schedule'].includes(row.kind)).length, '스터디 필터는 공지·활동·일정을 모두 포함');
  const noMailCancellation = rows.find((row) => row.id === 'notification-scenario-event-cancelled-no-mail');
  assert.equal(rows.filter((row) => row.eventCancellation).length, 2, '서로 다른 행사로 두 취소 사례를 상시 제공');
  assert.equal(noMailCancellation.eventMailId, undefined, '메일 없는 취소 예시는 상세 이동');
  assert.equal(noMailCancellation.eventMail, undefined);
  const noMailEventId = noMailCancellation.target.replace('/events/', '');
  assert.equal(workspace.events.find((event) => event.id === noMailEventId).status, 'CANCELLED');
  assert.ok(!workspace.mails.some((mail) => mail.eventId === noMailEventId && (mail.kind === 'OPERATOR' || mail.id.endsWith('-cancelled'))), '취소만 한 행사에 안내·신청 취소메일을 자동으로 만들지 않음');
  const priorExamples = rows.filter((row) => row.id !== noMailCancellation.id);
  values.set(notificationKey(0), JSON.stringify(priorExamples));
  const migratedCancellation = loadNotifications(0);
  assert.equal(migratedCancellation.length, 39);
  for (const row of priorExamples) assert.deepEqual(migratedCancellation.find((entry) => entry.id === row.id), row, '추가 예시가 기존 이력을 바꾸지 않음');
  assert.deepEqual(loadNotifications(0), migratedCancellation, '새 취소 예시는 한 번만 추가');
  values.set(notificationKey(0), JSON.stringify(rows));
  const cancellation = rows.find((row) => row.id === 'notification-example-18');
  assert.ok(cancellation.eventMail?.body.includes('우천'), '취소 알림에서 본인에게 보낸 취소메일 원문 조회');
  const beforeCancelMail = rows.map((row) => {
    if (row.id !== cancellation.id) return row;
    const withoutMail = { ...row };
    delete withoutMail.eventMailId;
    delete withoutMail.eventMail;
    return withoutMail;
  });
  values.set(notificationKey(0), JSON.stringify(beforeCancelMail));
  const noMailWorkspace = workspace.mails.filter((mail) => mail.audience !== 'CANCELLED_ACTIVE');
  assert.equal(loadNotifications(0, noMailWorkspace).find((row) => row.id === cancellation.id).eventMailId, undefined, '취소메일 보내기 전에는 행사 상세 이동');
  const afterCancelMail = loadNotifications(0, workspace.mails);
  assert.equal(afterCancelMail.length, rows.length, '취소메일 연결은 새 알림을 추가하지 않음');
  assert.equal(afterCancelMail.find((row) => row.id === cancellation.id).createdAt, cancellation.createdAt);
  assert.equal(afterCancelMail.find((row) => row.id === cancellation.id).readAt, cancellation.readAt);
  assert.ok(afterCancelMail.find((row) => row.id === cancellation.id).eventMailId);
  assert.deepEqual(loadNotifications(0, [...workspace.mails, { ...workspace.mails.find((mail) => mail.id === cancellation.eventMailId), id: 'new-cancellation-mail', body: '나중에 보낸 안내' }]), afterCancelMail, '새 취소메일도 최초 연결 원문과 읽음을 덮지 않음');
  values.set(notificationKey(0), JSON.stringify(beforeCancelMail));
  const otherRecipientMails = workspace.mails.map((mail) => mail.audience === 'CANCELLED_ACTIVE' ? { ...mail, recipients: ['someone@example.com'], deliveries: [] } : mail);
  assert.equal(loadNotifications(0, otherRecipientMails).find((row) => row.id === cancellation.id).eventMailId, undefined, '다른 사람에게만 보낸 취소메일은 연결하지 않음');
  values.set(notificationKey(0), JSON.stringify(rows));
  const now = Date.now();
  const aged = { ...rows[0], id: 'expired', createdAt: new Date(now - 90 * 86400000).toISOString(), readAt: null };
  const recent = { ...aged, id: 'recent', createdAt: new Date(now - 90 * 86400000 + 1).toISOString() };
  const lateArrival = { ...rows[0], id: 'later-arrival', createdAt: new Date(now).toISOString(), readAt: null };
  const backfilled = { ...rows[0], id: 'backfilled-after-click', createdAt: new Date(now - 86400000).toISOString(), readAt: null };
  const source = [...rows, aged, recent];
  assert.ok(!visibleNotifications(source, now).some((row) => row.id === aged.id), '정확히 90일 된 알림은 노출 제외');
  assert.ok(visibleNotifications(source, now).some((row) => row.id === recent.id), '90일 직전은 노출');
  const batch = captureUnreadNotifications(source, now);
  const bulk = markCapturedNotificationsRead([...source, lateArrival], batch);
  assert.equal(bulk.find((row) => row.id === aged.id).readAt, null, '노출 기간 밖 데이터는 변경하지 않음');
  assert.equal(bulk.find((row) => row.id === lateArrival.id).readAt, null, '실행 뒤 도착한 알림은 안 읽음');
  assert.ok(visibleNotifications(bulk, now).filter((row) => row.id !== lateArrival.id).every((row) => row.readAt));
  assert.deepEqual(markCapturedNotificationsRead(bulk, batch), bulk, '같은 범위 재시도도 새 알림을 읽지 않음');
  assert.equal(mergeNotificationReadState(rows, [...rows, lateArrival]).length, rows.length + 1, '다른 탭에서 도착한 알림을 보존');
  assert.equal(bulk.length, source.length + 1, '읽음은 삭제가 아님');
  assert.equal(markCapturedNotificationsRead([...source, backfilled], batch).find((row) => row.id === backfilled.id).readAt, null, '과거 발생 시각으로 늦게 복구된 알림도 최초 모두 읽음 대상에 추가하지 않는다');
  const firstMail = announcements.find((row) => row.id === 'notification-example-2');
  const legacyAnnouncementRows = rows.map((row) => row.id === firstMail.id
    ? { ...row, target: '/events/preview-event-community', eventMailId: 'example-mail-preview-event-community-batch-all-1', eventMail: { ...row.eventMail, body: '예전 공통 본문' } }
    : row);
  values.set(notificationKey(0), JSON.stringify(legacyAnnouncementRows));
  assert.deepEqual(loadNotifications(0), rows, '안내 예시는 실제 본인 발송 건으로 옮기고 시각·읽음·다른 알림은 보존한다');
  const assigned = rows.find((row) => row.id === 'notification-scenario-presenter-assigned');
  const removed = rows.find((row) => row.id === 'notification-scenario-presenter-removed');
  const legacyRows = rows.filter((row) => row.id !== removed.id).map((row) => row.id === assigned.id
    ? { ...row, id: 'notification-scenario-presenter-updated', message: { ko: '회차 발표자 정보가 변경되었어요.', en: 'Presenters changed.' }, readAt: '2026-12-02T12:00:00Z' }
    : row.id === 'notification-scenario-event-link-updated'
      ? { ...row, message: { ko: '온라인 참여 링크가 업데이트되었어요.', en: 'The online joining link was updated.' } }
      : row);
  values.set(notificationKey(0), JSON.stringify(legacyRows));
  const recipientMigration = loadNotifications(0);
  assert.equal(recipientMigration.length, 39);
  assert.equal(recipientMigration.filter((row) => !row.readAt).length, legacyRows.filter((row) => !row.readAt).length, 'Adding a historical removal example preserves unread count');
  assert.equal(recipientMigration.find((row) => row.id === assigned.id).readAt, '2026-12-02T12:00:00Z');
  assert.equal(recipientMigration.find((row) => row.id === assigned.id).createdAt, assigned.createdAt);
  assert.ok(!recipientMigration.some((row) => row.id === 'notification-scenario-presenter-updated'));
  assert.deepEqual(loadNotifications(0), recipientMigration, 'Repeat loads do not add duplicate removal examples or reset timestamps');
  for (const row of legacyRows.filter((item) => !['notification-scenario-presenter-updated', 'notification-scenario-event-link-updated'].includes(item.id))) {
    assert.deepEqual(recipientMigration.find((item) => item.id === row.id), row, 'Unrelated stored notifications remain intact');
  }
  values.set(notificationKey(22), JSON.stringify(legacyRows));
  assert.deepEqual(loadNotifications(22), legacyRows, 'Demo migration never changes another account');
  values.delete(notificationKey(22));
  values.set(notificationKey(0), JSON.stringify(rows));
  const retiredIds = ['event-live', 'event-finished', 'event-full', 'study-withdrawn', 'club-continued'].map((key) => `notification-scenario-${key}`);
  assert.ok(!rows.some((row) => retiredIds.includes(row.id)), 'Excluded notification types are not seeded');
  const storedBeforeRemoval = [...rows, ...retiredIds.map((id) => ({ ...rows[0], id }))];
  values.set(notificationKey(0), JSON.stringify(storedBeforeRemoval));
  assert.deepEqual(loadNotifications(0), rows, 'Retire only the five stored examples and preserve all other read states and timestamps');
  assert.deepEqual(loadNotifications(0), rows, 'Excluded examples do not return on reload');
  const duplicateIds = [...Array.from({ length: 30 }, (_, i) => i + 1).filter((id) => ![1, 2, 3, 5, 18].includes(id)).map((id) => `notification-example-${id}`), 'notification-scenario-event-link-pending'];
  assert.ok(!rows.some((row) => duplicateIds.includes(row.id)), 'Each repeated function has one representative example');
  values.set(notificationKey(0), JSON.stringify([...rows, ...duplicateIds.map((id) => ({ ...rows[0], id }))]));
  assert.deepEqual(loadNotifications(0), rows, 'Removing stored duplicates preserves the retained examples and their read states');
  assert.deepEqual(loadNotifications(0), rows, 'Repeated loads do not restore duplicates');
  const previousAttendanceCopy = {
    updated: { ko: '3회차가 출석 처리되었어요.', en: 'Session 3 was marked as present.' },
    late: { ko: '4회차가 지각 처리되었어요.', en: 'Session 4 was marked as late.' },
    absent: { ko: '2회차가 결석 처리되었어요.', en: 'Session 2 was marked as absent.' },
    excused: { ko: '1회차가 휴가 처리되었어요.', en: 'Session 1 was marked as excused.' },
    corrected: { ko: '3회차 출석 기록이 결석에서 출석으로 정정되었어요.', en: 'Your attendance for session 3 was corrected from absent to present.' },
  };
  const previousAttendanceRows = rows.map((row) => {
    const suffix = row.id.replace('notification-scenario-attendance-', '');
    return previousAttendanceCopy[suffix] ? { ...row, message: previousAttendanceCopy[suffix] } : row;
  });
  values.set(notificationKey(0), JSON.stringify(previousAttendanceRows));
  assert.deepEqual(loadNotifications(0), rows, 'All stored attendance examples migrate without changing IDs, timestamps, read states or other notifications');
  assert.deepEqual(loadNotifications(0), rows, 'Attendance copy migration is idempotent');
  const diffAttendanceRows = rows.map((row) => row.id === 'notification-scenario-attendance-corrected'
    ? { ...row, message: { ko: '3회차 출결 기록이 결석에서 출석으로 변경되었어요.', en: 'Your attendance record for session 3 was changed from absent to present.' } }
    : row);
  values.set(notificationKey(0), JSON.stringify(diffAttendanceRows));
  assert.deepEqual(loadNotifications(0), rows, 'Previous before/after attendance copy migrates to unified single-sentence copy');
  values.set(notificationKey(42), JSON.stringify(previousAttendanceRows));
  assert.deepEqual(loadNotifications(42), previousAttendanceRows, 'Real account notification content is not rewritten by preview migrations');
  const attendanceIds = ['late', 'absent', 'excused'].map((status) => `notification-scenario-attendance-${status}`);
  const oldAttendanceRows = rows.filter((row) => !attendanceIds.includes(row.id)).map((row) => row.id === 'notification-scenario-attendance-updated'
    ? { ...row, message: { ko: '내 출석 기록이 업데이트되었어요.', en: 'Your attendance record was updated.' } }
    : row);
  values.set(notificationKey(0), JSON.stringify(oldAttendanceRows));
  const detailedAttendanceRows = loadNotifications(0);
  assert.equal(detailedAttendanceRows.length, rows.length);
  assert.equal(detailedAttendanceRows.filter((row) => !row.readAt).length, oldAttendanceRows.filter((row) => !row.readAt).length, 'Attendance examples preserve the unread count');
  assert.deepEqual(loadNotifications(0), detailedAttendanceRows, 'Attendance examples are added only once');
  for (const row of oldAttendanceRows) {
    const actual = detailedAttendanceRows.find((item) => item.id === row.id);
    assert.equal(actual.createdAt, row.createdAt);
    assert.equal(actual.readAt, row.readAt);
  }
  values.set(notificationKey(0), JSON.stringify(rows));
  const retro = rows.find((row) => row.id === 'notification-scenario-retro-open');
  const retroUrl = new URL(notificationHref(retro, 'ko'), 'https://preview.example');
  assert.equal(retroUrl.searchParams.get('meeting'), 'claude-code-source-study-s3');
  assert.equal(retroUrl.searchParams.get('notification'), retro.id);
  const oldRetroRows = rows.map((row) => row.id === retro.id ? { ...row, target: row.target.split('?')[0], message: { ko: '지난 모임의 회고를 작성할 수 있어요.', en: 'You can write a retrospective for a recent session.' } } : row);
  values.set(notificationKey(0), JSON.stringify(oldRetroRows));
  assert.deepEqual(loadNotifications(0), rows, 'Adding a specific retrospective session preserves stored read states and timestamps');
  const oldScheduleRows = rows.map((row) => row.id === 'notification-example-5' ? { ...row, message: { ko: '회차 일정이 업데이트되었어요. 실습 일정을 확인해 주세요.', en: 'The session schedule was updated. Check your practice sessions.' } } : row);
  values.set(notificationKey(0), JSON.stringify(oldScheduleRows));
  assert.deepEqual(loadNotifications(0), rows, 'Clarifying the schedule copy preserves stored read states and timestamps');
  const firstSchedule = rows.find((row) => row.id === 'notification-scenario-initial-schedule');
  const oldFirstScheduleRows = rows.map((row) => row.id === firstSchedule.id
    ? { ...row, message: { ko: '우리 분반의 일정이 등록되었어요. 전체 일정을 확인해 주세요.', en: 'Your group schedule is ready. View the full schedule.' } }
    : row);
  values.set(notificationKey(0), JSON.stringify(oldFirstScheduleRows));
  assert.deepEqual(loadNotifications(0), rows, '첫 저장 묶음 문구 갱신은 ID·생성 시각·읽음·다른 알림을 보존');
  assert.deepEqual(loadNotifications(0), rows, '반복 조회로 최초 일정 예시를 추가하거나 시간을 갱신하지 않음');
  const readMail = markNotificationRead(rows, firstMail.id);
  assert.ok(filterNotifications(readMail, true, 'event', firstMail.id).some((row) => row.id === firstMail.id));
  assert.ok(!filterNotifications(readMail, true, 'event').some((row) => row.id === firstMail.id));
  assert.ok(filterNotifications(readMail, false, 'event').some((row) => row.id === firstMail.id));
  const oldRows = rows.map((original) => { const row = { ...original }; delete row.eventMailId; delete row.eventMail; return row.id === firstMail.id ? { ...row, message: { ko: '이전 안내 문구', en: 'Old wording' }, readAt: '2026-12-02T12:00:00Z' } : row; });
  const sentMail = { id: firstMail.eventMailId, eventId: firstMail.target.replace('/events/', ''), subject: '공통 제목', body: '공통 본문', format: 'TEXT', createdAt: '2026-12-02T10:00:00Z', deliveries: [
    { recipient: EVENT_PREVIEW_MEMBER.email, subject: '내 안내 제목', body: '내게 발송한 원문', format: 'TEXT' },
    { recipient: 'another@example.test', subject: '다른 수신자', body: '다른 사람의 본문', format: 'TEXT' },
  ] };
  values.set(workspaceKey, JSON.stringify({ mails: [sentMail] }));
  values.set(notificationKey(0), JSON.stringify(oldRows));
  const migrated = loadNotifications(0).find((row) => row.id === firstMail.id);
  assert.equal(migrated.eventMail.body, '내게 발송한 원문', 'Prefer this recipient’s sent copy, not another person’s');
  assert.equal(migrated.readAt, '2026-12-02T12:00:00Z', 'Updating preview copy does not reset read status');
  assert.equal(migrated.createdAt, firstMail.createdAt, 'Updating copy does not reorder notifications');
  values.set(workspaceKey, JSON.stringify({ mails: [{ ...sentMail, subject: '변경된 제목', body: '변경된 본문', deliveries: [] }] }));
  assert.equal(loadNotifications(0).find((row) => row.id === firstMail.id).eventMail.body, '내게 발송한 원문', 'Saved email remains stable when event workspace changes');
  values.set(notificationKey(0), JSON.stringify(oldRows));
  values.set(workspaceKey, JSON.stringify({ mails: [{ ...sentMail, eventId: 'another-event' }] }));
  const unavailableMail = loadNotifications(0).find((row) => row.id === firstMail.id);
  assert.equal(unavailableMail.eventMail, undefined, 'A mismatched or missing email is not replaced by another event’s content');
  assert.equal(unavailableMail.readAt, migrated.readAt);
  for (const deliveries of [[], sentMail.deliveries.filter((delivery) => delivery.recipient !== EVENT_PREVIEW_MEMBER.email)]) {
    values.set(notificationKey(0), JSON.stringify(oldRows));
    values.set(workspaceKey, JSON.stringify({ mails: [{ ...sentMail, deliveries }] }));
    const missingOwnMail = loadNotifications(0).find((row) => row.id === firstMail.id);
    assert.equal(missingOwnMail.eventMail, undefined, '본인 원문이 없으면 공통 본문이나 타인 원문으로 대체하지 않는다');
    assert.equal(missingOwnMail.readAt, migrated.readAt, '원문 조회 실패는 기존 읽음을 바꾸지 않는다');
  }
  values.delete(workspaceKey);
  values.set(notificationKey(0), JSON.stringify(rows));
  await build({ entryPoints: [path.join(root, 'src/proto/core/lib/notification-study-mail.ts')], outfile: path.join(temp, 'study-mail.mjs'), bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  const { renderNotificationStudyMail } = await import(pathToFileURL(path.join(temp, 'study-mail.mjs')));
  const studyTemplate = await readFile(path.join(root, 'src/proto/mail/templates/study-notice-email.html'), 'utf8');
  const studyMail = renderNotificationStudyMail(studyTemplate, rows[0], 'ko');
  assert.ok(studyMail.includes('AI 논문 스터디 · 목요일반'));
  assert.ok(studyMail.includes('href="/proto/core/ko/my/joined/1/schedule"'));
  assert.ok(studyMail.includes('href="https://arxiv.org/abs/1706.03762"'));
  assert.ok(!/\{\{(?:title|body|senderName|groupName|studyTitle)\}\}/.test(studyMail));
  const escaped = renderNotificationStudyMail(studyTemplate, { ...rows[0], notice: { ...rows[0].notice, body: { ko: '<script>alert(1)</script>\nhttps://example.com/?q="test"&a=1', en: '' } } }, 'ko');
  assert.ok(escaped.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!escaped.includes('<script>'));
  assert.ok(escaped.includes('href="https://example.com/?q=&quot;test&quot;&amp;a=1"'));
  const demoFeedback = notificationFeedbackExamples(-1001, 'Journey');
  assert.equal(demoFeedback.length, 1);
  assert.deepEqual(new Set(demoFeedback.map((item) => item.type)), new Set(['bug']));
  const feedbackAlerts = loadNotifications(-1001).filter((row) => row.kind === 'feedback');
  for (const example of demoFeedback) {
    assert.equal(example.author, 'Journey');
    const alert = feedbackAlerts.find((row) => row.target === `/my/feedbacks/${example.id}`);
    assert.equal(alert?.context.ko, example.title);
    assert.equal(alert?.createdAt, example.reply.at);
  }
  assert.deepEqual(notificationFeedbackExamples(22, 'Another member'), []);
  const read = markNotificationRead(rows, rows[0].id, '2026-12-01T12:00:00Z');
  assert.equal(rows[0].readAt, null, 'Original state stays immutable');
  assert.equal(read.length, 39, 'Read does not mean delete');
  assert.equal(filterNotifications(read, true, 'all').length, 20);
  assert.ok(filterNotifications(read, true, 'notice', rows[0].id).some((row) => row.id === rows[0].id), 'Keep an opened notice visible until its dialog closes');
  assert.ok(!filterNotifications(read, true, 'notice').some((row) => row.id === rows[0].id));
  assert.deepEqual(markNotificationRead(read, rows[0].id), read, 'Acknowledgement is idempotent');
  for (const kind of NOTIFICATION_KINDS) {
    assert.ok(filterNotifications(read, true, kind).every((row) => row.kind === kind && !row.readAt));
  }
  assert.ok(saveNotifications(0, read));
  assert.deepEqual(loadNotifications(0), read, 'Read state survives reload');
  assert.equal(loadNotifications(-1001)[0].readAt, null, 'Demo personas also have separate read states');
  assert.deepEqual(filterNotifications([...read].reverse(), false, 'all'), read, 'Latest-first sorting is stable');
  const allRead = read.reduce((current, row) => markNotificationRead(current, row.id), read);
  assert.deepEqual(filterNotifications(allRead, true, 'all'), []);
  values.set(notificationKey(0), '{bad json');
  assert.equal(loadNotifications(0).length, 39, 'A damaged local fixture can be recovered');
  await build({ entryPoints: [path.join(root, 'src/proto/core/lib/me.ts')], outfile: path.join(temp, 'member.mjs'), bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' });
  const { seedDemoData, getApplications } = await import(pathToFileURL(path.join(temp, 'member.mjs')));
  const original = [{ studyId: 'early-bird-g3', appliedAt: '2026-08-25', status: 'accepted', region: 'US', motivation: '직접 수정한 신청' }];
  globalThis.window = { localStorage: globalThis.localStorage };
  try {
    values.set('sc_demo_seed', '15');
    values.set('sc_applications', JSON.stringify(original));
    seedDemoData();
    seedDemoData();
    const history = getApplications();
    assert.deepEqual(history.filter((item) => item.studyId !== 'weeklyx-g2'), original, '기존 데모 신청을 변경하지 않는다');
    assert.equal(history.filter((item) => item.studyId === 'weeklyx-g2').length, 1, '완주 알림의 8월 기수 이력을 한 번만 추가한다');
    values.set('sc_demo_seed', '16');
    const oldClub = { studyId: 'early-bird-g2', appliedAt: '2026-07-28', status: 'accepted', region: 'KR' };
    values.set('sc_applications', JSON.stringify([...original, oldClub]));
    seedDemoData();
    assert.deepEqual(getApplications(), history, '기존 캡틴용 완주 예시만 크루의 기수로 교체');
    values.set('sc_demo_seed', '16');
    const customized = { ...oldClub, motivation: '수정한 내 신청' };
    values.set('sc_applications', JSON.stringify([...original, customized]));
    seedDemoData();
    assert.ok(getApplications().some((app) => app.motivation === customized.motivation), '직접 수정한 참여 이력은 보존');
    values.set('sc_demo_seed', '15');
    values.set('sc_applications', '[]');
    seedDemoData();
    assert.deepEqual(getApplications(), [], '신규 회원에게 데모 참여 기록을 추가하지 않는다');
  } finally {
    delete globalThis.window;
  }
  globalThis.localStorage.setItem = () => { throw new Error('Storage blocked'); };
  assert.equal(saveNotifications(0, read), false, 'Persistence failure is reported');
  console.log('✓ 운영 권한·90일 모두 읽음·필터·계정 격리·행사 안내·기존 상태 보존·공통 킥오프·클럽 완주 이력');
} finally {
  await rm(temp, { recursive: true, force: true });
  delete globalThis.localStorage;
}

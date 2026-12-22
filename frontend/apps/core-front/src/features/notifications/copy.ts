import type { Locale } from '@studyclub/types';

import type { MeetingRef, NotificationCategory, NotificationItem, NotificationSubject } from './schemas';

/**
 * 알림 문장 — 서버는 문장을 저장하지 않고 `type` · `subject` · `payload` 만 준다. 이 파일이 spec 「문구 렌더링」 표를
 * 그대로 옮긴다. 문구 확정은 기획 소유라, 표와 PRD/POL 이 다르면 PRD/POL 을 따른다.
 */

type Copy = Record<Locale, string>;

const pick = (copy: Copy, locale: Locale) => copy[locale];

// ── 조사 ───────────────────────────────────────────────────────────────

// 숫자를 한국어로 읽었을 때 받침: 0 영 · 1 일(ㄹ) · 3 삼 · 6 육 · 7 칠(ㄹ) · 8 팔(ㄹ)
const DIGIT_FINAL: Record<string, 'none' | 'rieul' | 'other'> = {
  '0': 'other', '1': 'rieul', '2': 'none', '3': 'other', '4': 'none',
  '5': 'none', '6': 'other', '7': 'rieul', '8': 'rieul', '9': 'none',
};

/** 마지막 글자의 받침: 없음 · ㄹ · 그 밖. 한글이 아닌 끝 글자는 읽는 소리로 어림한다. */
function finalConsonant(word: string): 'none' | 'rieul' | 'other' {
  const last = word.trim().slice(-1);
  if (!last) return 'none';
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    if (jong === 0) return 'none';
    return jong === 8 ? 'rieul' : 'other';
  }
  if (last in DIGIT_FINAL) return DIGIT_FINAL[last];
  const lower = last.toLowerCase();
  if (lower === 'l' || lower === 'r') return 'rieul';
  if (lower === 'm' || lower === 'n') return 'other';
  return 'none';
}

/** 이/가 */
export function subjectParticle(word: string) {
  return word + (finalConsonant(word) === 'none' ? '가' : '이');
}

/** 을/를 */
export function objectParticle(word: string) {
  return word + (finalConsonant(word) === 'none' ? '를' : '을');
}

/** (으)로 — 받침이 없거나 ㄹ 이면 「로」 */
export function directionParticle(word: string) {
  return word + (finalConsonant(word) === 'other' ? '으로' : '로');
}

// ── 대상 줄 · 회차 ─────────────────────────────────────────────────────

export function subjectLine(subject: NotificationSubject, locale: Locale): string {
  switch (subject.kind) {
    case 'STUDY': {
      const title = subject.studyTitle ?? '';
      return subject.groupName ? `${title} · ${subject.groupName}` : title;
    }
    case 'EVENT':
      return subject.eventTitle ?? '';
    case 'FEEDBACK':
      return subject.feedbackTitle ?? '';
    case 'SERVICE':
      return pick({ ko: '스터디클럽', en: 'StudyClub' }, locale);
  }
}

/** 회차 표기. 킥오프는 「0회차」라고 하지 않는다. */
export function meetingLabel(meeting: MeetingRef, locale: Locale): string {
  if (meeting.meetingKind === 'KICKOFF') return locale === 'ko' ? '킥오프' : 'the kickoff';
  return locale === 'ko' ? `${meeting.meetingNumber}회차` : `session ${meeting.meetingNumber}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ATTENDANCE: Record<string, Copy> = {
  PRESENT: { ko: '출석', en: 'present' },
  LATE: { ko: '지각', en: 'late' },
  ABSENT: { ko: '결석', en: 'absent' },
  EXCUSED: { ko: '휴가', en: 'excused' },
};

const EVENT_FIELD: Record<string, Copy> = {
  TIME: { ko: '일시', en: 'time' },
  VENUE: { ko: '장소', en: 'venue' },
  ONLINE_URL: { ko: '온라인 참여 링크', en: 'online joining link' },
};

const EVENT_FIELD_SINGLE: Record<string, Copy> = {
  TIME: { ko: '행사 일정이 변경되었어요. 변경된 일시를 확인해 주세요.', en: 'The event schedule changed. Check the updated time.' },
  VENUE: { ko: '행사 장소 안내가 변경되었어요. 방문 전 위치를 확인해 주세요.', en: 'The venue information changed. Check it before travelling.' },
  ONLINE_URL: { ko: '온라인 참여 링크가 업데이트되었어요. 참여 링크를 확인해 주세요.', en: 'The online joining link was updated. Check the joining link.' },
};

const FEEDBACK_KIND: Record<string, Copy> = {
  QUESTION: { ko: '문의', en: 'support request' },
  BUG: { ko: '오류 신고', en: 'bug report' },
  IDEA: { ko: '개선 의견', en: 'suggestion' },
};

function englishList(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// ── 문장 ───────────────────────────────────────────────────────────────

/** 알림 한 줄의 본문 문장. */
export function notificationMessage(item: NotificationItem, locale: Locale): string {
  const ko = locale === 'ko';
  const group = item.subject.groupName ?? item.subject.studyTitle ?? '';
  switch (item.type) {
    case 'STUDY_NOTICE':
      return ko ? '새로운 공지가 도착했어요.' : 'You have a new study notice.';
    case 'STUDY_JOINED':
      return ko
        ? '스터디 신청이 완료되었어요. 참여 안내와 일정을 확인해 주세요.'
        : 'You have joined the study. View the participation details.';
    case 'STUDY_GROUP_ASSIGNED':
      return ko ? `참여 분반이 ${directionParticle(group)} 배정되었어요.` : `You were assigned to ${group}.`;
    case 'STUDY_GROUP_CHANGED':
      return ko
        ? `참여 분반이 ${directionParticle(group)} 변경되었어요. 일정을 확인해 주세요.`
        : `Your group changed to ${group}. Check the schedule.`;
    case 'NAVIGATOR_ASSIGNED':
      return ko
        ? `${group} 네비게이터로 지정되었어요. 일정과 출석을 관리할 수 있어요.`
        : `You were assigned as the ${group} navigator.`;
    case 'STUDY_COMPLETED': {
      if (item.subject.studyKind === 'CLUB') {
        const { cohortMonth } = item.payload;
        if (!cohortMonth) {
          return ko
            ? '클럽을 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.'
            : 'You completed the club. View your history in My study room.';
        }
        const [year, month] = cohortMonth.split('-');
        if (ko) return `${year}년 ${Number(month)}월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.`;
        const label = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', timeZone: 'UTC' })
          .format(new Date(`${cohortMonth}-01T00:00:00Z`));
        return `You completed the ${label} cohort. View your history in My study room.`;
      }
      return ko
        ? '스터디를 완주했어요! 내 스터디룸에서 참여 기록을 확인해 주세요.'
        : 'You completed the study! View your participation history.';
    }
    case 'MEETINGS_ADDED': {
      const { count, meetings } = item.payload;
      if (count >= 2) return ko ? `새 회차 ${count}개가 등록되었어요.` : `${count} new sessions were added.`;
      const label = meetingLabel(meetings[0], locale);
      if (meetings[0].meetingKind === 'KICKOFF') {
        return ko ? '킥오프 일정이 새로 등록되었어요. 일정표를 확인해 주세요.' : 'The kickoff was scheduled. Check the schedule.';
      }
      return ko
        ? `${subjectParticle(label)} 새로 등록되었어요. 일정표를 확인해 주세요.`
        : `A new session (${label}) was added. Check the schedule.`;
    }
    case 'MEETINGS_RESCHEDULED': {
      const { count, meetings } = item.payload;
      if (count >= 2)
        return ko
          ? `예정된 회차 ${count}개의 일정이 변경되었어요. 변경된 일시를 확인해 주세요.`
          : `The schedule for ${count} upcoming sessions has changed.`;
      if (!ko && meetings[0].meetingKind === 'KICKOFF') return 'The kickoff schedule changed. Check the new date and time.';
      const label = meetingLabel(meetings[0], locale);
      return ko
        ? `${label} 일정이 변경되었어요. 변경된 일시를 확인해 주세요.`
        : `The schedule for ${label} has changed. Check the updated date and time.`;
    }
    case 'MEETINGS_CANCELLED': {
      const { count, meetings } = item.payload;
      if (count >= 2)
        return ko
          ? `예정된 회차 ${count}개가 취소되었어요. 남은 일정을 확인해 주세요.`
          : `${count} upcoming sessions were cancelled.`;
      const label = meetingLabel(meetings[0], locale);
      return ko
        ? `${subjectParticle(label)} 취소되었어요. 남은 일정을 확인해 주세요.`
        : `${capitalize(label)} was cancelled. Check the remaining schedule.`;
    }
    case 'PRESENTER_ASSIGNED': {
      const label = meetingLabel(item.payload.meeting, locale);
      return ko
        ? `${label} 발표자로 지정되었어요. 발표 일정을 확인해 주세요.`
        : `You were assigned as the presenter for ${label}. Check your presentation schedule.`;
    }
    case 'PRESENTER_UNASSIGNED': {
      const label = meetingLabel(item.payload.meeting, locale);
      return ko ? `${label} 발표자 지정이 해제되었어요.` : `Your presenter assignment for ${label} was removed.`;
    }
    case 'ATTENDANCE_CHANGED': {
      // 단문 1종 — 이전 값(previousStatus)은 문장에 쓰지 않는다
      const label = meetingLabel(item.payload.meeting, locale);
      const status = pick(ATTENDANCE[item.payload.status], locale);
      return ko
        ? `${label} 출결 기록이 ${directionParticle(status)} 변경되었어요.`
        : `Your attendance record for ${label} was changed to ${status}.`;
    }
    case 'RETRO_OPENED': {
      const label = meetingLabel(item.payload.meeting, locale);
      return ko
        ? `${label} 회고를 작성할 수 있어요. 모임에서 느낀 점을 남겨 주세요.`
        : `You can write a retrospective for ${label}. Share your thoughts on the meeting.`;
    }
    case 'EVENT_REGISTRATION_PENDING':
      return ko ? '행사 신청이 접수되었어요. 운영진 확인을 기다려 주세요.' : 'Your event application is awaiting review.';
    case 'EVENT_REGISTRATION_CONFIRMED':
      if (item.payload.channel === 'ONLINE')
        return ko
          ? '온라인 참가가 확정되었어요. 참여 링크를 확인해 주세요.'
          : 'Your online attendance is confirmed. View the joining link.';
      return ko
        ? '오프라인 참가가 확정되었어요. 장소와 일정을 확인해 주세요.'
        : 'Your in-person attendance is confirmed. Check the venue and schedule.';
    case 'EVENT_REGISTRATION_DECLINED':
      return ko
        ? '이번 행사에 참여하기 어렵게 되었어요. 신청 결과를 확인해 주세요.'
        : 'Your event application was declined. View the result.';
    case 'EVENT_REGISTRATION_CANCELLED':
      return ko ? '행사 신청이 취소되었어요. 내 신청 내역을 확인해 주세요.' : 'Your event registration was cancelled.';
    case 'EVENT_ANNOUNCEMENT':
      return ko ? '행사 안내가 도착했어요.' : 'You have a new event announcement.';
    case 'EVENT_DETAILS_CHANGED': {
      const fields = item.payload.changedFields;
      if (fields.length === 1) return pick(EVENT_FIELD_SINGLE[fields[0]], locale);
      if (ko) {
        const names = fields.map((field) => EVENT_FIELD[field].ko).join('·');
        return `행사 ${subjectParticle(names)} 변경되었어요. 변경된 안내를 확인해 주세요.`;
      }
      return `The event ${englishList(fields.map((field) => EVENT_FIELD[field].en))} changed. Check the updated details.`;
    }
    case 'EVENT_CANCELLED':
      return ko ? '행사가 취소되었어요. 취소 안내를 확인해 주세요.' : 'The event was cancelled. Check the cancellation details.';
    case 'FEEDBACK_REPLIED': {
      const kind = FEEDBACK_KIND[item.payload.feedbackType];
      return ko ? `${kind.ko}에 답변이 도착했어요.` : `You have a reply to your ${kind.en}.`;
    }
    case 'WELCOME':
      return ko
        ? '스터디클럽에 오신 것을 환영해요! 내 정보와 연결 상태를 확인해 보세요.'
        : 'Welcome to StudyClub! Review your profile and connections.';
    case 'STUDY_APPLICATION_RECEIVED':
      return ko
        ? '담당 스터디에 새 신청이 도착했어요. 신청자를 확인해 주세요.'
        : 'A new application arrived for your study. View the applicants.';
  }
}

/** 종류 필터 이름 (spec 「카테고리」). */
export const CATEGORY_LABELS: Record<NotificationCategory, Copy> = {
  STUDY: { ko: '스터디', en: 'Studies' },
  EVENT: { ko: '행사', en: 'Events' },
  FEEDBACK: { ko: '문의', en: 'Support' },
  ACCOUNT: { ko: '계정', en: 'Account' },
  MANAGEMENT: { ko: '스터디 운영', en: 'Study management' },
};

/**
 * 원문 팝업의 보낸 사람. 행사 메일은 서버가 고정값을 주고 화면이 번역한다. 탈퇴한 작성자는 서버가 한국어 고정 문구를 주므로
 * `senderWithdrawn` 으로 화면 언어에 맞춘다.
 */
export function senderLabel(senderName: string, senderWithdrawn: boolean, locale: Locale) {
  if (senderWithdrawn) return locale === 'ko' ? '탈퇴한 회원' : 'Withdrawn member';
  if (senderName === 'STUDYCLUB_TEAM') return locale === 'ko' ? '스터디클럽 운영진' : 'StudyClub team';
  return senderName;
}

/** 「3분 전」 같은 상대 시각. 정확한 시각은 title 로 둔다. */
export function relativeAge(iso: string, locale: Locale, now = Date.now()) {
  const minutes = Math.max(1, Math.floor((now - Date.parse(iso)) / 60000));
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 1440) return format.format(-Math.floor(minutes / 60), 'hour');
  return format.format(-Math.floor(minutes / 1440), 'day');
}

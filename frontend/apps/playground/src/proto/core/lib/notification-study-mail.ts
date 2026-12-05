import type { Locale } from './content';
import type { PreviewNotification } from './notifications';

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

/** 기존 스터디 공지 메일 양식에 알림에 보관된 공지 내용을 넣는다. 작성자 입력은 HTML로 실행하지 않는다. */
export function renderNotificationStudyMail(template: string, row: PreviewNotification, locale: Locale) {
  const notice = row.notice;
  if (!notice) return '';
  const context = row.context[locale];
  // 예시의 context는 스터디명과 실제 분반명을 마지막 「 · 」로 구분한다.
  const groupAt = context.lastIndexOf(' · ');
  const values: Record<string, string> = {
    studyTitle: escapeHtml(groupAt < 0 ? context : context.slice(0, groupAt)),
    groupName: escapeHtml(groupAt < 0 ? '' : context.slice(groupAt + 3)),
    title: escapeHtml(notice.title[locale]),
    senderName: escapeHtml(notice.author),
    body: notice.body[locale].split(/(https?:\/\/[^\s]+)/g).map((part) => /^https?:\/\//.test(part)
      ? `<a href="${escapeHtml(part)}" target="_blank" rel="noreferrer">${escapeHtml(part)}</a>`
      : escapeHtml(part)).join(''),
  };
  return template.replace(/\{\{(studyTitle|groupName|title|senderName|body)\}\}/g, (_, key: string) => values[key])
    .replace('href="https://studyclub.life/my/joined"', `href="/proto/core/${locale}${row.target}"`);
}

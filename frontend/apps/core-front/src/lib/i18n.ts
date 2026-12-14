// 경량 i18n — 정적 UI 문자열 사전 (ko/en).
import type { L10n, Locale } from '@studyclub/types';

export const LOCALES: Locale[] = ['ko', 'en'];
export const DEFAULT_LOCALE: Locale = 'ko';

export function isLocale(v: string): v is Locale {
  return (LOCALES as string[]).includes(v);
}

/** L10n 객체에서 locale 값 뽑기 (ko fallback) */
export function t(value: L10n | undefined, locale: Locale): string {
  if (!value) return '';
  return value[locale] || value.ko || '';
}

type Dict = Record<string, L10n>;

export const MESSAGES: Dict = {
  'nav.home': { ko: '홈', en: 'Home' },
  'nav.studies': { ko: '스터디', en: 'Studies' },
  'nav.events': { ko: '행사', en: 'Events' },
  'nav.guide': { ko: '가이드', en: 'Guide' },
  'nav.notices': { ko: '공지', en: 'Notices' },
  'nav.about': { ko: '소개', en: 'About' },
  'nav.mentoring': { ko: '멘토링', en: 'Mentoring' },
  'nav.join': { ko: '디스코드 합류', en: 'Join Discord' },
  'nav.feedback': { ko: '문의·오류 신고', en: 'Contact · report a bug' },

  'issue.label': { ko: 'StudyClub · Vol.1', en: 'StudyClub · Vol.1' },

  'hero.eyebrow': { ko: 'StudyClub', en: 'StudyClub' },
  'hero.title': {
    ko: '미국·캐나다·한국이 함께하는\n글로벌 스터디클럽',
    en: 'A global study club++\nacross the US, Canada & Korea',
  },
  'hero.subtitle': {
    ko: '미국·캐나다·한국의 개발자 2,800여 명이 함께하는 글로벌 커뮤니티. 이력서·인터뷰·시스템 디자인부터 AI까지, 현직자와 함께 준비합니다.',
    en: 'A global community of 2,800+ engineers across the US, Canada, and Korea. From resumes and interviews to system design and AI, prepared together with working engineers.',
  },
  'hero.cta': { ko: '지금 합류하기', en: 'Join now' },
  'hero.cta_studies': { ko: '스터디 둘러보기', en: 'Browse studies' },

  // ── SEO 전용 문구 ─────────────────────────────────────────────────
  // 화면에 안 보이고 검색 결과·AI 답변에만 쓰인다. 그래서 화면 카피와 분리해 둔다 —
  // 화면 카피는 짧게 다듬느라 자주 바뀌는데, 여기는 키워드를 품고 길이를 지켜야 한다
  // (title ~60자, description ~155자를 넘기면 검색 결과에서 잘린다).
  'seo.site_description': {
    ko: '미국·캐나다·한국 개발자 2,800여 명이 모인 무료 온라인 스터디 커뮤니티예요. 이력서·코딩 인터뷰·시스템 디자인·AI 스터디로 현직자와 함께 해외취업을 준비해요.',
    en: 'A global study club of 2,800+ engineers across the US, Canada, and Korea. Free online study groups on resumes, coding interviews, system design, and AI, with working engineers.',
  },
  'seo.keywords': {
    ko: '스터디클럽, 스터디 클럽, 개발자 스터디, 개발자 커뮤니티, 코딩 인터뷰 스터디, 시스템 디자인 스터디, 이력서 스터디, AI 스터디, 알고리즘 스터디, 해외 취업 스터디',
    en: 'study club, developer study group, engineering community, coding interview prep, system design study, resume review, AI study group',
  },
  'seo.home_title': {
    ko: '개발자 스터디 모임 · 해외취업 준비 커뮤니티 | 스터디클럽',
    en: 'Free Coding Interview & System Design Study Groups | StudyClub',
  },
  // 탭 제목 · 공유 카드 제목. 화면 제목(studies.title 등)은 짧게 두고 여기에 검색어를 싣는다.
  // 근거: 네이버 키워드 도구 · 구글 키워드 플래너 2026-11-28 (스터디 3,000 · 해외취업 2,510 · 스터디모임 190 · 개발자 커뮤니티 구글 1,000)
  'seo.studies_title': { ko: '스터디 모집 · 온라인 개발자 스터디 모임', en: 'Open Study Groups for Engineers' },
  'seo.about_title': { ko: '스터디클럽 소개 · 개발자 커뮤니티', en: 'About Us' },
  'seo.guide_title': { ko: '스터디 참여 가이드', en: 'How to Join a Study Group' },
  'seo.studies_description': {
    ko: '지금 모집 중인 온라인 개발자 스터디 모임이에요. 알고리즘·시스템 디자인·AI·커리어 중 관심 분야를 골라 무료로 참여해요.',
    en: 'Every open developer study group: algorithms, system design, AI, and career. Pick your topic and join for free.',
  },
  'seo.events_description': {
    ko: '미국·한국·캐나다에서 열린 개발자 밋업·워크샵·직업탐방 기록과 다가오는 행사 일정.',
    en: 'Developer meetups, workshops, and career talks across the US, Korea, and Canada. Past records and upcoming dates.',
  },
  'seo.about_description': {
    ko: '스터디클럽은 미국·캐나다·한국 개발자 2,800여 명이 함께하는 무료 개발자 커뮤니티예요. 크루·네비게이터·캡틴 역할과 운영 방식을 소개해요.',
    en: 'StudyClub is a free community of 2,800+ engineers across the US, Canada, and Korea. Meet our Crew, Navigators, and Captains, and see how we run.',
  },
  'seo.guide_description': {
    ko: '스터디 신청부터 디스코드 합류, 킥오프 참여까지 처음 오신 분을 위한 단계별 안내예요.',
    en: 'From applying to a study to joining Discord and attending the kickoff: a step-by-step guide for newcomers.',
  },
  'seo.notices_description': {
    ko: 'StudyClub 모집 공고·운영 개편·밋업 소식을 한곳에서 확인하세요.',
    en: 'Recruiting announcements, operational updates, and meetup news from StudyClub.',
  },

  'studies.title': { ko: '스터디', en: 'Studies' },
  'events.title': { ko: '행사', en: 'Events' },
  'events.subtitle': {
    ko: '미국·한국·캐나다에서 열린 밋업·워크샵·직업탐방.',
    en: 'Meetups, workshops, and career talks held across the US, Korea, and Canada.',
  },
  'about.title': { ko: '소개', en: 'About' },
  'about.subtitle': { ko: '우리가 누구이고, 무엇을 하는지.', en: 'Who we are and what we do.' },
  'about.operators': { ko: '캡틴', en: 'Captains' },
  'about.captain_title': { ko: '캡틴이란?', en: "What's a Captain?" },
  'about.roles_title': { ko: '세 가지 역할', en: 'Three roles' },
  'about.roles_body': {
    ko: '스터디클럽에는 함께 공부하는 크루, 스터디 하나를 이끄는 네비게이터, 커뮤니티를 운영하는 캡틴이 있습니다.',
    en: 'StudyClub has Crew who study together, Navigators who lead a study, and Captains who run the community.',
  },
  'about.captain_body': {
    ko: '캡틴(Captain)은 StudyClub 의 운영진입니다. 스터디를 여는 초기 세팅(모집 광고, 디스코드 채널 개설, 킥오프 진행)을 도와, 스터디원이 공부에만 집중할 수 있게 합니다.',
    en: "Captains are StudyClub's organizers. They handle the initial setup for a study (recruiting, spinning up the Discord channel, and running the kickoff) so members can focus on studying.",
  },

  'guide.title': { ko: '가이드', en: 'Guide' },
  'guide.subtitle': {
    ko: '스터디 클럽을 처음 접했다면 여기서 시작하세요.',
    en: 'New to the study club? Start here.',
  },

  'notices.title': { ko: '공지사항', en: 'Notices' },
  'notices.empty': { ko: '등록된 공지가 없습니다.', en: 'No notices yet.' },
  'notices.error': {
    ko: '공지를 불러오지 못했습니다. 다시 시도해 주세요.',
    en: 'Could not load notices. Please try again.',
  },
  'notices.retry': { ko: '다시 시도', en: 'Try again' },

  'status.recruiting': { ko: '모집 중', en: 'Recruiting' },
  'status.upcoming': { ko: '시작 예정', en: 'Starting soon' },
  'status.ongoing': { ko: '진행 중', en: 'Ongoing' },
  'status.closed': { ko: '종료', en: 'Closed' },

  'format.online': { ko: '온라인', en: 'Online' },
  'format.offline': { ko: '오프라인', en: 'Offline' },
  'format.hybrid': { ko: '하이브리드', en: 'Hybrid' },

  'common.seats': { ko: '정원', en: 'Seats' },
  'common.lead': { ko: '운영', en: 'Lead' },
  'common.schedule': { ko: '일정', en: 'Schedule' },
  'common.format': { ko: '형식', en: 'Format' },
  'common.tags': { ko: '주제', en: 'Topics' },
  'common.back_studies': { ko: '스터디 목록', en: 'All studies' },
  'common.back_events': { ko: '행사 목록', en: 'All events' },
  'common.apply_discord': { ko: '디스코드로 신청', en: 'Apply on Discord' },
  'common.rsvp': { ko: '신청 / 자세히', en: 'RSVP / Details' },
  'common.about_study': { ko: '스터디 소개', en: 'About this study' },
  'common.participants': { ko: '참여 스터디원', en: 'Participants' },
  'common.when': { ko: '일시', en: 'When' },
  'common.where': { ko: '장소', en: 'Where' },
  'common.type': { ko: '형태', en: 'Type' },
  'common.not_found': { ko: '찾을 수 없어요', en: 'Not found' },
  'common.mentoring': { ko: '멘토링', en: 'Mentoring' },
  'common.join_cta_title': { ko: '디스코드에서 시작하세요', en: 'Get started on Discord' },
  'common.join_cta_body': {
    ko: '모든 스터디와 행사는 디스코드에서 운영됩니다. 합류하고 새 스터디 소식을 받아보세요.',
    en: 'Every study and event runs on Discord. Join to catch new studies as they open.',
  },
  'common.join_qr': { ko: 'QR 스캔으로 합류', en: 'Scan to join' },
  'footer.tagline': {
    ko: '미국·캐나다·한국이 함께하는 글로벌 개발자 스터디 클럽',
    en: 'A global engineer study club across the US, Canada & Korea',
  },

  // kind

  // recruitment status
  'recruit.open': { ko: '모집 중', en: 'Open' },
  'recruit.monthly': { ko: '매달 모집', en: 'Monthly' },
  'recruit.always': { ko: '상시 모집', en: 'Always open' },
  'recruit.closed': { ko: '모집 마감', en: 'Closed' },

  // detail sections
  'detail.recruitment': { ko: '모집 안내', en: 'Recruitment' },
  'detail.deadline': { ko: '모집 기한', en: 'Deadline' },
  'detail.kickoff': { ko: '킥오프', en: 'Kickoff' },
  'detail.capacity': { ko: '모집 인원', en: 'Capacity' },
  'detail.cadence': { ko: '주기', en: 'Cadence' },
  'detail.apply': { ko: '모집 신청', en: 'Apply' },
  'detail.recruit_closed': { ko: '모집이 마감되었어요', en: 'Recruitment is closed' },
  'detail.goal': { ko: '목표', en: 'Goal' },
  'detail.topics': { ko: '예시 주제', en: 'Topics' },
  'detail.how_it_works': { ko: '진행 방식', en: 'How it works' },
  'detail.duration': { ko: '기간 · 커리큘럼', en: 'Duration & curriculum' },
  'detail.audience': { ko: '모집 대상', en: 'Who can join' },
  'detail.reviews': { ko: '후기', en: 'Reviews' },
  'detail.stats': { ko: '참여 통계', en: 'Stats' },
  'detail.stat_participants': { ko: '누적 참여자', en: 'Participants' },
  'detail.completion_rate': { ko: '완주율', en: 'Completion rate' },
  'detail.past_participants': { ko: '지난 참여자', en: 'Past participants' },
  'detail.people': { ko: '명', en: '' },
  'detail.tab_about': { ko: '설명', en: 'About' },
  'detail.tab_members': { ko: '멤버', en: 'Members' },
  'detail.tab_reviews': { ko: '리뷰', en: 'Reviews' },
  'detail.tab_stats': { ko: '통계', en: 'Stats' },
  'detail.empty_about': {
    ko: '아직 상세 소개가 준비 중이에요.',
    en: 'Details are being prepared.',
  },
  'detail.empty_members': {
    ko: '아직 공개된 참여자가 없어요.',
    en: 'No participants to show yet.',
  },
  'detail.empty_reviews': { ko: '아직 후기가 없어요.', en: 'No reviews yet.' },
  'detail.empty_stats': { ko: '아직 집계된 통계가 없어요.', en: 'No stats yet.' },

  // browsers (search + filter)
  'filter.search_studies': { ko: '스터디 제목 검색', en: 'Search by title' },
  'filter.search_events': { ko: '행사명 검색', en: 'Search by title' },
  'filter.kind': { ko: '종류', en: 'Kind' },
  'filter.status': { ko: '상태', en: 'Status' },
  'filter.type': { ko: '형태', en: 'Type' },
  'filter.year': { ko: '연도', en: 'Year' },
  'filter.date': { ko: '기간', en: 'Date' },
  'filter.date_from': { ko: '시작일', en: 'From' },
  'filter.date_to': { ko: '종료일', en: 'To' },
  'filter.reset': { ko: '초기화', en: 'Reset' },
  'filter.all': { ko: '전체', en: 'All' },
  'filter.none': { ko: '조건에 맞는 결과가 없어요.', en: 'No results match your filters.' },

  // event types
  'event_type.meetup': { ko: '밋업', en: 'Meetup' },
  'event_type.workshop': { ko: '워크샵', en: 'Workshop' },
  'event_type.talk': { ko: '토크', en: 'Talk' },
  'event_type.online': { ko: '온라인', en: 'Online' },
};

export function m(key: string, locale: Locale): string {
  return t(MESSAGES[key], locale);
}

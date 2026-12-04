/** 알림·내 일정·운영 화면이 함께 쓰는 예시 참여 분반명. */
export const previewStudyGroupNames = {
  'ai-paper-study': { ko: '목요일반', en: 'Thursday group' },
  'pytorch-ai-coding': { ko: '목요일반', en: 'Thursday group' },
  'python-pandas-ml-coding': { ko: '목요일반', en: 'Thursday group' },
  'claude-code-source-study': { ko: '토요일반', en: 'Saturday group' },
  'ddia-2nd': { ko: '수요일반', en: 'Wednesday group' },
};

export function previewStudyGroupName(studyId: string): { ko: string; en: string } | undefined {
  return Object.hasOwn(previewStudyGroupNames, studyId)
    ? previewStudyGroupNames[studyId as keyof typeof previewStudyGroupNames]
    : undefined;
}

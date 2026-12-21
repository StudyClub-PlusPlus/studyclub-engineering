import type { ApiQuestion } from '@/features/application-form/types';

// GET …/applications 응답에서 이 탭이 쓰는 칸만 둔다. 백오피스 신청 승인 화면은 기획상 빠졌다.
export type ResultQuestion = Pick<ApiQuestion, 'id' | 'label' | 'options' | 'allowOther'> & { type: string };

export type ApplicationResult = {
  id: number;
  recruitmentId: number;
  discordNickname: string | null;
  email: string | null;
  /** 참여 가능한 요일 키(`mon` … `sun`). 선택 입력이라 안 고르면 빈 배열. */
  availableDays: string[];
  /** 신청자 프로필 시간대(IANA). 없으면 null. */
  timeZone: string | null;
  answers: Record<string, string | string[]>;
  /** 이 신청이 받은 질문(신청 당시 사본). 지금 폼과 다를 수 있다. */
  questions: ResultQuestion[];
};

export type ApplicationResultsResponse = {
  respondentCount: number;
  questions: ResultQuestion[];
  applications: ApplicationResult[];
};

/** 결과 화면의 질문 한 칸. `removed` 면 지금 폼에는 없고 신청 사본에만 있는 질문이다. */
export type ResultColumn = ResultQuestion & { removed: boolean };

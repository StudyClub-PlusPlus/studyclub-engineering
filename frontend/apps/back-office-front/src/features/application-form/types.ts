import type { ApplicationQuestionType } from '@studyclub/types';

export type ApiQuestion = {
  id: string;
  label: string;
  type: Uppercase<ApplicationQuestionType>;
  required: boolean;
  description?: string | null;
  placeholder?: string | null;
  options?: string[] | null;
  allowOther?: boolean | null;
  showInRoster?: boolean | null;
};

export type ApplicationFormResponse = {
  studyId: number;
  title: string;
  description: string | null;
  /** 「참여 가능한 요일」 문항을 묻는지. 이 값을 내려주기 전의 서버면 없다. */
  askAvailableDays?: boolean;
  questions: ApiQuestion[];
};

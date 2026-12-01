type FormQuestion = {
  id: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
  allowOther?: boolean;
};

// 서버의 질문 버전과 같은 재료다 (specs/study-application 「신청 질문의 보존」)
function fingerprint(question: FormQuestion) {
  return JSON.stringify([
    question.id,
    question.label,
    question.type,
    question.required,
    question.options ?? [],
    question.allowOther ?? false,
  ]);
}

export function sameQuestions(previous: FormQuestion[], current: FormQuestion[]) {
  return previous.length === current.length && previous.every((q, i) => fingerprint(q) === fingerprint(current[i]!));
}

/** 신청서를 쓰는 동안 질문이 바뀌면 내용이 같은 질문의 값만 남긴다. 값 맵의 키는 질문 id 다. */
export function keepUnchangedQuestions<T>(
  previous: FormQuestion[],
  current: FormQuestion[],
  values: Record<string, T>,
): Record<string, T> {
  const before = new Map(previous.map((q) => [q.id, fingerprint(q)]));
  const unchanged = new Set(current.filter((q) => before.get(q.id) === fingerprint(q)).map((q) => q.id));
  return Object.fromEntries(Object.entries(values).filter(([id]) => unchanged.has(id)));
}

import { Badge } from '@studyclub/ui';

import { TYPE_LABEL } from '@/features/application-form/question';
import { summarizeAnswers } from '@/features/application-results/answers';
import type { ApplicationResult, ResultColumn } from '@/features/application-results/types';

export function TallyList({
  tallies,
  maximum,
  muted,
  emphasizeMax,
}: {
  tallies: { option: string; count: number }[];
  maximum: number;
  muted?: boolean;
  /** 가장 많은 항목의 라벨을 굵게 — 요일 칸. */
  emphasizeMax?: boolean;
}) {
  return (
    <ul className='space-y-2'>
      {tallies.map(({ option, count }) => (
        <li key={option} className='flex items-center gap-3'>
          <span
            className={`w-32 shrink-0 truncate type-body-sm ${
              emphasizeMax && count > 0 && count === maximum ? 'font-semibold text-fg' : 'text-fg-secondary'
            }`}
            title={option}
          >
            {option}
          </span>
          <span aria-hidden='true' className='h-2.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-surface-2'>
            <span
              className={`block h-full rounded-pill ${muted ? 'bg-fg-muted' : 'bg-brand'}`}
              style={{ width: `${(count / maximum) * 100}%` }}
            />
          </span>
          <span className='tnum shrink-0 type-label-lg'>{count}명</span>
        </li>
      ))}
    </ul>
  );
}

export function QuestionSummary({
  question,
  index,
  applications,
}: {
  question: ResultColumn;
  index: number;
  applications: ApplicationResult[];
}) {
  const {
    count: answeredCount,
    askedCount,
    choice,
    tallies,
    removedTallies,
    maximum,
    texts,
  } = summarizeAnswers(question, applications);
  const type = question.type.toLowerCase() as keyof typeof TYPE_LABEL;
  const label = question.label || '(제목 없음)';
  return (
    <section className='card min-w-0 p-5' aria-label={`${index + 1}. ${label}`}>
      <div className='mb-4 flex flex-wrap items-start justify-between gap-2'>
        <h3 className='flex min-w-0 flex-wrap items-center gap-2 break-words font-semibold'>
          <span>
            {index + 1}. {label}
          </span>
          {question.removed && <Badge tone='neutral'>삭제된 질문</Badge>}
        </h3>
        <span className='type-body-sm text-fg-muted'>
          {TYPE_LABEL[type] ?? '질문'} · {askedCount < applications.length ? `이 질문을 받은 ${askedCount}명 중 ` : ''}
          {answeredCount}명 응답
        </span>
      </div>
      {answeredCount === 0 ? (
        <p className='type-body-sm text-fg-muted'>아직 답이 없습니다.</p>
      ) : (
        <>
          {choice && <TallyList tallies={tallies} maximum={maximum} />}
          {removedTallies.length > 0 && (
            <div className='mt-4'>
              <h4 className='mb-2 type-label-lg'>삭제된 선택지</h4>
              <TallyList tallies={removedTallies} maximum={maximum} muted />
            </div>
          )}
          {texts.length > 0 && (
            <div className={choice ? 'mt-4' : undefined}>
              {choice && (
                <h4 className='mb-2 type-label-lg'>{question.allowOther ? '기타 답변' : '보기에 없는 답변'}</h4>
              )}
              <ol className='list-decimal space-y-2 pl-5 type-body-sm text-fg-secondary'>
                {texts.map((answer, answerIndex) => (
                  <li key={answerIndex} className='whitespace-pre-wrap break-words'>
                    {answer}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </section>
  );
}

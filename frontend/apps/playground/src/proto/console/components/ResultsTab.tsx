'use client';

import { useState } from 'react';

import { Card } from '@console/components/DashboardCharts';
import { dummyDays } from '@console/lib/availability';
import { crewTimeZone, crewZoneLabel, UNKNOWN_ZONE } from '@console/lib/crew-timezones';
import { TYPE_LABEL } from '@core/components/ApplicationFormUi';
import type { ApplicationQuestion, Crew, Study } from '@studyclub/types';
import { Badge, Button, HelpPopover, Segmented, TableCard } from '@studyclub/ui';
import { ArrowRight } from 'lucide-react';

import { kindRules } from '@/proto/lib/study-kind';

/**
 * 신청 결과 탭 — 캡틴이 설계한 신청 폼 추가 질문에 지원자들이 남긴 답을 모아본다.
 *
 * 기본 질문(디스코드 서버 별명)은 모든 신청서에 항상 있어 「결과」로 모아볼 의미가 적다 —
 * 여기서는 캡틴이 직접 만든 추가 질문(`study.applicationForm`)의 답만 모은다.
 * 승인 대기 처리는 신청자 탭 소관이라 여기서는 버튼을 두지 않는다.
 *
 * TODO(api): GET /api/studies/{studyId}/cohorts/{cohortId}/applications
 */

type ViewMode = 'summary' | 'individual';

const VIEW_OPTIONS: { value: ViewMode; label: string }[] = [
  { value: 'summary', label: '질문별' },
  { value: 'individual', label: '응답자별' },
];

function isChoice(q: ApplicationQuestion) {
  return q.type === 'radio' || q.type === 'select' || q.type === 'checkbox';
}

function answerText(value: string | string[] | undefined): string {
  if (value === undefined) return '-';
  return Array.isArray(value) ? value.join(', ') : value;
}

/* ── 폼을 고치기 전·후의 신청 ─────────────────────────────────────────────
 * 신청마다 그때 받은 질문 사본(`Crew.appliedQuestions`, 없으면 지금 폼)으로 답을 읽는다. 지금 폼으로 옛 답을 다시 해석하지 않는다.
 * TODO(api): 신청 목록 응답의 applications[].questions
 */
type ResultColumn = ApplicationQuestion & { removed: boolean };

function appliedQuestion(c: Crew, id: string, form: ApplicationQuestion[]) {
  return (c.appliedQuestions ?? form).find((q) => q.id === id);
}

/** 지금 질문 뒤에 신청 사본에만 남은 질문을 「삭제된 질문」으로 붙인다. 제목은 그 질문을 받은 가장 나중 신청의 사본에서 읽는다. */
function resultColumns(form: ApplicationQuestion[], respondents: Crew[]): ResultColumn[] {
  const current = new Set(form.map((q) => q.id));
  const removed = new Map<string, ApplicationQuestion>();
  for (const c of [...respondents].reverse()) {
    for (const q of c.appliedQuestions ?? []) if (!current.has(q.id) && !removed.has(q.id)) removed.set(q.id, q);
  }
  return [
    ...form.map((q) => ({ ...q, removed: false })),
    ...[...removed.values()].map((q) => ({ ...q, removed: true })),
  ];
}

/** 그 신청이 이 질문을 받지 않았으면 칸 글. 신청 목록 순서가 낸 순서다. */
function notAskedLabel(column: ResultColumn, index: number, respondents: Crew[], form: ApplicationQuestion[]) {
  if (appliedQuestion(respondents[index], column.id, form)) return null;
  if (!column.removed) return '질문 추가 전';
  const lastAsked = Math.max(...respondents.map((c, i) => (appliedQuestion(c, column.id, form) ? i : -1)));
  return index > lastAsked ? '질문 삭제 후' : '질문 추가 전';
}

/* ── 참여 가능한 요일 (기본 문항) — 프로토 더미 ─────────────────────────────
 * 신청 폼은 모든 신청서에 「참여 가능한 요일」을 받는다(`FORM_ANSWER.availableDays`). 그런데 콘솔 어디에도
 * 그 답을 보여 주는 자리가 없어서, 캡틴이 시간을 정할 근거를 볼 수 없다.
 * mock 크루에는 이 값이 없어 신청자 탭과 같은 더미(`dummyDays`)를 쓴다.
 * TODO(api): 신청 목록 응답의 availableDays
 */
const DAYS = [
  { key: 'mon', label: '월' },
  { key: 'tue', label: '화' },
  { key: 'wed', label: '수' },
  { key: 'thu', label: '목' },
  { key: 'fri', label: '금' },
  { key: 'sat', label: '토' },
  { key: 'sun', label: '일' },
] as const;

function daysText(days: string[]): string {
  return DAYS.filter((d) => days.includes(d.key))
    .map((d) => d.label)
    .join(' · ');
}

/**
 * 요일별 몇 명이 골랐는지 — **응답 그대로**(크루 현지 요일)를 막대 하나로 센다.
 *
 * 같은 「화요일」이라도 서울과 시드니 · 북미의 화요일은 다른 시각이다. 그래서 여기서는 시간대로 나누거나
 * 옮기지 않고 「누가 무엇을 골랐나」만 보이고, 시차를 반영해 함께 모일 시간은 신청자 탭 「참여 가능 시간」이 맡는다.
 * 반 편성의 기준 화면은 신청자 탭 하나다.
 */
function DayBars({ crew, max }: { crew: Crew[]; max: number }) {
  const rows = DAYS.map((d) => ({ ...d, n: crew.filter((c) => dummyDays(c).includes(d.key)).length }));
  const best = Math.max(...rows.map((r) => r.n));
  return (
    <ul className='flex flex-col gap-1'>
      {rows.map((r) => (
        <li key={r.key} className='flex items-center gap-3 px-1 py-1'>
          <span
            className={`w-6 shrink-0 ${r.n === best && best > 0 ? 'type-label-lg text-fg' : 'type-body-sm text-fg-secondary'}`}
          >
            {r.label}
          </span>
          <span className='flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-surface-2'>
            <span className='block h-full bg-brand' style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className='tnum w-10 shrink-0 text-right type-body-sm'>
            <span className={r.n === best && best > 0 ? 'font-semibold text-fg' : 'text-fg-secondary'}>{r.n}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function AvailableDaysSummary({ crew, onGoCrew }: { crew: Crew[]; onGoCrew: () => void }) {
  return (
    <Card
      anno='results:5'
      title='참여 가능한 요일'
      action={
        <span className='whitespace-nowrap type-label-sm text-fg-muted'>
          기본 질문 · {crew.length}명 응답 · <span className='text-warning-700'>더미</span>
        </span>
      }
    >
      <DayBars crew={crew} max={Math.max(1, crew.length)} />
      <div
        data-anno='results:5-1'
        className='mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3'
      >
        <HelpPopover label='참여 가능한 요일 설명'>
          크루가 고른 현지 요일 그대로 셉니다. 시차는 반영하지 않습니다. 시차를 반영한 함께 모일 시간은 신청자 탭에서
          봅니다.
        </HelpPopover>
        <Button variant='tertiary' size='sm' trailingIcon={<ArrowRight aria-hidden />} onClick={onGoCrew}>
          함께 모일 시간 보기
        </Button>
      </div>
    </Card>
  );
}

export function ResultsTab({ study, crew, onGoCrew }: { study: Study; crew: Crew[]; onGoCrew: () => void }) {
  const [view, setView] = useState<ViewMode>('summary');
  const questions = study.applicationForm ?? [];
  const respondents = crew.filter((c) => c.answers);
  const columns = resultColumns(questions, respondents);
  // 클럽 기수는 참여 가능한 요일을 받지 않는다
  const hasDays = kindRules(study).asksDays;

  if (columns.length === 0) {
    return (
      <div className='flex flex-col gap-4'>
        {hasDays && crew.length > 0 && <AvailableDaysSummary crew={crew} onGoCrew={onGoCrew} />}
        <p
          data-anno='results:2'
          className='rounded-card border border-dashed border-border px-4 py-6 text-center type-body-sm text-fg-muted'
        >
          이 스터디는 신청 폼에 추가 질문이 없습니다. 「신청 폼」 탭에서 질문을 추가하면 여기서 답을 모아볼 수 있습니다.
        </p>
      </div>
    );
  }

  return (
    <div className='flex flex-col gap-5'>
      <div data-anno='results:2' className='flex items-center justify-between gap-3'>
        <p className='type-body-sm text-fg-muted'>
          응답자 <span className='tnum font-semibold text-fg'>{respondents.length}</span>명
        </p>
        <span data-anno='results:2-1'>
          <Segmented shape='pill' options={VIEW_OPTIONS} value={view} onChange={setView} />
        </span>
      </div>

      {respondents.length === 0 ? (
        <p className='rounded-card border border-dashed border-border px-4 py-6 text-center type-body-sm text-fg-muted'>
          아직 들어온 신청이 없습니다.
        </p>
      ) : view === 'summary' ? (
        <div data-anno='results:3' className='flex flex-col gap-4'>
          {hasDays && <AvailableDaysSummary crew={respondents} onGoCrew={onGoCrew} />}
          {columns.map((q, qi) => (
            <QuestionSummary key={q.id} q={q} index={qi} respondents={respondents} form={questions} />
          ))}
        </div>
      ) : (
        <div data-anno='results:4'>
          <TableCard>
            <thead>
              <tr>
                <th className='whitespace-nowrap'>디스코드 별명</th>
                <th>이메일</th>
                <th className='whitespace-nowrap'>시간대</th>
                {hasDays && <th className='whitespace-nowrap'>참여 가능한 요일</th>}
                {columns.map((q) => (
                  <th key={q.id} className='min-w-[10rem]'>
                    {q.label || '(제목 없음)'}
                    {q.removed && <span className='ml-1 font-normal text-fg-muted'>(삭제된 질문)</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {respondents.map((c, ci) => (
                <tr key={c.id}>
                  <td className='whitespace-nowrap font-semibold'>{c.discordNickname}</td>
                  <td className='whitespace-nowrap text-fg-secondary'>{c.email}</td>
                  <td className='whitespace-nowrap text-fg-secondary'>
                    {crewZoneLabel(crewTimeZone(c) ?? UNKNOWN_ZONE)}
                  </td>
                  {hasDays && <td className='whitespace-nowrap text-fg-secondary'>{daysText(dummyDays(c))}</td>}
                  {columns.map((q) => {
                    const notAsked = notAskedLabel(q, ci, respondents, questions);
                    return (
                      <td key={q.id} className={notAsked ? 'text-fg-muted' : 'text-fg-secondary'}>
                        {notAsked ?? answerText(c.answers?.[q.id])}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </TableCard>
        </div>
      )}
    </div>
  );
}

function QuestionSummary({
  q,
  index,
  respondents,
  form,
}: {
  q: ResultColumn;
  index: number;
  respondents: Crew[];
  form: ApplicationQuestion[];
}) {
  const asked = respondents.filter((c) => appliedQuestion(c, q.id, form));
  const answered = asked.filter((c) => c.answers?.[q.id] !== undefined);
  return (
    <Card
      title={`${index + 1}. ${q.label || '(제목 없음)'}`}
      action={
        <span className='inline-flex items-center gap-2 whitespace-nowrap type-label-sm text-fg-muted'>
          {q.removed && <Badge tone='neutral'>삭제된 질문</Badge>}
          {TYPE_LABEL[q.type]} · {asked.length < respondents.length ? `이 질문을 받은 ${asked.length}명 중 ` : ''}
          {answered.length}명 응답
        </span>
      }
    >
      {isChoice(q) ? (
        <ChoiceTally q={q} respondents={answered} form={form} />
      ) : (
        <TextAnswerList q={q} respondents={answered} />
      )}
    </Card>
  );
}

/** 이 신청이 고를 수 있던 선택지 중 고른 것 — 그때 없던 선택지는 세지 않는다. */
function chose(c: Crew, q: ApplicationQuestion, option: string, form: ApplicationQuestion[]) {
  if (!appliedQuestion(c, q.id, form)?.options?.includes(option)) return false;
  const v = c.answers?.[q.id];
  return Array.isArray(v) ? v.includes(option) : v === option;
}

function TallyRows({
  tallies,
  max,
  muted,
}: {
  tallies: { option: string; count: number }[];
  max: number;
  muted?: boolean;
}) {
  return (
    <ul className='flex flex-col gap-1'>
      {tallies.map(({ option, count }) => (
        <li key={option} className='flex items-center gap-3 px-1 py-1'>
          <span className='w-32 shrink-0 truncate type-label-lg text-fg-secondary' title={option}>
            {option}
          </span>
          <span className='h-2.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-surface-2'>
            <span
              className={`block h-full rounded-pill ${muted ? 'bg-fg-muted' : 'bg-brand'}`}
              style={{ width: `${(count / max) * 100}%` }}
            />
          </span>
          <span className='tnum w-10 shrink-0 text-right type-label-lg text-fg'>{count}명</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * 객관식·체크박스·드롭다운 — 옵션별 응답 수를 가로 막대로. 신청 당시 선택지였는데 지금 카드에 없는 답은 「삭제된 선택지」로 따로 센다.
 * 질문별 보기에서는 몇 명인지만 보여 주고, 누가 답했는지는 응답자별 표에서 본다.
 */
function ChoiceTally({
  q,
  respondents,
  form,
}: {
  q: ApplicationQuestion;
  respondents: Crew[];
  form: ApplicationQuestion[];
}) {
  const options = q.options ?? [];
  const count = (option: string) => respondents.filter((c) => chose(c, q, option, form)).length;
  const tallies = options.map((option) => ({ option, count: count(option) }));
  const removedOptions = [
    ...new Set(
      respondents.flatMap((c) => (appliedQuestion(c, q.id, form)?.options ?? []).filter((o) => !options.includes(o))),
    ),
  ]
    .map((option) => ({ option, count: count(option) }))
    .filter(({ count: n }) => n > 0);
  const max = Math.max(1, ...tallies.map((t) => t.count), ...removedOptions.map((t) => t.count));

  return (
    <div className='flex flex-col gap-3'>
      <TallyRows tallies={tallies} max={max} />
      {removedOptions.length > 0 && (
        <div>
          <p className='mb-1 px-1 type-label-lg'>삭제된 선택지</p>
          <TallyRows tallies={removedOptions} max={max} muted />
        </div>
      )}
    </div>
  );
}

/** 단답형·장문형 — 옵션이 없어 집계할 수 없다. 답만 나열하고 누가 썼는지는 붙이지 않는다. */
function TextAnswerList({ q, respondents }: { q: ApplicationQuestion; respondents: Crew[] }) {
  if (respondents.length === 0) {
    return <p className='type-body-sm text-fg-muted'>아직 답이 없습니다.</p>;
  }
  return (
    <ol className='flex list-decimal flex-col gap-2 pl-5 marker:text-fg-muted'>
      {respondents.map((c) => (
        <li key={c.id} className='whitespace-pre-wrap type-body-sm text-fg-secondary'>
          {answerText(c.answers?.[q.id])}
        </li>
      ))}
    </ol>
  );
}

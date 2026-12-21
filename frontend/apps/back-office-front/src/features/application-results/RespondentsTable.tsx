import { TableCard } from '@studyclub/ui';

import { answerText, daysText, notAskedLabel, resultColumns } from '@/features/application-results/answers';
import type { ApplicationResultsResponse } from '@/features/application-results/types';
import { zoneLabel } from '@/features/schedule/time';

export function RespondentsTable({ data, club }: { data: ApplicationResultsResponse; club: boolean }) {
  const columns = resultColumns(data);
  return (
    <TableCard stickyFirstColumn>
      <thead>
        <tr>
          <th className='whitespace-nowrap'>디스코드 별명</th>
          <th>이메일</th>
          <th className='whitespace-nowrap'>시간대</th>
          {!club && <th className='whitespace-nowrap'>참여 가능한 요일</th>}
          {columns.map((column) => (
            <th key={column.id} className='min-w-48 whitespace-normal break-words'>
              {column.label || '(제목 없음)'}
              {column.removed && <span className='ml-1 font-normal text-fg-muted'>(삭제된 질문)</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.applications.map((application) => (
          <tr key={application.id}>
            <td>
              <span className='block w-48 truncate font-semibold' title={application.discordNickname ?? undefined}>
                {application.discordNickname || '-'}
              </span>
            </td>
            <td>
              <span className='block w-56 truncate' title={application.email ?? undefined}>
                {application.email || '-'}
              </span>
            </td>
            <td className='whitespace-nowrap'>
              {application.timeZone ? zoneLabel(application.timeZone) : <span className='text-fg-muted'>미설정</span>}
            </td>
            {!club && <td className='whitespace-nowrap'>{daysText(application.availableDays)}</td>}
            {columns.map((column) => {
              const notAsked = notAskedLabel(column, application, data.applications);
              return (
                <td key={column.id} className='whitespace-pre-wrap break-words'>
                  <div className={notAsked ? 'w-64 text-fg-muted' : 'w-64'}>
                    {notAsked ?? answerText(application.answers[column.id])}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </TableCard>
  );
}

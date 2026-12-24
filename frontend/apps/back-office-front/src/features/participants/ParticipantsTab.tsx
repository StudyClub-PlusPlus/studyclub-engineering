'use client';

import { useMemo, useState } from 'react';

import {
  Badge,
  Button,
  Checkbox,
  IconButton,
  Select,
  SelectionCount,
  TableActionBar,
  TimeZonePicker,
  cx,
  TableCard,
} from '@studyclub/ui';
import { memberTimeZones, isNamedTimeZone, zoneLabel as regionLabel } from '@studyclub/utils';
import { availableDaysText } from '@studyclub/utils';
import { useIsMutating } from '@tanstack/react-query';
import { X } from 'lucide-react';

import { AvailabilitySection, pickLabel, type AvailabilityPick } from '@/features/participants/AvailabilitySection';
import { DiscardGroupChangesDialog } from '@/features/participants/DiscardGroupChangesDialog';
import { GroupsSection } from '@/features/participants/GroupsSection';
import { OwnerCaptainSection } from '@/features/participants/OwnerCaptainSection';
import { participantKeys, useParticipants } from '@/features/participants/queries';
import type { Participant, ParticipantsResponse } from '@/features/participants/types';
import { useGroupAssignment } from '@/features/participants/use-group-assignment';
import { ApiError } from '@/lib/http';
import { useUrlState } from '@/lib/use-url-state';

const FILTER_DEFAULTS = { tz: 'all', group: 'all' };

const ROLE_LABELS = { MEMBER: '크루', LEADER: '네비게이터' };

export function ParticipantsTab({
  studyId,
  club = false,
  onDirtyChange,
}: {
  studyId: number;
  /** 클럽 기수 — 반 · 네비게이터 · 모임 시각이 없어 명단만 보인다 (POL-0012) */
  club?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const query = useParticipants(studyId);
  if (query.isPending)
    return (
      <p role='status' className='py-10 text-center text-fg-muted'>
        불러오는 중
      </p>
    );
  if (!query.data || (query.error instanceof ApiError && [401, 403].includes(query.error.status))) {
    const code = query.data === null ? 403 : query.error instanceof ApiError ? query.error.status : undefined;
    return (
      <div className='py-10 text-center'>
        <p role='alert'>
          {code === 403
            ? '이 스터디의 참여 명단을 볼 권한이 없습니다.'
            : query.error instanceof ApiError
              ? query.error.message
              : '참여 명단을 불러오지 못했습니다.'}
        </p>
        {code !== 401 && code !== 403 && (
          <Button variant='secondary' onClick={() => void query.refetch()}>
            다시 시도
          </Button>
        )}
      </div>
    );
  }
  return (
    <ParticipantAssignment
      key={studyId}
      studyId={studyId}
      club={club}
      data={query.data}
      onDirtyChange={onDirtyChange}
    />
  );
}

function ParticipantAssignment({
  studyId,
  club,
  data,
  onDirtyChange,
}: {
  studyId: number;
  club: boolean;
  data: ParticipantsResponse;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const zones = memberTimeZones('', 'ko', data.participants.map((p) => p.timeZone).filter(isNamedTimeZone));
  const [filters, setUrlFilters] = useUrlState(FILTER_DEFAULTS, { tz: ['all', ...zones] });
  const [timePick, setTimePick] = useState<AvailabilityPick | null>(null);
  // 반 · 시간대 필터를 바꾸면 센 사람이 달라진다 — 고른 시각은 푼다
  const setFilters = (next: Partial<typeof FILTER_DEFAULTS>) => {
    setUrlFilters(next);
    setTimePick(null);
  };
  const tz = filters.tz;
  // 클럽에는 반 필터가 없다 — 주소에 남은 ?group= 으로 거르지 않는다
  const group = !club && data.groups.some((g) => String(g.groupId) === filters.group) ? filters.group : 'all';
  const [selected, setSelected] = useState<number[]>([]);
  const {
    drafts,
    dirty,
    saving,
    mutation,
    change,
    discard,
    save,
    navigationPending,
    cancelNavigation,
    confirmNavigation,
  } = useGroupAssignment(studyId, data.participants, onDirtyChange);
  // 반 생성·수정·삭제 중에도 배정은 잠근다(지워지는 반으로 옮기지 않게). 이동 차단은 배정 저장만 본다.
  const groupSaving = useIsMutating({ mutationKey: participantKeys.groups(studyId) }) > 0;
  const busy = saving || groupSaving;
  const filtered = data.participants.filter(
    (p) => (tz === 'all' || p.timeZone === tz) && (group === 'all' || String(p.groupId) === group),
  );
  // 참여 가능 시간은 반 · 시간대 필터로 좁힌 명단 중 지금 참여 중인 사람을 센다
  const people = useMemo(
    () =>
      filtered
        .filter((p) => p.status === 'ACTIVE')
        .map((p) => ({ id: p.participantId, name: p.nickname, days: p.availableDays, timeZone: p.timeZone })),
    [filtered],
  );
  const rows = timePick ? filtered.filter((p) => timePick.ids.includes(p.participantId)) : filtered;
  const editable = rows.filter((p) => p.status === 'ACTIVE');
  const picked = editable.filter((p) => selected.includes(p.participantId));
  // 스펙: 배정 실패 응답의 errorMessage 에 걸린 participantId 를 적는다.
  const failedIds = new Set(
    mutation.error instanceof ApiError
      ? [...mutation.error.message.matchAll(/\bparticipantId\s*[:=]?\s*(\d+)\b/g)].map((m) => Number(m[1]))
      : [],
  );
  return (
    <div className='space-y-8'>
      <DiscardGroupChangesDialog
        open={navigationPending}
        busy={saving}
        onClose={cancelNavigation}
        onConfirm={confirmNavigation}
      />
      <OwnerCaptainSection studyId={studyId} owner={data.ownerCaptain} candidates={data.captainCandidates} />
      {!club && <GroupsSection studyId={studyId} data={data} disabled={busy || dirty} dirty={dirty} />}
      {!club && data.participants.length > 0 && (
        <AvailabilitySection people={people} pick={timePick} onPick={setTimePick} rosterId='crew-roster' />
      )}
      <section id='crew-roster' aria-label='참여 크루' className='scroll-mt-20 space-y-3'>
        {/* 시간대 필터는 제목 줄 오른쪽 끝, 반 필터 · 고른 시각은 제목 아래 줄 (playground 신청자 탭 · PRD 3-3). 두 칸 모두 sm(32px) */}
        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
          <h2 className='flex items-baseline gap-2 font-semibold'>
            참여 크루 <span className='tnum type-label-lg text-fg-muted'>{data.participantCount}</span>
          </h2>
          <TimeZonePicker
            className='w-48'
            size='sm'
            label='시간대 필터'
            hideLabel
            value={tz}
            onChange={(next) => setFilters({ tz: next })}
            options={[
              { value: 'all', label: '전체 시간대' },
              ...zones.map((value) => ({ value, label: regionLabel(value, 'ko') })),
            ]}
          />
        </div>
        {((!club && data.groups.length > 1) || timePick) && (
          <div className='flex flex-wrap items-center gap-2'>
            {!club && data.groups.length > 1 && (
              <Select
                size='sm'
                aria-label='반 필터'
                value={group}
                onChange={(e) => setFilters({ group: e.target.value })}
              >
                <option value='all'>전체 반</option>
                {data.groups.map((g) => (
                  <option key={g.groupId} value={g.groupId}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}
            {timePick && (
              <span className='inline-flex h-8 items-center gap-1 rounded-pill border border-brand bg-brand-subtle pl-3 pr-1 type-label-lg text-fg'>
                {pickLabel(timePick)}에 되는 크루 {rows.length}명
                <IconButton
                  size='xs'
                  variant='tertiary'
                  icon={<X />}
                  aria-label='시각 필터 풀기'
                  onClick={() => setTimePick(null)}
                />
              </span>
            )}
          </div>
        )}
        {mutation.error && (
          <p role='alert' className='type-body-sm text-error-600'>
            {mutation.error instanceof ApiError
              ? mutation.error.message
              : '반 · 역할 변경을 저장하지 못했습니다. 변경 내용을 확인하고 다시 시도하세요.'}
          </p>
        )}
        <TableCard
          // 명단이 길어도 작업 바와 가로 스크롤 막대가 화면 안에 있게 — 여러 줄을 한 번에 고르는 표라 페이지로 나누지 않는다
          fitScreen
          top={
            !club && (
              <TableActionBar
                position='top'
                className='rounded-t-card border-b border-border bg-surface-raised px-4'
                selection={
                  <>
                    <SelectionCount count={picked.length} unit='명' />
                    {data.groups.length > 1 && (
                      <Select
                        size='sm'
                        aria-label='바꿀 반'
                        value=''
                        disabled={busy || picked.length === 0}
                        onChange={(e) => {
                          if (e.target.value)
                            change(
                              picked.map((p) => p.participantId),
                              { groupId: Number(e.target.value) },
                            );
                        }}
                      >
                        <option value=''>반 변경</option>
                        {data.groups.map((g) => (
                          <option key={g.groupId} value={g.groupId}>
                            {g.name}
                          </option>
                        ))}
                      </Select>
                    )}
                    <Select
                      size='sm'
                      aria-label='바꿀 역할'
                      value=''
                      disabled={busy || picked.length === 0}
                      onChange={(e) => {
                        if (e.target.value)
                          change(
                            picked.map((p) => p.participantId),
                            { participantRole: e.target.value as Participant['participantRole'] },
                          );
                      }}
                    >
                      <option value=''>역할 변경</option>
                      {Object.entries(ROLE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                    {picked.length > 0 && (
                      <Button
                        variant='tertiary'
                        size='sm'
                        onClick={() =>
                          setSelected((ids) => ids.filter((id) => !editable.some((p) => p.participantId === id)))
                        }
                      >
                        선택 해제
                      </Button>
                    )}
                  </>
                }
                save={
                  <>
                    {dirty && (
                      <Button variant='tertiary' size='sm' disabled={busy} onClick={discard}>
                        변경 취소
                      </Button>
                    )}
                    <Button size='sm' disabled={busy || !dirty} onClick={save}>
                      저장
                    </Button>
                  </>
                }
              />
            )
          }
        >
          <thead>
            <tr>
              {!club && (
                <th>
                  <Checkbox
                    label=''
                    aria-label='보이는 크루 전체 선택'
                    checked={editable.length > 0 && picked.length === editable.length}
                    indeterminate={picked.length > 0 && picked.length < editable.length}
                    disabled={busy || editable.length === 0}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelected((ids) =>
                        checked
                          ? [...new Set([...ids, ...editable.map((p) => p.participantId)])]
                          : ids.filter((id) => !editable.some((p) => p.participantId === id)),
                      );
                    }}
                  />
                </th>
              )}
              {/* 고치는 칸(반 · 역할)을 왼쪽에 — 좁은 화면에서 넘쳐 가려지는 것이 디스코드 닉네임이 되게 한다 */}
              <th className='whitespace-nowrap'>닉네임</th>
              {!club && (
                <>
                  <th className='whitespace-nowrap'>반</th>
                  <th className='whitespace-nowrap'>역할</th>
                  <th className='whitespace-nowrap'>참여 가능 요일</th>
                </>
              )}
              <th className='whitespace-nowrap'>시간대</th>
              <th className='whitespace-nowrap'>디스코드 닉네임</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const active = p.status === 'ACTIVE';
              const failed = failedIds.has(p.participantId);
              const role = drafts[p.participantId]?.participantRole ?? p.participantRole;
              return (
                <tr
                  key={p.participantId}
                  className={
                    failed ? 'bg-error-50' : drafts[p.participantId] !== undefined ? 'bg-brand-subtle/40' : undefined
                  }
                >
                  {!club && (
                    <td>
                      <Checkbox
                        label=''
                        aria-label={`${p.nickname} 선택`}
                        disabled={busy || !active}
                        checked={selected.includes(p.participantId)}
                        onChange={(e) =>
                          setSelected((ids) =>
                            e.target.checked ? [...ids, p.participantId] : ids.filter((id) => id !== p.participantId),
                          )
                        }
                      />
                    </td>
                  )}
                  <td className='whitespace-nowrap font-semibold'>
                    {p.nickname} {failed && <span className='text-error-600'>저장 실패</span>}{' '}
                    {p.captain && <Badge>캡틴</Badge>}
                  </td>
                  {!club && (
                    <>
                      <td>
                        {data.groups.length > 1 ? (
                          // 칸 너비가 아니라 글자 너비로 — 화살표가 상자 안에 붙게 감싼다
                          <div className='inline-flex'>
                            <Select
                              size='sm'
                              className='w-auto'
                              aria-label={`${p.nickname} 반`}
                              disabled={busy || !active}
                              value={drafts[p.participantId]?.groupId ?? p.groupId}
                              onChange={(e) => change([p.participantId], { groupId: Number(e.target.value) })}
                            >
                              {data.groups.map((g) => (
                                <option key={g.groupId} value={g.groupId}>
                                  {g.name}
                                </option>
                              ))}
                            </Select>
                          </div>
                        ) : (
                          (data.groups.find((g) => g.groupId === p.groupId)?.name ?? '-')
                        )}
                      </td>
                      <td>
                        {/* 칸 너비가 아니라 글자 너비로 — 화살표가 상자 안에 붙게 감싼다 */}
                        <div className='inline-flex'>
                          <Select
                            size='sm'
                            aria-label={`${p.nickname} 역할`}
                            disabled={busy || !active}
                            value={role}
                            onChange={(e) =>
                              change([p.participantId], {
                                participantRole: e.target.value as Participant['participantRole'],
                              })
                            }
                            // 네비게이터는 몇 안 된다. 긴 명단에서 바로 보이게 브랜드 테두리 · 굵은 글씨로 드러낸다 (스터디 목록 필터와 같은 모양)
                            className={cx('w-auto', role === 'LEADER' && 'border-brand font-semibold text-fg')}
                          >
                            {Object.entries(ROLE_LABELS).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </td>
                      {/* 크루가 고른 현지 요일 그대로 — 기준 시간대로 옮기면 하루가 이틀에 걸친다 */}
                      <td className='whitespace-nowrap'>{availableDaysText(p.availableDays) || '-'}</td>
                    </>
                  )}
                  {/* 시간대 없는 크루 — 참여 가능 시간 표는 KST 로 세지만 명단은 「미설정」 그대로 보인다 (#527 과 맞춤) */}
                  <td className='whitespace-nowrap' title={p.timeZone ?? undefined}>
                    {p.timeZone ? regionLabel(p.timeZone, 'ko') : '미설정'}
                  </td>
                  {/* 서버는 100자까지 받는다 — 길면 말줄임, 가리키면 전체 (출석 표와 같은 규칙) */}
                  <td className='max-w-64 truncate text-fg-secondary' title={p.discordNickname ?? undefined}>
                    {p.discordNickname ?? '-'}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={club ? 3 : 7} className='text-center text-fg-muted'>
                  {data.participants.length === 0 ? '아직 크루가 없습니다.' : '조건에 맞는 크루가 없습니다.'}
                </td>
              </tr>
            )}
          </tbody>
        </TableCard>
      </section>
    </div>
  );
}

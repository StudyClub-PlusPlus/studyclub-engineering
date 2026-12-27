'use client';

import { useEffect, useRef, useState } from 'react';

import {
  StudyForm,
  studyToForm,
  validateStudyForm,
  type StudyFormErrors,
  type StudyFormValues,
} from '@console/components/StudyForm';
import { tx } from '@console/lib/l10n';
import { studyAuthor } from '@console/lib/users';
import { wallParts } from '@core/lib/meetings';
import { useDisplayTimeZone, useTimeZoneChangeLock } from '@core/lib/use-display-timezone';
import type { Study } from '@studyclub/types';
import { Button, HelpPopover, Input, Modal } from '@studyclub/ui';

import { draftFields, isReusedDraft } from '../lib/reused-drafts';
import { saveRecruitmentZones } from '@/proto/lib/recruitment-zone-store';

/**
 * 정보 탭.
 *
 * **등록 팝업과 같은 폼을 그대로 편다.** 읽기 화면을 따로 두고 "수정" 버튼으로 팝업을 띄우면,
 * 운영자는 같은 정보를 두 가지 모양으로 보게 되고 어디를 눌러야 뭐가 바뀌는지 매번 확인해야 한다.
 * 여기서는 보이는 칸이 곧 고치는 칸이다.
 *
 * TODO(api): PATCH /api/studies/{id} · DELETE /api/studies/{id}
 */
export function StudyInfoTab({ study, onSave }: { study: Study; onSave?: (patch: Partial<Study>) => void }) {
  const zone = useDisplayTimeZone();
  const [form, setForm] = useState<StudyFormValues>(() => studyToForm(study, zone));
  const loadedStudyId = useRef(study.id);
  const dirty = useRef(false);
  useTimeZoneChangeLock(dirty.current);
  const [errors, setErrors] = useState<StudyFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // TODO(api): GET /api/admin/studies/{studyId} 의 discordLinked · discordChannelUrl — 저장된 값으로만 버튼을 가른다
  const [savedDiscordUrl, setSavedDiscordUrl] = useState(study.discord_url ?? '');
  const [discordLinked, setDiscordLinked] = useState(Boolean(study.discord_url));
  /** 「디스코드 채널 만들기」 창에 적는 이름. null 이면 창이 닫혀 있다. */
  const [discordName, setDiscordName] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  // TODO(api): 생성자 · 생성일시는 상세 응답에 없다 (PRD 개발 범위). 목 데이터에는 생성 시각이 없어 모집 시작일로 만든다
  const createdDate = study.publish_at ?? (isReusedDraft(study) ? new Date().toISOString().slice(0, 10) : undefined);
  const created = createdDate ? wallParts(new Date(`${createdDate}T01:00:00Z`), zone) : undefined;
  const discordBlocked = savedDiscordUrl
    ? '채널 주소를 지우고 저장하면 만들 수 있습니다.'
    : dirty.current
      ? '저장 후 만들 수 있습니다.'
      : undefined;

  useEffect(() => {
    if (loadedStudyId.current !== study.id) {
      loadedStudyId.current = study.id;
      dirty.current = false;
      setForm(studyToForm(study, zone));
      setErrors({});
      setSaved(false);
    } else if (!dirty.current) {
      // 모집 시간대 저장 알림으로 제목·설명 등 다른 입력값을 초기화하지 않는다.
      setForm((current) => ({
        ...current,
        recruitmentTimeZones: studyToForm(study, zone).recruitmentTimeZones,
        deadline: studyToForm(study, zone).deadline,
      }));
    }
  }, [study, zone]);

  function change(next: StudyFormValues) {
    dirty.current = true;
    setForm(next);
    setSaved(false);
  }

  async function save() {
    const e = validateStudyForm(form, studyToForm(study, zone));
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setSaving(true);
    // TODO(api): PATCH /api/studies/{id}
    await new Promise((r) => setTimeout(r, 400));
    dirty.current = false;
    setSavedDiscordUrl(form.discordUrl.trim());
    saveRecruitmentZones(study.id, form.recruitmentTimeZones);
    if (onSave) {
      const fields = await draftFields(form, zone);
      // 공개 상태에 딸린 모집 상태는 그대로 둔다
      onSave({ ...fields, recruitment: { ...fields.recruitment, status: study.recruitment?.status ?? 'closed' } });
    }
    setSaving(false);
    setSaved(true);
  }

  async function createDiscordChannel() {
    if (!discordName?.trim() || linking) return;
    setLinking(true);
    // TODO(api): POST /api/admin/studies/{studyId}/discord-link { name } — 성공하면 서버가 빈 채널 주소를 채운다
    await new Promise((r) => setTimeout(r, 600));
    const url = `https://discord.com/channels/demo/${study.study_id}`;
    setDiscordLinked(true);
    setSavedDiscordUrl(url);
    setForm((current) => ({ ...current, discordUrl: url }));
    setLinking(false);
    setDiscordName(null);
  }

  return (
    <div className='card px-6 py-5'>
      <div className='mb-6 flex flex-col gap-3 border-b border-border pb-4'>
        <dl data-anno='edit:5' className='flex flex-wrap gap-x-6 gap-y-1 type-body-sm'>
          <div className='flex gap-2'>
            <dt className='text-fg-muted'>생성자</dt>
            <dd>{studyAuthor(study).name}</dd>
          </div>
          <div className='flex gap-2'>
            <dt className='text-fg-muted'>생성일시</dt>
            <dd className='tnum'>{created ? `${created.date} ${created.time}` : '-'}</dd>
          </div>
        </dl>
        <section data-anno='edit:6' aria-label='디스코드 연결' className='flex flex-wrap items-center gap-3'>
          <span className='flex items-center gap-1.5'>
            <span className='type-label-lg'>디스코드 연결</span>
            <HelpPopover label='디스코드 연결 설명'>
              디스코드에 이 스터디의 카테고리 · 채널 · 역할을 만들고 참여 중인 크루에게 역할을 줍니다. 디스코드 채널
              주소가 있으면 지우고 저장한 뒤 만듭니다.
            </HelpPopover>
          </span>
          <span role='status' className='type-body-sm text-fg-muted'>
            {discordLinked ? '연결됨' : '미연결'}
          </span>
          {!discordLinked && (
            <span data-anno='edit:6-1'>
              <Button
                variant='secondary'
                disabled={Boolean(discordBlocked) || saving}
                onClick={() => setDiscordName(tx(study.title))}
              >
                디스코드 채널 만들기
              </Button>
            </span>
          )}
          {!discordLinked && discordBlocked && <span className='type-body-sm text-fg-muted'>{discordBlocked}</span>}
        </section>
      </div>

      <div data-anno='edit:1'>
        <StudyForm mode='edit' value={form} errors={errors} onChange={change} />
      </div>

      <div className='mt-6 flex items-center gap-3 border-t border-border pt-4'>
        {/* 삭제는 저장 버튼과 멀리 떨어뜨린다 — 잘못 누르면 되돌릴 수 없다 */}
        <Button
          type='button'
          variant='danger'
          data-anno='edit:3'
          onClick={() => setConfirmDelete(true)}
          disabled={saving}
        >
          스터디 삭제
        </Button>
        <div className='ml-auto flex items-center gap-3'>
          {saved && <span className='type-label-lg text-success-700'>저장되었습니다.</span>}
          <span data-anno='edit:2'>
            <Button onClick={save} loading={saving}>
              저장
            </Button>
          </span>
        </div>
      </div>

      <Modal
        open={discordName !== null}
        onClose={() => !linking && setDiscordName(null)}
        title='디스코드 채널 만들기'
        footer={
          <>
            <Button variant='secondary' disabled={linking} onClick={() => setDiscordName(null)}>
              취소
            </Button>
            <Button loading={linking} disabled={!discordName?.trim()} onClick={createDiscordChannel}>
              만들기
            </Button>
          </>
        }
      >
        <div data-anno='edit:6-2' className='py-2'>
          <Input
            label='디스코드 이름'
            help='카테고리와 역할의 이름입니다. 스터디 제목은 바뀌지 않습니다. 앞선 요청의 응답을 못 받았다면 디스코드에 이미 생겼는지 먼저 확인하세요.'
            data-autofocus
            disabled={linking}
            value={discordName ?? ''}
            onChange={(ev) => setDiscordName(ev.target.value)}
          />
        </div>
      </Modal>
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title='스터디 삭제'
        footer={
          <>
            {/* 결정을 묻는 모달 — 안전한 쪽이 기본 포커스를 받는다. Enter 로 삭제되면 안 된다 (POL-0008) */}
            <Button variant='secondary' data-autofocus onClick={() => setConfirmDelete(false)}>
              취소
            </Button>
            <Button variant='destructive' onClick={() => setConfirmDelete(false)}>
              삭제
            </Button>
          </>
        }
      >
        <div className='py-6 text-center'>
          <p className='type-label-lg text-fg'>‘{form.title}’ 스터디를 삭제합니다.</p>
          <p className='mt-1.5 type-body-sm text-balance text-fg-muted'>
            크루 명단 · 신청서 · 반 · 일정 · 출석 기록 · 보낸 공지도 함께 사라지며 되돌릴 수 없습니다.
          </p>
        </div>
      </Modal>
    </div>
  );
}

'use client';

import { notFound } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Study } from '@studyclub/types';

import { StudyConsole } from './StudyConsole';
import { readReusedDrafts, updateReusedDraft } from '../lib/reused-drafts';

/** 방금 등록한 스터디는 mock 에 없어 탭 저장분을 읽는다. 화면은 다른 스터디의 상세와 같다. */
export function DraftDetail({ id }: { id: string }) {
  const [study, setStudy] = useState<Study | null>();
  useEffect(() => {
    setStudy(readReusedDrafts().find((candidate) => String(candidate.study_id) === id) ?? null);
  }, [id]);
  if (study === undefined) return null;
  if (!study) notFound();
  return (
    <StudyConsole
      study={study}
      onSave={(patch) => {
        const latest = readReusedDrafts().find((draft) => draft.id === study.id) ?? study;
        const updated = { ...latest, ...patch };
        updateReusedDraft(updated);
        setStudy(updated);
      }}
    />
  );
}

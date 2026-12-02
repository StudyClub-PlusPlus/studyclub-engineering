'use client';

import { useMemo, useState } from 'react';

import { Button } from '@studyclub/ui';

import { copyStudyForm } from './form-schema';
import { StudyCreateDialog } from './StudyCreateDialog';
import type { ApiStudyDetail } from './types';

export function CopyStudyButton({ detail }: { detail: ApiStudyDetail }) {
  const [open, setOpen] = useState(false);
  const initial = useMemo(() => copyStudyForm(detail), [detail]);
  return (
    <>
      <Button size='sm' variant='secondary' onClick={() => setOpen(true)}>
        스터디 복제
      </Button>
      <StudyCreateDialog open={open} onClose={() => setOpen(false)} initial={initial} title='스터디 복제' />
    </>
  );
}

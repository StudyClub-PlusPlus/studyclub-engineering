import { Select } from '@studyclub/ui';

import type { WallTimeChoice } from '@/lib/wall-time';
export function FoldField({
  date,
  choices,
  value,
  onChange,
}: {
  date: string;
  choices: WallTimeChoice[];
  value?: string;
  onChange: (iso: string) => void;
}) {
  return (
    <Select
      label={date + ' 시각 구분'}
      value={choices.find((c) => c.iso === value)?.iso ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option disabled value=''>
        시계 전환 전후 선택
      </option>
      {choices.map((c) => (
        <option key={c.iso} value={c.iso}>
          {c.label}
        </option>
      ))}
    </Select>
  );
}

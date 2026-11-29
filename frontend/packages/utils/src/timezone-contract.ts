import { z } from 'zod';

export const recruitmentTimeZonesSchema = z.object({
  mode: z.enum(['unset', 'all', 'selected']),
  zones: z.array(z.string()),
});
export const formattedInstantSchema = z.object({
  displayTimeZone: z.string(),
  localDate: z.string(),
  localTime: z.string(),
  abbreviation: z.string().nullable(),
  offsetLabel: z.string(),
  dDay: z.number().nullable().optional(),
});
export const studyTimeFields = {
  recruitmentTimeZones: recruitmentTimeZonesSchema,
  recruitmentTimeZoneLabel: z.string(),
  recruitDeadlineFormatted: formattedInstantSchema.nullable(),
  startAtFormatted: formattedInstantSchema.nullable(),
};

export function formattedTimeLabel(value: z.infer<typeof formattedInstantSchema>) {
  return [value.localDate, value.localTime, value.abbreviation ?? value.offsetLabel].join(' ');
}

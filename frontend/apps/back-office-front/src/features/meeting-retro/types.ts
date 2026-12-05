import type { z } from 'zod';

import type { apiRetroListSchema, apiRetroStatusSchema } from '@/features/meeting-retro/response-schema';

export type ApiRetroStatus = z.infer<typeof apiRetroStatusSchema>;
export type ApiRetroList = z.infer<typeof apiRetroListSchema>;

export type RetroSectionKey = 'GOOD' | 'IMPROVE' | 'FEELING';

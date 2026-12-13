import { z } from 'zod';

export const workloadConfig = {
  EVENTFLOW_WORKLOAD: z.enum(['combined', 'http', 'worker']).default('combined'),
};

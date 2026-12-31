// What the server stores for a Devin account and the dashboard reads.
import { z } from 'zod';

export const PLUGIN_ID = 'xiaomengxin.devin';
export const DEVIN_KIND = `${PLUGIN_ID}:devin` as const;

export const devinConfigSchema = z.object({
  apiKey: z.string().min(1),
  cacheKeepalive: z.boolean().default(false),
});
export type DevinConfig = z.infer<typeof devinConfigSchema>;

const usageWindowSchema = z.object({
  id: z.enum(['daily', 'weekly', 'acu']),
  usedPercent: z.number(),
  resetsAt: z.string().nullable(),
  // The amounts behind the percentage, for a window Devin counts in ACUs.
  amount: z.string().nullable(),
});
export type DevinUsageWindow = z.infer<typeof usageWindowSchema>;

const observationSchema = z.object({
  fetchedAt: z.number(),
  account: z.object({ name: z.string(), plan: z.string() }).nullable(),
  windows: z.array(usageWindowSchema),
  balance: z.string().nullable(),
});
export type DevinObservation = z.infer<typeof observationSchema>;

export const devinStateSchema = z.object({
  attemptedAt: z.number(),
  observation: observationSchema.nullable(),
  error: z.string().nullable(),
});
export type DevinState = z.infer<typeof devinStateSchema>;

export const WINDOW_SECONDS: Record<DevinUsageWindow['id'], number | null> = {
  daily: 86_400,
  weekly: 604_800,
  acu: null,
};

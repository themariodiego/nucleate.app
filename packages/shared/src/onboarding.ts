import { z } from './zod';

export const stepKinds = ['profile', 'welcome', 'team', 'claim', 'claude', 'custom'] as const;
export type StepKind = (typeof stepKinds)[number];
export const onboardingSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    kind: z.enum(stepKinds),
    playbookId: z.string().nullable(),
    done: z.boolean(),
  }),
);
export type Onboarding = z.infer<typeof onboardingSchema>;

export const stepTitle = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{Cc}\u2028\u2029]*$/u);
export const checklistChange = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('add'), id: z.uuid(), title: stepTitle }),
  z.object({ kind: z.literal('include'), id: z.string(), enabled: z.boolean() }),
  z.object({ kind: z.literal('move'), id: z.string(), before: z.string() }),
]);
export type ChecklistChange = z.infer<typeof checklistChange>;

export const onboardingReport = z.object({
  steps: z.array(z.object({ id: z.string(), title: z.string(), enabled: z.boolean() })),
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      days: z.number(),
      done: z.number(),
      stuck: z.boolean(),
    }),
  ),
});
export type OnboardingReport = z.infer<typeof onboardingReport>;

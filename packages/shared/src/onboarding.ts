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

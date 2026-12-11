import { describe, expect, it } from 'vitest';
import {
  canAddGoal,
  goalLimits,
  linkGoalTaskSchema,
  newGoalSchema,
  updateGoalSchema,
} from './goals';

describe('goals shared schemas and rules', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  it('defaults new goals to private with empty note and trims inputs', () => {
    const parsed = newGoalSchema.parse({ id, title: '  Lead a workshop  ' });
    expect(parsed).toEqual({
      id,
      title: 'Lead a workshop',
      note: '',
      sharedWithLeads: false,
    });
  });

  it('normalizes whitespace in titles and rejects empty or over-length inputs', () => {
    expect(newGoalSchema.parse({ id, title: 'Line one\n  Line two' }).title).toBe(
      'Line one Line two',
    );
    expect(newGoalSchema.safeParse({ id, title: '   ' }).success).toBe(false);
    expect(newGoalSchema.safeParse({ id, title: 'a'.repeat(goalLimits.title + 1) }).success).toBe(
      false,
    );
    expect(
      newGoalSchema.safeParse({ id, title: 'Valid', note: 'n'.repeat(goalLimits.note + 1) })
        .success,
    ).toBe(false);
    expect(newGoalSchema.safeParse({ id: 'not-a-uuid', title: 'Valid' }).success).toBe(false);
  });

  it('accepts valid partial goal updates and rejects empty objects or unknown fields', () => {
    expect(updateGoalSchema.safeParse({ sharedWithLeads: true }).success).toBe(true);
    expect(updateGoalSchema.safeParse({ title: 'Updated goal', note: 'Details' }).success).toBe(
      true,
    );
    expect(updateGoalSchema.safeParse({}).success).toBe(false);
    expect(updateGoalSchema.safeParse({ sharedWithLeads: true, extra: 1 }).success).toBe(false);
  });

  it('validates task link payloads', () => {
    expect(linkGoalTaskSchema.safeParse({ taskId: 'demo-task-1' }).success).toBe(true);
    expect(linkGoalTaskSchema.safeParse({ taskId: '' }).success).toBe(false);
    expect(linkGoalTaskSchema.safeParse({}).success).toBe(false);
  });

  it('enforces the three-goal limit per season', () => {
    expect(canAddGoal(0)).toBe(true);
    expect(canAddGoal(1)).toBe(true);
    expect(canAddGoal(2)).toBe(true);
    expect(canAddGoal(3)).toBe(false);
    expect(canAddGoal(4)).toBe(false);
  });
});

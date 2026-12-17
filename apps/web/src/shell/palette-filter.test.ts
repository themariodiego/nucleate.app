import type { Task } from '@nucleate/shared';
import { describe, expect, it } from 'vitest';
import {
  buildPaletteItems,
  buildPalettePlaces,
  buildPaletteTasks,
  filterPaletteItems,
  groupPaletteItems,
  nextActiveIndex,
  paletteAnnouncement,
} from './palette-filter';

function sampleTask(overrides: Partial<Task> & Pick<Task, 'id' | 'title' | 'state'>): Task {
  return {
    why: 'Matters for the chapter.',
    done: 'Published and shared.',
    teamId: null,
    size: 'medium',
    due: null,
    playbookId: null,
    example: false,
    suggestedBy: null,
    yours: false,
    holder: null,
    givenBack: null,
    reviewer: null,
    submission: null,
    sentBack: null,
    approved: null,
    asked: null,
    snoozedUntil: null,
    ...overrides,
  };
}

describe('buildPalettePlaces (permission gating)', () => {
  it('shows standard places only to a regular member not on Partnerships', () => {
    const labels = buildPalettePlaces(
      { role: 'member', onPartnershipsTeam: false },
      { signInLinks: true },
    ).map((item) => item.label);

    expect(labels).toEqual([
      'Home',
      'Board',
      'Focus',
      'Rank',
      'Events',
      'Playbooks',
      'Growth',
      'People',
      'Teams',
      'Your profile',
      'Connect Claude',
      'Search',
      'Feedback',
    ]);
    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Invitations');
    expect(labels).not.toContain('Manage onboarding');
    expect(labels).not.toContain('Chapter health');
    expect(labels).not.toContain('Import');
    expect(labels).not.toContain('Partners');
  });

  it('hides lead-only and Partnerships places from a coordinator not on Partnerships', () => {
    const labels = buildPalettePlaces(
      { role: 'coordinator', onPartnershipsTeam: false },
      { signInLinks: true },
    ).map((item) => item.label);

    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Invitations');
    expect(labels).not.toContain('Manage onboarding');
    expect(labels).not.toContain('Chapter health');
    expect(labels).not.toContain('Import');
    expect(labels).not.toContain('Partners');
  });

  it('shows Partners (and not lead-only pages) to a member on the Partnerships team', () => {
    const labels = buildPalettePlaces(
      { role: 'member', onPartnershipsTeam: true },
      { signInLinks: true },
    ).map((item) => item.label);

    expect(labels).toContain('Partners');
    expect(labels).not.toContain('Settings');
    expect(labels).not.toContain('Invitations');
    expect(labels).not.toContain('Chapter health');
    expect(labels).not.toContain('Import');
  });

  it('shows lead-only and Partnerships places to a lead when sign-in links are on', () => {
    const labels = buildPalettePlaces(
      { role: 'lead', onPartnershipsTeam: false },
      { signInLinks: true },
    ).map((item) => item.label);

    expect(labels).toContain('Partners');
    expect(labels).toContain('Invitations');
    expect(labels).toContain('Manage onboarding');
    expect(labels).toContain('Chapter health');
    expect(labels).toContain('Settings');
    expect(labels).toContain('Import');
  });

  it('hides Invitations when sign-in links are switched off, matching MoreSheet', () => {
    const labels = buildPalettePlaces(
      { role: 'lead', onPartnershipsTeam: false },
      { signInLinks: false },
    ).map((item) => item.label);

    expect(labels).not.toContain('Invitations');
    expect(labels).toContain('Settings');
    expect(labels).toContain('Chapter health');
    expect(labels).toContain('Import');
    expect(labels).toContain('Partners');
  });
});

describe('buildPaletteTasks (on-board filtering, matching, ranking and cap)', () => {
  const teams = [
    { id: 't-events', name: 'Events' },
    { id: 't-ops', name: 'Operations' },
  ];

  it('includes only on-board tasks and excludes drafts, suggestions and declined items', () => {
    const tasks = [
      sampleTask({ id: '1', title: 'Open venue booking', state: 'open', teamId: 't-events' }),
      sampleTask({ id: '2', title: 'Secret lead draft', state: 'draft' }),
      sampleTask({ id: '3', title: 'Member suggestion', state: 'suggested' }),
      sampleTask({ id: '4', title: 'Declined idea', state: 'declined' }),
      sampleTask({
        id: '5',
        title: 'Finish budget sheet',
        state: 'in progress',
        teamId: 't-ops',
      }),
      sampleTask({ id: '6', title: 'Review slide deck', state: 'in review' }),
      sampleTask({ id: '7', title: 'Publish recap', state: 'done' }),
    ];

    const items = buildPaletteTasks(tasks, teams, '');
    expect(items.map((item) => item.label)).toEqual([
      'Open venue booking',
      'Finish budget sheet',
      'Review slide deck',
      'Publish recap',
    ]);
    expect(items[0]?.meta).toBe('Open · Events');
    expect(items[1]?.meta).toBe('In progress · Operations');
    expect(items[2]?.meta).toBe('In review');
    expect(items[3]?.meta).toBe('Done');
  });

  it('matches across title, team, state and holder and ranks title prefix matches first', () => {
    const tasks = [
      sampleTask({
        id: '1',
        title: 'Write welcome post',
        state: 'open',
        teamId: 't-events',
      }),
      sampleTask({
        id: '2',
        title: 'Events checklist',
        state: 'in progress',
        holder: { id: 'm1', name: 'Nora Example', photo: null },
      }),
      sampleTask({
        id: '3',
        title: 'Update chapter events guide',
        state: 'done',
      }),
    ];

    const byEvents = buildPaletteTasks(tasks, teams, 'events');
    expect(byEvents.map((item) => item.label)).toEqual([
      'Events checklist',
      'Update chapter events guide',
      'Write welcome post',
    ]);

    const byHolder = buildPaletteTasks(tasks, teams, 'nora');
    expect(byHolder.map((item) => item.label)).toEqual(['Events checklist']);
  });

  it('caps matching tasks at 8 items by default', () => {
    const tasks = Array.from({ length: 12 }, (_, index) =>
      sampleTask({
        id: `t-${index}`,
        title: `Chapter task ${index + 1}`,
        state: 'open',
      }),
    );

    const items = buildPaletteTasks(tasks, teams, 'chapter task');
    expect(items).toHaveLength(8);
  });
});

describe('filterPaletteItems & groupPaletteItems', () => {
  const member = { role: 'member' as const, onPartnershipsTeam: false };
  const tasks = [
    sampleTask({ id: 't1', title: 'Plan the first chapter meetup', state: 'open' }),
    sampleTask({ id: 't2', title: 'Hidden draft meetup', state: 'draft' }),
  ];

  it('keeps Actions, Places and Tasks in order and omits empty groups', () => {
    const all = buildPaletteItems({ member, tasks, teams: [], query: '', signInLinks: true });
    const grouped = groupPaletteItems(all);
    expect(grouped.map((g) => g.group)).toEqual(['actions', 'places', 'tasks']);
    expect(grouped[0]?.items[0]?.label).toBe('Start a focus session');

    const onlyTasks = filterPaletteItems(all, 'first chapter meetup');
    expect(onlyTasks.map((i) => i.label)).toEqual(['Plan the first chapter meetup']);
    expect(groupPaletteItems(onlyTasks).map((g) => g.group)).toEqual(['tasks']);
  });

  it('matches multi-word queries and keywords case-insensitively', () => {
    const all = buildPaletteItems({ member, tasks, teams: [], query: '', signInLinks: true });
    const claude = filterPaletteItems(all, 'mcp');
    expect(claude.map((i) => i.label)).toEqual(['Connect Claude']);

    const session = filterPaletteItems(all, 'start session');
    expect(session.map((i) => i.label)).toEqual(['Start a focus session']);

    const none = filterPaletteItems(all, 'nonexistent command xyz');
    expect(none).toEqual([]);
  });
});

describe('nextActiveIndex (keyboard index wrapping)', () => {
  it('returns -1 when the list is empty', () => {
    expect(nextActiveIndex(-1, 0, 'ArrowDown')).toBe(-1);
    expect(nextActiveIndex(0, 0, 'ArrowUp')).toBe(-1);
    expect(nextActiveIndex(0, 0, 'Home')).toBe(-1);
    expect(nextActiveIndex(0, 0, 'End')).toBe(-1);
  });

  it('wraps ArrowDown and ArrowUp and jumps with Home and End', () => {
    expect(nextActiveIndex(-1, 4, 'ArrowDown')).toBe(0);
    expect(nextActiveIndex(0, 4, 'ArrowDown')).toBe(1);
    expect(nextActiveIndex(3, 4, 'ArrowDown')).toBe(0);

    expect(nextActiveIndex(0, 4, 'ArrowUp')).toBe(3);
    expect(nextActiveIndex(2, 4, 'ArrowUp')).toBe(1);
    expect(nextActiveIndex(-1, 4, 'ArrowUp')).toBe(3);

    expect(nextActiveIndex(2, 4, 'Home')).toBe(0);
    expect(nextActiveIndex(0, 4, 'End')).toBe(3);
  });
});

describe('paletteAnnouncement (loading vs empty state)', () => {
  it('announces loading rather than empty while tasks are still loading', () => {
    expect(paletteAnnouncement(0, 'loading')).toBe('Loading tasks…');
  });

  it('announces empty once tasks have finished loading or failed', () => {
    expect(paletteAnnouncement(0, 'ready')).toBe('No matching commands or tasks.');
    expect(paletteAnnouncement(0, 'error')).toBe('No matching commands or tasks.');
  });

  it('announces singular and plural result counts when matches exist', () => {
    expect(paletteAnnouncement(1, 'loading')).toBe('1 result available.');
    expect(paletteAnnouncement(1, 'ready')).toBe('1 result available.');
    expect(paletteAnnouncement(5, 'ready')).toBe('5 results available.');
  });
});

import type { ActivityEntry, Me, Playbook, Task, Tasks } from '@nucleate/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readOfflineMe,
  readOfflineSession,
  saveOfflineMe,
  saveOfflineSession,
} from './offline-boot';
import {
  readOfflinePlaybooks,
  readOfflineTaskActivity,
  readOfflineTasks,
  saveOfflinePlaybooks,
  saveOfflineTaskActivity,
  saveOfflineTasks,
  saveOpenedPlaybook,
} from './offline-cache';
import { enqueueOfflineAction } from './offline-queue';
import { clearOfflineData, OFFLINE_PREFIX } from './offline-shell';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const sampleMe = (slug: string, id: string, name: string): Me => ({
  chapter: { slug, name: slug === 'alpha' ? 'Alpha' : 'Beta', accent: 'green' },
  member: {
    id,
    name,
    role: 'member',
    email: `${id}@nucleate.test`,
    photo: null,
    line: 'Private bio line',
    work: 'Private work line',
    skills: ['Outreach'],
    wants: ['Partnerships'],
    timeZone: 'Europe/Copenhagen',
    showEmail: false,
    showWorking: true,
    onPartnershipsTeam: false,
  },
});

const sampleTask = (id: string, title: string): Task => ({
  id,
  title,
  teamId: 'team-1',
  size: 'medium',
  due: '2026-12-20',
  why: 'Keep volunteers moving.',
  done: 'Published and shared.',
  playbookId: 'guide-1',
  state: 'open',
  example: false,
  yours: false,
  suggestedBy: null,
  holder: null,
  reviewer: null,
  givenBack: null,
  submission: null,
  sentBack: null,
  approved: null,
  asked: null,
  snoozedUntil: null,
});

const sampleBoard = (tasks: Task[]): Tasks => ({
  tasks,
  teams: [{ id: 'team-1', name: 'Operations' }],
  playbooks: [{ id: 'guide-1', title: 'Welcome guide' }],
  templates: [],
  xp: { small: 10, medium: 25, large: 50 },
  timeZone: 'Europe/Copenhagen',
});

const sampleGuide = (id: string, title: string): Playbook => ({
  id,
  title,
  category: 'Getting started',
  purpose: 'How our chapter works.',
  body: '## First steps\n\nPick an open task from the board.',
  owner: 'Asta Example',
  reviewedAt: '2026-12-01T09:00:00.000Z',
  reviewDue: null,
  version: 1,
});

describe('offline-cache scoping and privacy', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores redacted shell identity without persisting email or personal bio fields', () => {
    saveOfflineSession([{ slug: 'alpha', name: 'Alpha' }]);
    saveOfflineMe('alpha', sampleMe('alpha', 'member-a', 'Nora Example'));

    expect(readOfflineSession()).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });
    const cached = readOfflineMe('alpha', 'member-a');
    expect(cached).not.toBeNull();
    expect(cached?.member.id).toBe('member-a');
    expect(cached?.member.name).toBe('Nora Example');
    expect(cached?.member.email).toBe('');
    expect(cached?.member.work).toBe('');
    expect(cached?.member.skills).toEqual([]);
    expect(cached?.member.wants).toEqual([]);
    expect(readOfflineMe('alpha', 'member-b')).toBeNull();
    expect(readOfflineMe('beta', 'member-a')).toBeNull();
  });

  it('populates and preserves offline session chapters in saveOfflineMe for deep links and chapter switches', () => {
    // Deep link straight into /alpha/board without visiting / first.
    saveOfflineMe('alpha', sampleMe('alpha', 'member-a', 'Nora Example'));
    expect(readOfflineSession()).toEqual({ chapters: [{ slug: 'alpha', name: 'Alpha' }] });

    // Preserves full chapter list when already saved from /.
    saveOfflineSession([
      { slug: 'alpha', name: 'Alpha' },
      { slug: 'beta', name: 'Beta' },
    ]);
    saveOfflineMe('alpha', sampleMe('alpha', 'member-a', 'Nora Example'));
    expect(readOfflineSession()).toEqual({
      chapters: [
        { slug: 'alpha', name: 'Alpha' },
        { slug: 'beta', name: 'Beta' },
      ],
    });

    // Switching chapters wipes prior chapter data and still enables offline / boot for the new chapter.
    saveOfflineMe('beta', sampleMe('beta', 'member-a', 'Nora Example'));
    expect(readOfflineSession()).toEqual({ chapters: [{ slug: 'beta', name: 'Beta' }] });
    expect(readOfflineMe('alpha', 'member-a')).toBeNull();
    expect(readOfflineMe('beta', 'member-a')?.chapter.slug).toBe('beta');
  });

  it('caches and reads visited tasks, task activity, playbook list, and opened playbooks for the active member', () => {
    const board = sampleBoard([sampleTask('task-1', 'Book a room')]);
    const activity: ActivityEntry[] = [
      {
        kind: 'comment',
        id: 'comment-1',
        by: { id: 'member-a', name: 'Nora Example', photo: null },
        body: 'Checking room capacity.',
        mentions: [],
        at: '2026-12-12T10:00:00.000Z',
        editedAt: null,
      },
    ];
    const welcome = sampleGuide('guide-1', 'Welcome guide');
    const ops = sampleGuide('guide-2', 'Ops handbook');

    saveOfflineTasks('alpha', 'member-a', board);
    saveOfflineTaskActivity('alpha', 'member-a', 'task-1', activity);
    saveOfflinePlaybooks('alpha', 'member-a', [welcome]);
    saveOpenedPlaybook('alpha', 'member-a', ops);

    expect(readOfflineTasks('alpha', 'member-a')?.tasks.map((t) => t.title)).toEqual([
      'Book a room',
    ]);
    expect(readOfflineTaskActivity('alpha', 'member-a', 'task-1')).toEqual(activity);
    expect(readOfflinePlaybooks('alpha', 'member-a')?.map((g) => g.id)).toEqual([
      'guide-1',
      'guide-2',
    ]);
  });

  it('never leaks member A cached tasks or playbooks to member B and wipes member A on account switch', () => {
    saveOfflineMe('alpha', sampleMe('alpha', 'member-a', 'Nora Example'));
    saveOfflineTasks('alpha', 'member-a', sampleBoard([sampleTask('task-a', 'Nora suggestion')]));
    saveOfflinePlaybooks('alpha', 'member-a', [sampleGuide('guide-1', 'Alpha guide')]);
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-a',
      taskTitle: 'Nora suggestion',
      body: 'Offline note from Nora',
    });

    // Member B cannot read member A's data even before saving their own.
    expect(readOfflineTasks('alpha', 'member-b')).toBeNull();
    expect(readOfflinePlaybooks('alpha', 'member-b')).toBeNull();
    expect(readOfflineTaskActivity('alpha', 'member-b', 'task-a')).toBeNull();

    // Signing in as member B immediately wipes member A's offline entries and queue.
    saveOfflineMe('alpha', sampleMe('alpha', 'member-b', 'Carl Example'));
    expect(readOfflineTasks('alpha', 'member-a')).toBeNull();
    expect(readOfflinePlaybooks('alpha', 'member-a')).toBeNull();
    const remainingKeys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.includes('member-a')) remainingKeys.push(key);
    }
    expect(remainingKeys).toEqual([]);
  });

  it('wipes all offline keys immediately on clearOfflineData (sign-out or access loss)', () => {
    saveOfflineSession([{ slug: 'alpha', name: 'Alpha' }]);
    saveOfflineMe('alpha', sampleMe('alpha', 'member-a', 'Nora Example'));
    saveOfflineTasks('alpha', 'member-a', sampleBoard([sampleTask('task-1', 'Book a room')]));
    saveOfflinePlaybooks('alpha', 'member-a', [sampleGuide('guide-1', 'Welcome guide')]);
    // Unrelated localStorage keys must stay untouched.
    storage.setItem('unrelated-key', 'keep-me');

    clearOfflineData();

    expect(readOfflineSession()).toBeNull();
    expect(readOfflineMe('alpha', 'member-a')).toBeNull();
    expect(readOfflineTasks('alpha', 'member-a')).toBeNull();
    expect(readOfflinePlaybooks('alpha', 'member-a')).toBeNull();
    expect(storage.getItem('unrelated-key')).toBe('keep-me');
    for (let i = 0; i < storage.length; i += 1) {
      expect(storage.key(i)?.startsWith(OFFLINE_PREFIX)).toBe(false);
    }
  });

  it('overlays pending offline task moves and comments onto cached reads', () => {
    saveOfflineTasks('alpha', 'member-a', sampleBoard([sampleTask('task-1', 'Book a room')]));
    saveOfflineTaskActivity('alpha', 'member-a', 'task-1', []);

    enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Calling the venue after my train.',
    });

    const tasks = readOfflineTasks('alpha', 'member-a');
    expect(tasks?.tasks[0]?.state).toBe('in progress');
    expect(tasks?.tasks[0]?.holder?.name).toBe('Nora Example');

    const activity = readOfflineTaskActivity('alpha', 'member-a', 'task-1');
    expect(activity).toHaveLength(1);
    expect(activity?.[0]?.kind).toBe('comment');
    if (activity?.[0]?.kind === 'comment') {
      expect(activity[0].body).toBe('Calling the venue after my train.');
      expect(activity[0].id.startsWith('pending:')).toBe(true);
    }
  });
});

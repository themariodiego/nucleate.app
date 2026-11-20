#!/usr/bin/env node
// The board. One source of truth for where every story stands: docs/tracker/board.json.
// Skills and people change the board only through this script, never by editing the file.
//
// Six states, as in the Claude Code workshop:
//   New -> In Progress -> In Review -> In QA -> In Acceptance -> Done
// Three roles:
//   Developer  moves between New, In Progress and In Review          (/implement-story)
//   QA         moves between In Review, In QA and In Acceptance,
//              and pushes back to In Progress with a reason           (/review-pr, /qa-evidence)
//   PO         a person. Accepts (Done) or sends back. Agents are blocked from this role by a hook.
//
// Usage (run from the repository root):
//   node scripts/board.mjs list [--epic N] [--status "In QA"] [--json]
//   node scripts/board.mjs summary
//   node scripts/board.mjs show NA-17
//   node scripts/board.mjs next [--epic N]
//   node scripts/board.mjs move NA-17 "In Progress" --from "New" --role Developer --author Claude [--comment "..."]
//   node scripts/board.mjs comment NA-17 --role "AI Dev" --author Claude --body "Started from a1b2c3d."
//   node scripts/board.mjs comment NA-17 --role "AI QA" --author Claude --body-file test-results/summary.md
//   node scripts/board.mjs evidence NA-17 --ac 2 --result pass --label "Wrong link shows an error" --video path/to/video.webm [--url https://...]
//   node scripts/board.mjs check          backlog check: PRD, epics, stories and board agree
//   node scripts/board.mjs render         writes docs/tracker/board.md (readable on a phone). Every change does this too
//   node scripts/board.mjs gallery NA-17 --url https://...    where the story's published videos are (pnpm evidence:publish)
//   node scripts/board.mjs accept NA-17 --author "Your name"                 (people only)
//   node scripts/board.mjs send-back NA-17 --author "Your name" --comment "Why"   (people only)
//
// Exit codes: 0 ok, 1 usage or validation error, 9 conflict (the ticket is not where you expected).
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, statSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'docs', 'tracker', 'board.json');
const STATUSES = ['New', 'In Progress', 'In Review', 'In QA', 'In Acceptance', 'Done'];
const MOVES = {
  Developer: { from: ['New', 'In Progress', 'In Review'], to: ['New', 'In Progress', 'In Review'] },
  QA: { from: ['In Review', 'In QA', 'In Acceptance'], to: ['In Review', 'In QA', 'In Acceptance', 'In Progress'] },
  PO: { from: ['In Acceptance', 'Done'], to: ['Done', 'In Progress', 'In Acceptance'] },
};

const argv = process.argv.slice(2);
const cmd = argv[0];
const positional = [];
const opts = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) opts[a.slice(2)] = true;
    else {
      opts[a.slice(2)] = next;
      i++;
    }
  } else positional.push(a);
}

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}
function load() {
  if (!existsSync(DATA)) fail(`Missing ${DATA}. The board data ships with the repository.`);
  return JSON.parse(readFileSync(DATA, 'utf8'));
}
function save(board) {
  writeFileSync(DATA, JSON.stringify(board, null, 2) + '\n');
  // The page the product owner reads changes with every change to the board, not when someone remembers.
  render(board);
}
// The page says nothing of when it was written. A line with the minute in it is a line that every
// branch changes, so any two branches that touched the board would conflict there. And every line
// that is worked out from stories stands with the epic those stories belong to: its count, and
// what waits for the product owner. Changes to two epics then never meet in one line, and a page
// that git joined from two branches is the page this function would write.
function render(board) {
  const lines = [`# ${board.project.name} board`, '', 'What waits for you is the line in bold under its epic. Change the board with `node scripts/board.mjs`, never by hand.', ''];
  for (const e of board.items.filter((x) => x.type === 'Epic')) {
    const group = stories(board).filter((s) => s.parent === e.key);
    const done = group.filter((s) => s.status === 'Done').length;
    lines.push(`## Epic ${e.number}: ${e.title} (${done}/${group.length} done)`, '');
    const waiting = group.filter((s) => s.status === 'In Acceptance');
    if (waiting.length) lines.push(waitingLine(waiting), '');
    lines.push('| Key | Story | Status | Evidence |', '| --- | --- | --- | --- |');
    for (const s of group) {
      const ev = (s.comments || []).flatMap((c) => c.attachments || []);
      // A criterion counts as its newest recording says: an earlier fail that was fixed is not a fail.
      const newest = [...new Map(ev.map((a) => [a.ac, a])).values()];
      const passed = newest.filter((a) => a.result === 'pass').length;
      const link = watchLink(s);
      const evidence = [newest.length ? `${passed}/${newest.length} pass` : '', link ? `[watch](${link})` : ''].filter(Boolean).join(' · ');
      lines.push(`| ${s.key} | ${s.story} ${s.title} | ${s.status} | ${evidence} |`);
    }
    lines.push('');
  }
  writeFileSync(join(ROOT, 'docs', 'tracker', 'board.md'), lines.join('\n'));
}
// Where a story's videos can be watched: its page in the gallery, or the newest link QA recorded.
function watchLink(s) {
  const ev = (s.comments || []).flatMap((c) => c.attachments || []);
  return s.gallery || [...ev].reverse().find((a) => a.url)?.url;
}
// What waits for the product owner in an epic, and what to do about it: the first thing under the epic's heading.
function waitingLine(waiting) {
  const named = waiting.map((s) => (watchLink(s) ? `${s.key} ([watch](${watchLink(s)}))` : s.key));
  const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(named);
  const [them, one] = waiting.length === 1 ? ['it', 'it'] : ['them', 'one'];
  return `**Waiting for you: ${listed}.** Merge this epic’s pull request to accept ${them}, or comment \`send back ${waiting[0].key}: your reason\` on it to return ${one}.`;
}
function now() {
  return new Date().toISOString().slice(0, 16);
}
function find(board, key) {
  const item = board.items.find((x) => x.key.toLowerCase() === String(key || '').toLowerCase());
  if (!item) fail(`"${key}" is not on the board.`);
  return item;
}
function stories(board) {
  return board.items.filter((x) => x.type === 'Story');
}
function epicOf(board, story) {
  return board.items.find((x) => x.key === story.parent);
}
function addComment(item, { author, role, body, attachments }) {
  item.comments = item.comments || [];
  item.comments.push({ at: now(), author: author || 'Claude', role: role || 'AI Dev', body, ...(attachments ? { attachments } : {}) });
  item.updated = now();
  item.updates = (item.updates || 0) + 1;
}
function move(board, item, to, { from, role, author, comment }) {
  if (!STATUSES.includes(to)) fail(`Unknown status "${to}". Use one of: ${STATUSES.join(', ')}.`);
  if (!MOVES[role]) fail(`Unknown role "${role}". Use Developer, QA or PO.`);
  if (item.type !== 'Story') fail('Only stories move. An epic follows its stories.');
  if (from && item.status !== from) {
    console.error(`Conflict: ${item.key} is in "${item.status}", not "${from}". Someone moved it. Leave it where it is and report it.`);
    process.exit(9);
  }
  const rule = MOVES[role];
  if (!rule.from.includes(item.status) || !rule.to.includes(to)) {
    fail(`${role} may not move ${item.key} from "${item.status}" to "${to}".`);
  }
  const pushBack = to === 'In Progress' && ['In Review', 'In QA', 'In Acceptance', 'Done'].includes(item.status);
  if (pushBack && !comment) fail('Sending a story back to In Progress needs --comment with the reason. It becomes the to-do list.');
  const before = item.status;
  item.status = to;
  addComment(item, { author, role: role === 'PO' ? 'PO' : role === 'QA' ? 'AI QA' : 'AI Dev', body: comment ? `${before} -> ${to}. ${comment}` : `${before} -> ${to}.` });
  save(board);
  console.log(`${item.key}: ${before} -> ${to}`);
}

// ---------- backlog check (docs/prds, docs/epics, docs/stories and the board agree) ----------
function backlogCheck(board) {
  const failures = [];
  const warnings = [];
  const docs = join(ROOT, 'docs');
  const read = (dir) =>
    existsSync(join(docs, dir))
      ? readdirSync(join(docs, dir))
          .filter((f) => f.endsWith('.md'))
          .map((f) => ({ file: `docs/${dir}/${f}`, text: readFileSync(join(docs, dir, f), 'utf8') }))
      : [];
  const prds = read('prds');
  const epicsFiles = read('epics');
  const storyFiles = read('stories');
  if (!prds.length) failures.push('No PRD in docs/prds/.');
  if (!epicsFiles.length) failures.push('No epics file in docs/epics/.');
  if (!storyFiles.length) failures.push('No stories files in docs/stories/.');

  const prdText = prds.map((p) => p.text).join('\n');
  const ids = (re) => [...new Set([...prdText.matchAll(re)].map((m) => m[1]))];
  const must = ids(/^\|\s*(R\d+)\s*\|/gm);
  const nice = ids(/^\|\s*(N\d+)\s*\|/gm);
  const nonf = ids(/^\|\s*(NF\d+)\s*\|/gm);
  const known = new Set([...must, ...nice, ...nonf]);

  const epicsText = epicsFiles.map((e) => e.text).join('\n');
  const covered = new Set();
  const keysSeen = new Map();
  const noteKey = (key, where) => {
    if (keysSeen.has(key)) failures.push(`Work item ${key} appears twice (${keysSeen.get(key)} and ${where}).`);
    keysSeen.set(key, where);
  };
  for (const m of epicsText.matchAll(/^## (Epic \d+: .+)\n\*\*Work Item:\*\* \[?([A-Z]+-\d+)/gm)) noteKey(m[2], m[1]);
  for (const m of epicsText.matchAll(/^## (Epic \d+: .+)\n(?!\*\*Work Item:\*\*)/gm)) failures.push(`${m[1]} has no **Work Item:** key.`);

  for (const sf of storyFiles) {
    const first = sf.text.split('\n')[0];
    if (!/^Epic: \[Epic \d+: .+\]\(\.\.\/epics\/.+\.md\)/.test(first)) failures.push(`${sf.file}: first line must link to its epic.`);
    const blocks = sf.text.split(/^## /m).slice(1);
    for (const block of blocks) {
      const title = block.split('\n')[0].trim();
      const key = (block.match(/\*\*Work Item:\*\* \[?([A-Z]+-\d+)/) || [])[1];
      if (!key) {
        failures.push(`${sf.file}: "${title}" has no **Work Item:** key.`);
        continue;
      }
      noteKey(key, `${sf.file} "${title}"`);
      const cov = (block.match(/\*\*Covers:\*\* (.+)/) || [])[1] || '';
      const covIds = [...cov.matchAll(/\b(NF\d+|R\d+|N\d+)\b/g)].map((m) => m[1]);
      if (!covIds.length) failures.push(`${key} "${title}" has no **Covers:** line.`);
      for (const id of covIds) {
        if (!known.has(id)) failures.push(`${key} covers ${id}, which is not in the PRD.`);
        covered.add(id);
      }
      if (!new RegExp(`\\)\\s*·\\s*${key}\\b`).test(epicsText)) failures.push(`${key} "${title}" is missing from its epic's **Stories:** list.`);
      const acs = (block.match(/\*\*Acceptance criteria\*\*\n((?:- .+\n?)+)/) || [])[1];
      if (!acs) failures.push(`${key} "${title}" has no acceptance criteria.`);
      const item = board.items.find((x) => x.key === key);
      if (!item) failures.push(`${key} is not on the board.`);
      else if (!STATUSES.includes(item.status)) failures.push(`${key} has an unknown status "${item.status}".`);
    }
  }
  for (const m of epicsText.matchAll(/·\s*([A-Z]+-\d+)\s*$/gm)) {
    if (!keysSeen.has(m[1])) failures.push(`An epic lists ${m[1]}, but no story has that key.`);
  }
  for (const id of must) if (!covered.has(id)) failures.push(`Must Have ${id} is not covered by any story.`);
  for (const id of nonf) if (!covered.has(id)) warnings.push(`Non-functional ${id} is not named by any story. It still applies to every story; the review checks it.`);
  for (const id of nice) if (!covered.has(id)) warnings.push(`Nice to Have ${id} is not covered by any story.`);

  const st = stories(board);
  const counts = STATUSES.map((s) => `${st.filter((x) => x.status === s).length} ${s}`).join(', ');
  const mustCovered = must.filter((id) => covered.has(id)).length;
  console.log(`Backlog check: ${failures.length ? 'FAIL' : 'PASS'}`);
  console.log(`Stories: ${st.length} (${counts}) · Must Have covered: ${mustCovered}/${must.length}`);
  console.log('Failures:');
  console.log(failures.length ? failures.map((f) => `- ${f}`).join('\n') : '- none');
  console.log('Warnings:');
  console.log(warnings.length ? warnings.map((w) => `- ${w}`).join('\n') : '- none');
  process.exit(failures.length ? 1 : 0);
}

// ---------- commands ----------
const board = load();

switch (cmd) {
  case 'list': {
    let items = stories(board);
    if (opts.epic) items = items.filter((s) => (epicOf(board, s)?.title || '').length && epicOf(board, s).number === Number(opts.epic));
    if (opts.status) items = items.filter((s) => s.status === opts.status);
    if (opts.json) {
      console.log(JSON.stringify(items, null, 2));
      break;
    }
    for (const status of STATUSES) {
      const group = items.filter((s) => s.status === status);
      if (!group.length) continue;
      console.log(`\n${status.toUpperCase()} (${group.length})`);
      for (const s of group) console.log(`  ${s.key}  ${s.story}  ${s.title}`);
    }
    break;
  }
  case 'summary': {
    for (const e of board.items.filter((x) => x.type === 'Epic')) {
      const group = stories(board).filter((s) => s.parent === e.key);
      const n = (st) => group.filter((s) => s.status === st).length;
      const waiting = n('In Acceptance') ? `, ${n('In Acceptance')} waiting for acceptance` : '';
      console.log(`Epic ${e.number} ${e.title}: ${n('Done')}/${group.length} done${waiting}`);
    }
    const inFlight = stories(board).filter((s) => ['In Progress', 'In Review', 'In QA'].includes(s.status));
    if (inFlight.length) console.log(`In flight: ${inFlight.map((s) => `${s.key} (${s.status})`).join(', ')}`);
    break;
  }
  case 'show': {
    const item = find(board, positional[0]);
    console.log(`${item.key}  ${item.type}  ${item.story || ''}  ${item.title}`);
    console.log(`Status: ${item.status}   Source: ${item.source}`);
    for (const c of item.comments || []) {
      console.log(`\n[${c.at}] ${c.author} (${c.role})\n${c.body}`);
      for (const a of c.attachments || []) console.log(`  attachment: AC${a.ac} ${a.result} ${a.path || ''} ${a.url || ''}`);
    }
    break;
  }
  case 'next': {
    let items = stories(board);
    if (opts.epic) items = items.filter((s) => epicOf(board, s)?.number === Number(opts.epic));
    const pick = items.find((s) => s.status === 'In Progress') || items.find((s) => s.status === 'New');
    console.log(pick ? `${pick.key}  ${pick.story}  ${pick.title}  (${pick.status})` : 'Nothing is New or In Progress here.');
    break;
  }
  case 'move': {
    const item = find(board, positional[0]);
    move(board, item, positional[1], { from: opts.from, role: opts.role, author: opts.author, comment: opts.comment });
    break;
  }
  case 'comment': {
    const item = find(board, positional[0]);
    const body = opts['body-file'] ? readFileSync(opts['body-file'], 'utf8').trim() : opts.body;
    if (!body || body === true) fail('A comment needs --body "text" or --body-file path.');
    addComment(item, { author: opts.author, role: opts.role, body });
    save(board);
    console.log(`Commented on ${item.key}.`);
    break;
  }
  case 'evidence': {
    const item = find(board, positional[0]);
    const ac = Number(opts.ac);
    if (!ac || !['pass', 'fail'].includes(opts.result)) fail('Evidence needs --ac <number> and --result pass|fail.');
    const attachment = { type: 'video', ac, result: opts.result, label: opts.label || `AC${ac}` };
    if (opts.video) {
      if (!existsSync(opts.video)) fail(`No video at ${opts.video}.`);
      const bytes = statSync(opts.video).size;
      if (bytes < 200 * 1024) console.error(`Warning: ${opts.video} is only ${bytes} bytes. A tiny file is not real evidence.`);
      const dir = join(ROOT, 'evidence', item.key);
      mkdirSync(dir, { recursive: true });
      const dest = join(dir, `ac${ac}.webm`);
      copyFileSync(opts.video, dest);
      attachment.path = `evidence/${item.key}/ac${ac}.webm`;
      attachment.bytes = bytes;
    }
    if (opts.url && opts.url !== true) attachment.url = opts.url;
    if (!attachment.path && !attachment.url && opts.result === 'pass') fail('A pass needs --video or --url. No evidence is a fail.');
    addComment(item, { author: opts.author, role: 'AI QA', body: `AC${ac} — ${attachment.label}: ${opts.result}`, attachments: [attachment] });
    save(board);
    console.log(`Evidence recorded on ${item.key}: AC${ac} ${opts.result}.`);
    break;
  }
  case 'accept': {
    const item = find(board, positional[0]);
    if (!opts.author || opts.author === true) fail('Acceptance is signed: add --author "Your name".');
    move(board, item, 'Done', { from: 'In Acceptance', role: 'PO', author: opts.author, comment: opts.comment || 'Accepted.' });
    break;
  }
  case 'send-back': {
    const item = find(board, positional[0]);
    if (!opts.author || opts.author === true) fail('Add --author "Your name".');
    if (!opts.comment || opts.comment === true) fail('Say why with --comment "...". It becomes the builder\'s to-do list.');
    move(board, item, 'In Progress', { role: 'PO', author: opts.author, comment: opts.comment });
    break;
  }
  case 'check':
    backlogCheck(board);
    break;
  case 'gallery': {
    const item = find(board, positional[0]);
    if (!/^https:\/\//.test(String(opts.url))) fail('Say where the videos are published with --url https://...');
    item.gallery = opts.url;
    save(board);
    console.log(`${item.key}: evidence at ${opts.url}`);
    break;
  }
  case 'render':
    render(board);
    console.log('Wrote docs/tracker/board.md');
    break;
  default:
    fail('Commands: list, summary, show, next, move, comment, evidence, gallery, check, render, accept, send-back. See the top of scripts/board.mjs.');
}

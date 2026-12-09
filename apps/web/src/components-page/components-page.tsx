import { Archive, CalendarDays, Handshake, Palette, Pin, Sprout } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { hasRoobert } from '../brand-font';
import { ToldRow } from '../notifications/notifications-card';
import { inSentence } from '../ui/title-link';
import { ActivityRow } from '../tasks/activity';
import { MentionChoices } from '../tasks/comment-field';
import { LevelBar, MilestoneRow } from '../profile/progress-card';
import { SeasonHead } from '../rank/rank-season';
import { PlaceRow } from '../rank/rank-weeks';
import { NudgeQuestion, Refused } from '../tasks/task-actions';
import { breakable, HolderLine } from '../tasks/task-parts';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Choice } from '../ui/choice';
import { ColourChoice } from '../ui/colour-choice';
import { ControlGroup } from '../ui/control-group';
import { EmptyState } from '../ui/empty-state';
import { Field, TextArea } from '../ui/field';
import { AskSheet } from '../ui/ask-sheet';
import { LeaveSheet } from '../ui/leave-guard';
import { Logo } from '../ui/logo';
import { Orb } from '../ui/orb';
import { PillChoice } from '../ui/pill-choice';
import { Segmented, tabId } from '../ui/segmented';
import { Select } from '../ui/select';
import { Sheet } from '../ui/sheet';
import { Stat } from '../ui/stat';
import { Symbol } from '../ui/symbol';
import { Tag } from '../ui/tag';
import { Toast, useToast } from '../ui/toast';
import { words } from './words';

/** One block of the page: a heading on the canvas and a card under it. */
function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-16">
      <h2 id={id} className="px-card text-title">
        {title}
      </h2>
      <Card className="grid gap-24">{children}</Card>
    </section>
  );
}

// One column, no wider than a page for reading. From `lg` up two, the first the wider: three
// buttons side by side need it.
const columns = 'mx-auto grid w-full max-w-reading gap-x-24 gap-y-48 lg:max-w-none lg:grid-cols-12';
const wide = 'grid content-start gap-48 lg:col-span-7';
const narrow = 'grid content-start gap-48 lg:col-span-5';

/** A few specimens side by side, with a line that says what they have in common. */
function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="grid gap-12">
      {label && <p className="text-caption text-ink-soft">{label}</p>}
      <div className="flex flex-wrap items-end gap-12">{children}</div>
    </div>
  );
}

const colours = {
  carries: ['canvas', 'surface', 'line', 'line-strong', 'ink-soft', 'ink-hover', 'ink'],
  // Each colour of the brand, then its light and its dark partner.
  // The accent first: the brand green, unless a chapter's leads chose another for its screens.
  partners: ['accent', 'green', 'blue', 'purple', 'yellow', 'red'].flatMap((colour) => [
    colour,
    `${colour}-tint`,
    `${colour}-ink`,
  ]),
};

/**
 * A colour token with its name and its value. The value is read from the stylesheet as the swatch is
 * drawn, so that what is written under a colour cannot differ from the colour.
 */
function Swatch({ token }: { token: string }) {
  const variable = `--color-${token}`;
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable);
  return (
    <div className="grid gap-4">
      <div
        className="h-48 rounded-field border border-line"
        style={{ backgroundColor: `var(${variable})` }}
      />
      <p className="text-caption">{token}</p>
      <p className="text-caption text-ink-soft uppercase">{value}</p>
    </div>
  );
}

const typeScale = [
  { name: words.type.display64, size: 'text-display-lg' },
  { name: words.type.display44, size: 'text-display' },
  { name: words.type.title32, size: 'text-title-lg' },
  { name: words.type.title24, size: 'text-title' },
  { name: words.type.title20, size: 'text-title-sm' },
  { name: words.type.body17, size: 'text-body' },
  { name: words.type.body15, size: 'text-body-sm' },
  { name: words.type.caption13, size: 'text-caption' },
];

type Segment = keyof typeof words.segmented.choices;
const segments = (Object.keys(words.segmented.choices) as Segment[]).map((id) => ({
  id,
  name: words.segmented.choices[id],
}));

const filters = [
  { name: words.chips.design, icon: Palette },
  { name: words.chips.events, icon: CalendarDays },
  { name: words.chips.partners, icon: Handshake },
  { name: words.chips.growth, icon: Sprout },
];

/** A season's head with a menu that chooses, as Rank's Season tab has it. */
function ShownSeason() {
  const seasons = words.rows.seasons;
  const [shown, show] = useState<string>(seasons[0].id);
  return (
    <SeasonHead
      seasons={seasons}
      shown={seasons.find(({ id }) => id === shown) ?? seasons[0]}
      timeZone="UTC"
      onChoose={show}
    />
  );
}

/** Shows the building blocks of the interface, each in all its states. Local app and preview only. */
export default function ComponentsPage() {
  const [chosen, setChosen] = useState<readonly string[]>([words.chips.design]);
  const [segment, setSegment] = useState<Segment>('open');
  const showToast = useToast();
  const undo = () => {
    showToast({ message: words.toast.undone });
  };

  // The button that is under way stays so for two seconds, as if something were being sent.
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (!sending) return;
    const sent = setTimeout(() => {
      setSending(false);
    }, 2000);
    return () => {
      clearTimeout(sent);
    };
  }, [sending]);

  const [sheet, setSheet] = useState(false);
  const [leaveSheet, setLeaveSheet] = useState(false);
  const [askSheet, setAskSheet] = useState(false);
  const [zone, setZone] = useState<keyof typeof words.inputs.zones>('UTC');
  const [accent, setAccent] = useState<keyof typeof words.inputs.accents>('green');
  const [length, setLength] = useState<keyof typeof words.inputs.lengths>('short');
  return (
    <>
      <main className="mx-auto grid max-w-board gap-48 px-16 pb-96">
        <header className="grid justify-items-center gap-16 pb-16 text-center">
          <Logo />
          <h1 className="text-display sm:text-display-lg">{words.title}</h1>
          <p className="max-w-reading text-ink-soft">
            {words.intro} {words.whereItLives}
          </p>
        </header>

        <div className={columns}>
          <div className={wide}>
            <Block title={words.orb.title}>
              <figure className="grid justify-items-center gap-12 text-center">
                <div className="w-1/2">
                  <Orb variant="focus" />
                </div>
                <figcaption className="text-body-sm text-ink-soft">{words.orb.session}</figcaption>
              </figure>
              <div className="grid grid-cols-3 justify-items-center gap-16">
                {(['focus', 'rank', 'events'] as const).map((variant) => (
                  <figure key={variant} className="grid w-full max-w-96 gap-12 text-center">
                    <Orb variant={variant} />
                    <figcaption className="text-body-sm text-ink-soft">
                      {words.orb[variant]}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Block>

            <Block title={words.buttons.title}>
              <Row label={words.buttons.kinds}>
                <Button>{words.buttons.start}</Button>
                <Button variant="secondary">{words.buttons.giveBack}</Button>
                <Button variant="quiet">{words.buttons.skip}</Button>
              </Row>
              <Row label={words.buttons.dense}>
                <Button dense>{words.buttons.claim}</Button>
                <Button dense variant="secondary">
                  {words.buttons.askForChanges}
                </Button>
              </Row>
              <Row label={words.buttons.off}>
                <Button disabled>{words.buttons.publish}</Button>
                <Button disabled variant="secondary">
                  {words.buttons.approve}
                </Button>
                <Button disabled variant="quiet">
                  {words.buttons.remove}
                </Button>
              </Row>
              <Row label={words.buttons.underWay}>
                <Button
                  loading={sending}
                  onClick={() => {
                    setSending(true);
                  }}
                >
                  {words.buttons.sendForReview}
                </Button>
              </Row>
            </Block>

            <Block title={words.chips.title}>
              <Row>
                {filters.map(({ name, icon }) => (
                  <Chip
                    key={name}
                    icon={icon}
                    selected={chosen.includes(name)}
                    onClick={() => {
                      setChosen(
                        chosen.includes(name)
                          ? chosen.filter((other) => other !== name)
                          : [...chosen, name],
                      );
                    }}
                  >
                    {name}
                  </Chip>
                ))}
              </Row>
              <Row label={words.chips.off}>
                <Chip icon={Archive} disabled>
                  {words.chips.archive}
                </Chip>
                <Chip icon={Pin} selected disabled>
                  {words.chips.pinned}
                </Chip>
              </Row>
            </Block>

            <Block title={words.segmented.title}>
              <Row label={words.segmented.says}>
                <div className="grid gap-16">
                  <Segmented
                    label={words.segmented.label}
                    id="columns"
                    choices={segments}
                    chosen={segment}
                    onChoose={setSegment}
                  />
                  <p
                    role="tabpanel"
                    aria-labelledby={tabId('columns', segment)}
                    className="text-body-sm text-ink-soft"
                  >
                    {words.segmented.shows(words.segmented.choices[segment])}
                  </p>
                </div>
              </Row>
            </Block>

            <Block title={words.tags.title}>
              <Row label={words.tags.labels}>
                <Tag>{words.tags.design}</Tag>
                <Tag>{words.tags.events}</Tag>
                <Tag>{words.tags.partnersAndGrowth}</Tag>
              </Row>
            </Block>

            <Block title={words.avatars.title}>
              <Row label={words.avatars.kinds}>
                <Avatar
                  size="small"
                  name={words.avatars.name}
                  src={undefined}
                  alt={words.avatars.photo}
                />
                <Avatar name={words.avatars.name} src="/icon.svg" alt={words.avatars.photo} />
                <Avatar name={words.avatars.name} src={undefined} alt={words.avatars.photo} />
                <Avatar
                  size="large"
                  name={words.avatars.name}
                  src={undefined}
                  alt={words.avatars.photo}
                />
              </Row>
            </Block>

            <Block title={words.rows.title}>
              <Row label={words.rows.boardCard}>
                <ul className="grid w-full max-w-form grid-cols-1">
                  <li className="grid grid-cols-1 gap-4">
                    <p className="inline-flex min-h-control-dense w-fit items-center py-8 text-title-sm">
                      {words.rows.task}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm text-ink-soft">
                      <Tag>{words.rows.team}</Tag>
                      <span>{words.rows.facts}</span>
                    </div>
                    <HolderLine cut name={words.rows.holder} photo={undefined} />
                  </li>
                  <li className="grid grid-cols-1 gap-4 border-t border-line pt-16">
                    <p className="inline-flex min-h-control-dense w-fit items-center py-8 text-title-sm">
                      {words.rows.task}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm text-ink-soft">
                      <Tag>{words.rows.team}</Tag>
                      <span>{words.rows.facts}</span>
                    </div>
                    <HolderLine cut name={words.rows.holder} photo={undefined} />
                    <HolderLine
                      cut
                      name={words.rows.told.to}
                      photo={undefined}
                      says={words.rows.reviewer}
                    />
                  </li>
                </ul>
              </Row>
              <Row label={words.rows.notification}>
                <ul className="grid w-full max-w-form grid-cols-1">
                  <ToldRow
                    told={{ ...words.rows.told, at: words.rows.at }}
                    zone={words.rows.zone}
                    title={<span className={inSentence}>{words.rows.task}</span>}
                  />
                </ul>
              </Row>
              <Row label={words.rows.comment}>
                <ul className="grid w-full max-w-form grid-cols-1 divide-y divide-line">
                  <ActivityRow
                    entry={{
                      kind: 'sent-back',
                      id: 'event',
                      by: { id: 'greta', name: words.rows.told.by, photo: null },
                      at: words.rows.at,
                      detail: words.rows.sentBackWith,
                    }}
                    photo={undefined}
                    zone={words.rows.zone}
                  />
                  <ActivityRow
                    entry={{
                      kind: 'comment',
                      id: 'comment',
                      by: { id: 'gudrun', name: words.rows.holder, photo: null },
                      at: words.rows.at,
                      body: words.rows.said,
                      mentions: [...words.rows.mentions],
                      editedAt: words.rows.editedAt,
                    }}
                    photo={undefined}
                    zone={words.rows.zone}
                  />
                </ul>
              </Row>
              <Row label={words.rows.rank}>
                <ul className="grid w-full max-w-form grid-cols-1 divide-y divide-line">
                  {words.rows.ranked.map((row) => (
                    <PlaceRow
                      key={row.member.id}
                      row={row}
                      mine={row.member.id === 'nora'}
                      photo={undefined}
                    />
                  ))}
                </ul>
              </Row>
              <Row label={words.rows.season}>
                <div className="w-full max-w-form">
                  <ShownSeason />
                </div>
              </Row>
              <Row label={words.rows.progress}>
                <div className="grid w-full max-w-form grid-cols-1 gap-12">
                  <LevelBar xp={words.rows.levelXp} />
                  <ul className="grid grid-cols-1 gap-12">
                    <MilestoneRow milestone="first-task" earned tasks={4} />
                    <MilestoneRow milestone="ten-tasks" earned={false} tasks={4} />
                  </ul>
                </div>
              </Row>
            </Block>

            <Block title={words.taskControls.title}>
              <Row label={words.taskControls.group}>
                <div className="grid w-full max-w-form grid-cols-1">
                  <ControlGroup title={words.taskControls.groupTitle} level={3}>
                    <div className="grid w-full grid-cols-1">
                      <Field
                        label={words.taskControls.reason}
                        hint={words.taskControls.reasonHint}
                        autoComplete="off"
                      />
                    </div>
                    <Button variant="secondary">{words.taskControls.giveBack}</Button>
                  </ControlGroup>
                </div>
              </Row>
              <Row label={words.taskControls.locked}>
                <div className="grid w-full max-w-form grid-cols-1">
                  <p className="border-t border-line pt-24 text-body-sm leading-reading">
                    {words.taskControls.lockedSays}
                  </p>
                </div>
              </Row>
              <Row label={words.taskControls.nudge}>
                <div className="grid w-full max-w-form grid-cols-1 gap-16">
                  <NudgeQuestion says={words.taskControls.nudgeSays} level={3}>
                    <Button variant="secondary">{words.taskControls.yes}</Button>
                    <Button variant="quiet">{words.taskControls.snooze}</Button>
                  </NudgeQuestion>
                  <Refused said={words.taskControls.nudgeRefused} />
                </div>
              </Row>
              <Row label={words.taskControls.chooser}>
                <div className="grid w-full max-w-form grid-cols-1 gap-16">
                  <MentionChoices
                    found={[...words.taskControls.people]}
                    onChoose={() => undefined}
                  />
                  <MentionChoices found={[]} onChoose={() => undefined} />
                </div>
              </Row>
              <Row label={words.taskControls.proof}>
                <div className="grid w-full max-w-form grid-cols-1 gap-8">
                  <p className="text-body-sm text-ink-soft">{words.taskControls.proofTitle}</p>
                  <ul className="grid grid-cols-1 gap-8 text-body leading-reading">
                    {words.taskControls.links.map((link) => (
                      <li key={link} className="wrap-anywhere">
                        <span className={inSentence}>{breakable(link)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Row>
              <Row label={words.taskControls.review}>
                <div className="grid w-full max-w-form grid-cols-1 gap-24">
                  <ControlGroup title={words.taskControls.reviewTitle} level={3}>
                    <p className="text-body-sm leading-reading text-ink-soft">
                      {words.taskControls.approveMeans}
                    </p>
                    <Button>{words.taskControls.approve}</Button>
                  </ControlGroup>
                  <ControlGroup title={words.taskControls.askForChanges} level={3}>
                    <div className="grid w-full grid-cols-1">
                      <TextArea
                        label={words.taskControls.changes}
                        hint={words.taskControls.changesHint}
                      />
                    </div>
                    <Button variant="secondary">{words.taskControls.askForChanges}</Button>
                  </ControlGroup>
                </div>
              </Row>
            </Block>

            <Block title={words.sheet.title}>
              <Row label={words.sheet.symbol}>
                <Symbol />
              </Row>
              <Row label={words.sheet.what}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSheet(true);
                  }}
                >
                  {words.sheet.open}
                </Button>
              </Row>
              <Row label={words.sheet.leave}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setLeaveSheet(true);
                  }}
                >
                  {words.sheet.openLeave}
                </Button>
              </Row>
              <Row label={words.sheet.ask}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setAskSheet(true);
                  }}
                >
                  {words.sheet.openAsk}
                </Button>
              </Row>
            </Block>
          </div>

          <div className={narrow}>
            <Block title={words.inputs.title}>
              <div className="grid max-w-form gap-24">
                <Field label={words.inputs.taskTitle} hint={words.inputs.taskTitleHint} />
                <Field
                  label={words.inputs.email}
                  type="email"
                  defaultValue={words.inputs.emailTyped}
                  error={words.inputs.emailError}
                  // Keeps two lines under the input on a phone, whichever sentence stands there.
                  steady
                />
                <Field
                  label={words.inputs.chapter}
                  defaultValue={words.inputs.chapterName}
                  disabled
                />
                <TextArea label={words.inputs.done} hint={words.inputs.doneHint} />
                <TextArea label={words.inputs.why} error={words.inputs.whyError} steady />
                <TextArea
                  lines={1}
                  label={words.inputs.longTitle}
                  defaultValue={words.inputs.longTitleTyped}
                  hint={words.inputs.longTitleHint}
                />
                <Row label={words.inputs.oneOfAFew}>
                  <Select label={words.inputs.role} options={words.inputs.roles} />
                  <Select label={words.inputs.role} options={words.inputs.roles} disabled />
                </Row>
                <Choice
                  name="zone"
                  label={words.inputs.zone}
                  hint={words.inputs.zoneHint}
                  options={words.inputs.zones}
                  value={zone}
                  onChange={setZone}
                />
                <PillChoice
                  name="length"
                  label={words.inputs.length}
                  options={words.inputs.lengths}
                  even
                  value={length}
                  onChange={(chosen) => {
                    setLength(chosen);
                  }}
                />
                <ColourChoice
                  name="accent"
                  label={words.inputs.accent}
                  hint={words.inputs.accentHint}
                  options={words.inputs.accents}
                  value={accent}
                  onChange={(colour) => {
                    setAccent(colour);
                  }}
                />
                <EmptyState>{words.inputs.nothingYet}</EmptyState>
                <EmptyState action={<Button variant="secondary">{words.inputs.firstStep}</Button>}>
                  {words.inputs.nothingYet}
                </EmptyState>
              </div>
            </Block>

            <Block title={words.numbers.title}>
              <div className="flex flex-wrap gap-x-48 gap-y-24">
                <Stat figure={words.numbers.days} label={words.numbers.streak} />
                <Stat figure={words.numbers.points} label={words.numbers.xp} tone="accent" />
                <Stat figure={words.numbers.third} label={words.numbers.place} />
              </div>
            </Block>

            <Block title={words.cards.title}>
              <div className="grid gap-8">
                <h3 className="text-title">{words.cards.task}</h3>
                <p className="text-ink-soft">{words.cards.why}</p>
              </div>
              <div className="flex gap-48">
                <Stat figure={words.cards.days} label={words.cards.daysLeft} />
                <Stat figure={words.cards.points} label={words.cards.xp} tone="purple" />
              </div>
            </Block>

            <Block title={words.toast.title}>
              <div className="flex">
                <Toast message={words.toast.givenBack} onUndo={undo} />
              </div>
              <Row label={words.toast.keys}>
                <Button
                  dense
                  variant="secondary"
                  onClick={() => {
                    showToast({ message: words.toast.saved });
                  }}
                >
                  {words.toast.show}
                </Button>
                <Button
                  dense
                  variant="secondary"
                  onClick={() => {
                    showToast({ message: words.toast.givenBack, onUndo: undo });
                  }}
                >
                  {words.toast.showWithUndo}
                </Button>
              </Row>
            </Block>
          </div>
        </div>

        <div className={columns}>
          <div className={wide}>
            <Block title={words.colour.title}>
              <div className="grid gap-12">
                <p className="text-caption text-ink-soft">{words.colour.carries}</p>
                <div className="grid grid-cols-2 gap-16 sm:grid-cols-4">
                  {colours.carries.map((token) => (
                    <Swatch key={token} token={token} />
                  ))}
                </div>
              </div>
              <div className="grid gap-12">
                <p className="text-caption text-ink-soft">{words.colour.partners}</p>
                <div className="grid grid-cols-3 gap-16">
                  {colours.partners.map((token) => (
                    <Swatch key={token} token={token} />
                  ))}
                </div>
              </div>
            </Block>
          </div>

          <div className={narrow}>
            <Block title={words.type.title}>
              <div className="grid gap-4">
                <p className="text-caption text-ink-soft">{words.type.typeface}</p>
                <p>{hasRoobert ? words.type.roobert : words.type.fallback}</p>
              </div>
              {typeScale.map(({ name, size }) => (
                <div key={name} className="grid gap-4">
                  <p className={size}>{words.type.sample}</p>
                  <p className="text-caption text-ink-soft">{name}</p>
                </div>
              ))}
              <div className="grid gap-4">
                <p className="max-w-form leading-reading">{words.type.readingSample}</p>
                <p className="text-caption text-ink-soft">{words.type.reading}</p>
              </div>
            </Block>
          </div>
        </div>
      </main>
      {/* Outside the page's main content: the browser's top layer is where it is drawn. */}
      <Sheet
        label={words.sheet.title}
        open={sheet}
        onClose={() => {
          setSheet(false);
        }}
      >
        <div className="grid gap-16">
          <p className="text-body">{words.sheet.inside}</p>
          <a href="#top" className="underline">
            {words.sheet.link}
          </a>
        </div>
      </Sheet>
      <LeaveSheet
        open={leaveSheet}
        onStay={() => {
          setLeaveSheet(false);
        }}
        onLeave={() => {
          setLeaveSheet(false);
        }}
      />
      <AskSheet
        open={askSheet}
        asked={words.sheet.asked}
        onCancel={() => {
          setAskSheet(false);
        }}
        onConfirm={() => {
          setAskSheet(false);
        }}
      />
    </>
  );
}

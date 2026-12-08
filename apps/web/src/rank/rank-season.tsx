import { can, dayOfDate } from '@nucleate/shared';
import type { Rank, Season } from '@nucleate/shared/rank';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe } from '../shell/chapter';
import { rankWords as words } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Select } from '../ui/select';
import { useStaysInWindow } from '../ui/stays-in-window';
import { useToast } from '../ui/toast';
import type { useMemberRows } from '../use-member-rows';
import { rankApi } from './rank-api';
import { Rows, Yours } from './rank-weeks';

type Loaded = ReturnType<typeof useMemberRows<Rank>>;

/** A lead's way to a season's page, which starts one: its title takes the keyboard. */
function StartSeason() {
  const { chapter } = useMe();
  const navigate = useNavigate();
  return (
    <Button
      variant="secondary"
      onClick={() =>
        void navigate({
          to: '/$chapter/seasons/new',
          params: { chapter: chapter.slug },
          state: { pressed: true },
        })
      }
    >
      {words.startSeason}
    </Button>
  );
}

/**
 * A lead's end of the season that runs, asked first, since it cannot be undone. The answer is
 * Rank after it, drawn with the button where it stood in the window (`steady`); Start a season
 * takes its place and the keyboard. Refused, it stays; with no answer, Rank is read again, since
 * the server may have ended it. Open as Rank is covered, the sheet is open again when it is back,
 * on Cancel (`VerifiedPanel`); whichever way it closes then, the keyboard comes back to End
 * season. Where the keyboard was put elsewhere meanwhile, the sheet is closed and it stays there.
 */
function EndSeason({
  season,
  loaded,
  steady,
}: {
  season: Season;
  loaded: Loaded;
  steady: (change: () => boolean) => void;
}) {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const [asking, setAsking] = useState(false);
  const [ending, setEnding] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const asked = useRef(asking);
  useEffect(() => {
    // A sheet opened again after a cover gives the keyboard back to nothing when it closes: it
    // is left in the closed sheet, or on the page.
    const closed = asked.current && !asking;
    asked.current = asking;
    const at = document.activeElement;
    if (closed && (at === document.body || at?.closest('dialog:not([open])')))
      button.current?.focus();
  }, [asking]);
  async function end() {
    setAsking(false);
    setEnding(true);
    // Sent only for the member Rank was verified for, and shown only while that still holds.
    const ticket = loaded.guard.ticket();
    try {
      if (!ticket) return;
      const data = await rankApi.end(chapter.slug, member.id, season.id);
      steady(() => {
        const shown = ticket.update({ memberId: data.memberId, data });
        if (shown) showToast({ message: words.ended });
        return shown;
      });
    } catch (error) {
      if (!ticket?.current()) return;
      if (requiresAccessCheck(error)) loaded.guard.deny(error);
      else if (wasAnswered(error)) showToast({ message: words.notSaved });
      else {
        showToast({ message: words.endNoAnswer });
        loaded.refreshThrough(steady);
      }
    } finally {
      setEnding(false);
    }
  }
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        loading={ending}
        onClick={() => {
          setAsking(true);
        }}
      >
        {words.endSeason}
      </Button>
      <AskSheet
        open={asking}
        asked={words.endAsk(season.name)}
        onCancel={() => {
          setAsking(false);
        }}
        onConfirm={() => void end()}
      />
    </>
  );
}

type Named = Pick<Season, 'id' | 'name' | 'first' | 'last' | 'state'>;

/**
 * The head of a season's board: the menu of the chapter's seasons, newest first, which shows the
 * season's name, cut on its line where it is longer than the menu, and under it its days, in the
 * chapter's calendar, and where it stands.
 */
export function SeasonHead({
  seasons,
  shown,
  timeZone,
  onChoose,
}: {
  seasons: readonly Named[];
  shown: Named;
  timeZone: string;
  onChoose: (id: string) => void;
}) {
  const day = (date: string) => dayOfDate(date, timeZone);
  return (
    <div className="grid grid-cols-1 gap-12">
      <Select
        label={words.season}
        name="season"
        value={shown.id}
        options={Object.fromEntries(seasons.map(({ id, name }) => [id, name]))}
        onChange={(event) => {
          onChoose(event.target.value);
        }}
      />
      <p className="text-body-sm text-ink-soft">
        {words.seasonDays(day(shown.first), day(shown.last), shown.state)}
      </p>
    </div>
  );
}

/**
 * Rank's Season tab (story 8.4): a menu of the chapter's seasons, newest first, which shows the
 * newest until another is chosen; the chosen one's days and where it stands, the member's own
 * figures and its board, as a week's are. An ended season's board is its final one. Under it, for
 * a lead, the season's one move: End season while the newest runs and is shown, Start a season
 * where none runs. No season yet is the empty state, with Start a season for a lead.
 */
export function SeasonPanel({ rank, loaded }: { rank: Rank; loaded: Loaded }) {
  const { chapter, member } = useMe();
  const [chosen, setChosen] = useState<string>();
  const { ref: place, steady } = useStaysInWindow<HTMLDivElement>();
  const [newest] = rank.seasons;
  const season = rank.seasons.find(({ id }) => id === chosen) ?? newest;
  const runs = newest?.state === 'ended' ? undefined : newest;
  const move = !can(member, 'run-seasons') ? undefined : !runs ? (
    <StartSeason />
  ) : (
    season === runs && <EndSeason season={runs} loaded={loaded} steady={steady} />
  );
  if (!season) return <EmptyState action={move}>{words.noSeason}</EmptyState>;
  const period = season.state === 'ended' ? 'ended' : 'season';
  return (
    <>
      <div className="grid grid-cols-1 gap-16">
        <SeasonHead
          seasons={rank.seasons}
          shown={season}
          timeZone={rank.timeZone}
          onChoose={setChosen}
        />
        <Yours board={season} period={period} rank={rank} chapterName={chapter.name} />
      </div>
      {rank.listed && (
        <Rows
          board={season}
          period={period}
          me={rank.memberId}
          chapter={chapter.slug}
          from={season.state === 'coming' ? dayOfDate(season.first, rank.timeZone) : undefined}
          offersTask={!move}
        />
      )}
      {move && (
        <div ref={place} className="grid grid-cols-1 justify-items-start">
          <KeyboardPlace>{move}</KeyboardPlace>
        </div>
      )}
    </>
  );
}

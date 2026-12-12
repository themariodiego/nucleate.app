import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import type { SlackPost } from '@nucleate/shared/slack';
import { useMe } from '../shell/chapter';
import { slackWords as words, text } from '../text';

/** Recent chapter Slack posts (newest first), formatted in the signed-in reader's time zone. */
export function SlackPostsList({ posts }: { posts: SlackPost[] }) {
  const zone = timeZoneOrDevice(useMe().member.timeZone);
  return (
    <div className="grid grid-cols-1 gap-12 border-t border-line pt-16">
      <h3 className="text-body">{words.recentPosts}</h3>
      {posts.length === 0 ? (
        <p className="w-fit max-w-form text-body-sm text-ink-soft">{words.noPosts}</p>
      ) : (
        <ul aria-label={words.recentPosts} className="grid grid-cols-1 divide-y divide-line">
          {posts.map((post) => {
            const at = new Date(post.deliveredAt ?? post.createdAt);
            return (
              <li key={post.id} className="grid grid-cols-1 gap-4 py-12 first:pt-0 last:pb-0">
                <p className="w-fit max-w-form text-body-sm wrap-anywhere">{post.text}</p>
                <p className="text-caption text-ink-soft">
                  {words.statuses[post.status]} ·{' '}
                  <time dateTime={at.toISOString()}>
                    {text.when(dayOf(at, zone), timeOfDay(at, zone))}
                  </time>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

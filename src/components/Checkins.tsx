import { useCallback, useEffect, useState } from 'react';
import { bg } from '../i18n/bg';
import { listCheckins, loadPhoto, photoVisible } from '../lib/checkin';
import { formatPlanTime } from '../lib/sofia-time';
import { getClient } from '../lib/supabase';
import { useLoad } from '../lib/use-load';

const PAGE = 10;
const load = (path: string) => loadPhoto(getClient(), path);

function Photo({ path, alt }: { path: string; alt: string }) {
  const { failed, value: blob } = useLoad(path, load);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    const timer = setTimeout(() => setUrl(next), 0);
    return () => {
      clearTimeout(timer);
      URL.revokeObjectURL(next);
    };
  }, [blob]);

  if (failed) return <p className="panel-note">{bg.checkin.photoFailed}</p>;
  return url ? (
    <img className="checkin-photo" src={url} alt={alt} />
  ) : (
    <div className="checkin-photo" aria-busy="true" />
  );
}

/** A user's check-ins on their profile, newest first. */
export function Checkins({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const [limit, setLimit] = useState(PAGE);
  const loadList = useCallback((key: string) => listCheckins(getClient(), key, limit), [limit]);
  const { failed, value: checkins } = useLoad(userId, loadList);

  return (
    <section className="people" aria-labelledby="checkins-title">
      <h2 id="checkins-title" className="people-title">
        {bg.checkin.list}
      </h2>
      {failed && <p className="field-error">{bg.checkin.loadFailed}</p>}
      {checkins?.length === 0 && <p className="panel-note">{bg.checkin.none}</p>}
      {checkins && checkins.length > 0 && (
        <ul className="people-list">
          {checkins.map((c) => (
            <li key={c.id} className="event">
              <time className="event-time" dateTime={c.created_at}>
                {formatPlanTime(c.created_at)}
              </time>
              <span className="person-name">{c.venue?.name}</span>
              {photoVisible(c.created_at, isOwner) && (
                <Photo path={c.photo_path} alt={bg.checkin.photoAlt(c.venue?.name ?? '')} />
              )}
            </li>
          ))}
        </ul>
      )}
      {checkins?.length === limit && (
        <button type="button" className="button button-ghost" onClick={() => setLimit(limit + PAGE)}>
          {bg.checkin.more}
        </button>
      )}
    </section>
  );
}

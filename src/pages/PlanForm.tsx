import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Screen } from '../components/Screen';
import { bg } from '../i18n/bg';
import { useAuth } from '../lib/auth-context';
import { groupFriendships, type Person } from '../lib/friends';
import { defaultStartsAt, getPlan, planStartsAt, savePlan, type PlanDetail } from '../lib/plans';
import { toSofiaInput } from '../lib/sofia-time';
import { getClient } from '../lib/supabase';
import { useFriendships } from '../lib/use-friendships';
import { useLoad } from '../lib/use-load';
import { getVenue, listVenues } from '../lib/venues';

const loadPlan = (id: string) => (id ? getPlan(getClient(), id) : Promise.resolve(null));
const loadVenues = () => listVenues(getClient());
const loadEvents = (venueId: string) =>
  venueId ? getVenue(getClient(), venueId).then((v) => v?.events ?? []) : Promise.resolve([]);

/** New: /plans/new. Edit (creator only, RLS decides): /plans/:id/edit. */
export function PlanForm() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const plan = useLoad(id, loadPlan);
  const venues = useLoad('venues', loadVenues);
  const { rows, failed: friendsFailed } = useFriendships();
  const mine = !id || plan.value?.creator_id === session?.user.id;
  const loading = plan.loading || venues.loading || (!rows && !friendsFailed);
  const failed = plan.failed || venues.failed || friendsFailed;

  return (
    <Screen title={id ? bg.plans.editTitle : bg.plans.newTitle} back={id ? `/plans/${id}` : '/plans'}>
      {loading && <div className="panel" aria-busy="true" />}
      {failed && <p className="field-error">{bg.plans.loadFailed}</p>}
      {!loading && !failed && id && (!plan.value || !mine) && (
        <p className="panel-note">{bg.plans.notFound}</p>
      )}
      {!loading && !failed && mine && (!id || plan.value) && rows && venues.value && (
        <Fields
          plan={plan.value ?? null}
          venues={venues.value}
          friends={groupFriendships(rows, session?.user.id ?? '').friends}
        />
      )}
    </Screen>
  );
}

function Fields({
  plan,
  venues,
  friends,
}: {
  plan: PlanDetail | null;
  venues: { id: string; name: string }[];
  friends: Person[];
}) {
  const navigate = useNavigate();
  const [venueId, setVenueId] = useState(plan?.venue_id ?? '');
  const [eventId, setEventId] = useState(plan?.event_id ?? '');
  const [tagged, setTagged] = useState(() => new Set(plan?.tags.map((t) => t.tagged_user_id)));
  const [hidden, setHidden] = useState(() => new Set(plan?.hidden.map((h) => h.user_id)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const events = useLoad(venueId, loadEvents);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const startsAt = planStartsAt(String(new FormData(e.currentTarget).get('when') ?? ''));
    if (!startsAt) return setError(bg.plans.pastTime);

    setError(null);
    setBusy(true);
    try {
      const id = await savePlan(getClient(), plan?.id ?? null, {
        venueId,
        eventId: eventId || null,
        startsAt,
        hidden: [...hidden],
        tagged: [...tagged],
      });
      navigate(`/plans/${id}`, { replace: true });
    } catch {
      setError(bg.plans.saveFailed);
      setBusy(false);
    }
  }

  return (
    <form className="door-form form" onSubmit={submit}>
      <div className="field">
        <label className="field-label" htmlFor="venue">
          {bg.plans.venue}
        </label>
        <select
          id="venue"
          className="input"
          required
          value={venueId}
          onChange={(e) => {
            setVenueId(e.target.value);
            // An event at the old venue would be rejected by the database.
            setEventId('');
          }}
        >
          <option value="">{bg.plans.pickVenue}</option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="when">
          {bg.plans.when}
        </label>
        <input
          id="when"
          name="when"
          className="input"
          type="datetime-local"
          required
          defaultValue={plan ? toSofiaInput(plan.starts_at) : defaultStartsAt()}
        />
        <p className="field-hint">{bg.plans.whenHint}</p>
      </div>

      {events.value && events.value.length > 0 && (
        <div className="field">
          <label className="field-label" htmlFor="event">
            {bg.plans.event}
          </label>
          <select id="event" className="input" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">{bg.plans.noEvent}</option>
            {events.value.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.performer} ·{' '}
                {new Date(ev.starts_at).toLocaleDateString('bg-BG', { timeZone: 'Europe/Sofia' })}
              </option>
            ))}
          </select>
        </div>
      )}

      {friends.length === 0 && <p className="panel-note">{bg.plans.noFriends}</p>}
      {friends.length > 0 && (
        <>
          <FriendPicker
            legend={bg.plans.invite}
            hint={bg.plans.inviteHint}
            friends={friends}
            picked={tagged}
            blocked={hidden}
            blockedNote={bg.plans.hiddenNotInvited}
            onChange={setTagged}
          />
          <details className="field" open={hidden.size > 0}>
            <summary className="field-label">{bg.plans.hide}</summary>
            <FriendPicker
              hint={bg.plans.hideHint}
              friends={friends}
              picked={hidden}
              blocked={tagged}
              blockedNote={bg.plans.invitedNotHidden}
              onChange={setHidden}
            />
          </details>
        </>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button button-wide" disabled={busy}>
        {busy ? bg.plans.saving : bg.plans.save}
      </button>
    </form>
  );
}

/** Checkbox list of friends. A friend picked in the other list is disabled here, with the reason. */
function FriendPicker({
  legend,
  hint,
  friends,
  picked,
  blocked,
  blockedNote,
  onChange,
}: {
  legend?: string;
  hint: string;
  friends: Person[];
  picked: Set<string>;
  blocked: Set<string>;
  blockedNote: string;
  onChange: (next: Set<string>) => void;
}) {
  return (
    <fieldset className="field picker">
      {legend && <legend className="field-label">{legend}</legend>}
      <p className="field-hint">{hint}</p>
      {friends.map((f) => (
        <label key={f.id} className="picker-row">
          <input
            type="checkbox"
            checked={picked.has(f.id)}
            disabled={blocked.has(f.id)}
            onChange={(e) => {
              const next = new Set(picked);
              if (e.target.checked) next.add(f.id);
              else next.delete(f.id);
              onChange(next);
            }}
          />
          <span className="person-name">@{f.username}</span>
          {blocked.has(f.id) && <span className="venue-address">{blockedNote}</span>}
        </label>
      ))}
    </fieldset>
  );
}

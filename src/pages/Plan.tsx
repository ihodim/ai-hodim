import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ConfirmAction, Screen } from '../components/Screen';
import { bg } from '../i18n/bg';
import { useAuth } from '../lib/auth-context';
import {
  answerTag,
  deletePlan,
  getPlan,
  RSVP_STATUSES,
  setRsvp,
  subscribePlan,
  whoIsComing,
  type PlanDetail,
  type RsvpStatus,
} from '../lib/plans';
import { formatPlanTime } from '../lib/sofia-time';
import { getClient } from '../lib/supabase';

const CHECKIN_LINK_MS = 8 * 3600_000;

/** The plan, kept live: any RSVP or tag change on it reloads it (Realtime, no refresh). undefined while loading. */
function useLivePlan(id: string) {
  const [state, setState] = useState<{ id: string; plan: PlanDetail | null; failed: boolean } | null>(null);

  const reload = useCallback(async () => {
    try {
      const plan = await getPlan(getClient(), id);
      setState({ id, plan, failed: false });
    } catch {
      setState((s) => ({ id, plan: s?.id === id ? s.plan : null, failed: true }));
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => void reload(), 0);
    const unsubscribe = subscribePlan(getClient(), id, () => void reload());
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [id, reload]);

  const current = state?.id === id ? state : null;
  return { plan: current?.plan, failed: !!current?.failed && !current.plan, reload };
}

export function Plan() {
  const { id = '' } = useParams();
  const { plan, failed, reload } = useLivePlan(id);

  return (
    <Screen title={plan?.venue?.name ?? bg.plans.title} back="/plans">
      {plan === undefined && !failed && <div className="panel" aria-busy="true" />}
      {failed && <p className="field-error">{bg.plans.loadFailed}</p>}
      {plan === null && <p className="panel-note">{bg.plans.notFound}</p>}
      {plan && <PlanBody plan={plan} reload={reload} />}
    </Screen>
  );
}

function PlanBody({ plan, reload }: { plan: PlanDetail; reload: () => Promise<void> }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const myId = session?.user.id ?? '';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // On the night, the plan is where people look first, so it leads straight to the check-in.
  const [tonight] = useState(() => Math.abs(Date.now() - Date.parse(plan.starts_at)) < CHECKIN_LINK_MS);
  const isCreator = plan.creator_id === myId;
  const myRsvp = plan.rsvps.find((r) => r.user_id === myId)?.status;
  const myTag = plan.tags.find((t) => t.tagged_user_id === myId);
  const who = whoIsComing(
    plan.rsvps.map((r) => ({ status: r.status, username: r.profile?.username ?? '' })),
    plan.counts,
  );

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try {
      await action();
      await reload();
    } catch {
      setError(true);
    }
    setBusy(false);
  }

  return (
    <>
      <section className="panel">
        <time className="event-time" dateTime={plan.starts_at}>
          {formatPlanTime(plan.starts_at)}
        </time>
        {plan.event && <p className="person-name">{plan.event.performer}</p>}
        <p className="venue-address">
          {plan.venue?.address} ·{' '}
          <Link to={`/venues/${plan.venue_id}`} className="link-button">
            {bg.plans.toVenue}
          </Link>
        </p>
        <p className="venue-address">
          {isCreator ? bg.plans.yours : `${bg.plans.by} @${plan.creator?.username}`}
        </p>
        {tonight && (
          <Link className="button" to={`/venues/${plan.venue_id}/checkin`}>
            {bg.checkin.action}
          </Link>
        )}
      </section>

      {myTag?.status === 'pending' && (
        <section className="confirm" aria-live="polite">
          <p className="confirm-question">{bg.plans.inviteBanner(plan.creator?.username ?? '')}</p>
          <div className="row">
            <button
              type="button"
              className="button button-small"
              disabled={busy}
              onClick={() => void run(() => answerTag(getClient(), plan.id, myId, true))}
            >
              {bg.plans.accept}
            </button>
            <button
              type="button"
              className="button button-small button-ghost"
              disabled={busy}
              onClick={() => void run(() => answerTag(getClient(), plan.id, myId, false))}
            >
              {bg.plans.decline}
            </button>
          </div>
        </section>
      )}

      <div className="row rsvp" role="group" aria-label={bg.plans.myStatus}>
        {RSVP_STATUSES.map((s: RsvpStatus) => (
          <button
            key={s}
            type="button"
            className={`button button-small${myRsvp === s ? '' : ' button-ghost'}`}
            aria-pressed={myRsvp === s}
            disabled={busy}
            onClick={() => void run(() => setRsvp(getClient(), plan.id, myId, s))}
          >
            {bg.plans.rsvp[s]}
          </button>
        ))}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {bg.plans.actionFailed}
        </p>
      )}

      {RSVP_STATUSES.map((s) => (
        <section key={s} className="people" aria-live="polite">
          <h2 className="people-title">
            {bg.plans.who[s]} <span className="count">{who[s].names.length + who[s].others}</span>
          </h2>
          {who[s].names.length > 0 && (
            <ul className="people-list">
              {who[s].names.map((name) => (
                <li key={name} className="person">
                  <span className="person-name">@{name}</span>
                </li>
              ))}
            </ul>
          )}
          {who[s].others > 0 && <p className="venue-address">{bg.plans.others(who[s].others)}</p>}
          {who[s].names.length + who[s].others === 0 && <p className="panel-note">{bg.plans.nobody}</p>}
        </section>
      ))}

      {plan.tags.length > 0 && (
        <section className="people">
          <h2 className="people-title">{bg.plans.tagged}</h2>
          <ul className="people-list">
            {plan.tags.map((t) => (
              <li key={t.tagged_user_id} className="person">
                <span className="person-name">@{t.profile?.username}</span>
                {t.status === 'pending' && <span className="venue-address">{bg.plans.pending}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isCreator && (
        <div className="row">
          <Link className="button button-ghost" to={`/plans/${plan.id}/edit`}>
            {bg.plans.edit}
          </Link>
          <ConfirmAction
            label={bg.plans.delete}
            question={bg.plans.deleteQuestion}
            disabled={busy}
            onConfirm={() =>
              void run(async () => {
                await deletePlan(getClient(), plan.id);
                navigate('/plans', { replace: true });
              })
            }
          />
        </div>
      )}
    </>
  );
}

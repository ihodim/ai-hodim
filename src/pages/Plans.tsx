import { Link } from 'react-router';
import { Screen } from '../components/Screen';
import { bg } from '../i18n/bg';
import { useAuth } from '../lib/auth-context';
import { listPlans, type FeedPlan } from '../lib/plans';
import { formatPlanTime } from '../lib/sofia-time';
import { getClient } from '../lib/supabase';
import { useLoad } from '../lib/use-load';

const load = (myId: string) => listPlans(getClient(), myId);

/** Upcoming plans I can see. Pending invites go on top: with no notifications in v1 (Q7), this is where they show. */
export function Plans() {
  const { session } = useAuth();
  const { loading, failed, value: plans } = useLoad(session?.user.id ?? '', load);
  const invites = plans?.filter((p) => p.invited) ?? [];
  const rest = plans?.filter((p) => !p.invited) ?? [];

  return (
    <Screen title={bg.plans.title}>
      <Link className="button button-wide" to="/plans/new">
        + {bg.plans.add}
      </Link>
      {loading && <div className="panel" aria-busy="true" />}
      {failed && <p className="field-error">{bg.plans.loadFailed}</p>}
      {plans?.length === 0 && <p className="panel-note">{bg.plans.none}</p>}
      {invites.length > 0 && <PlanList title={bg.plans.invites} plans={invites} />}
      {rest.length > 0 && <PlanList title={bg.plans.upcoming} plans={rest} />}
    </Screen>
  );
}

function PlanList({ title, plans }: { title: string; plans: FeedPlan[] }) {
  const { profile } = useAuth();
  return (
    <section className="people">
      <h2 className="people-title">{title}</h2>
      <ul className="people-list">
        {plans.map((p) => (
          <li key={p.id}>
            <Link className="venue-row" to={`/plans/${p.id}`}>
              <time className="event-time" dateTime={p.starts_at}>
                {formatPlanTime(p.starts_at)}
              </time>
              <span className="person-name">
                {p.venue?.name}
                {p.event && ` · ${p.event.performer}`}
              </span>
              <span className="venue-address">
                {p.creator?.username === profile?.username
                  ? bg.plans.yours
                  : `${bg.plans.by} @${p.creator?.username}`}
                {p.myRsvp && ` · ${bg.plans.myStatus} ${bg.plans.rsvp[p.myRsvp]}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

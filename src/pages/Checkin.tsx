import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  evaluateLocation,
  haversineMeters,
  type Fix,
} from '../../supabase/functions/_shared/checkin-rules.ts';
import { Screen } from '../components/Screen';
import { bg } from '../i18n/bg';
import { useAuth } from '../lib/auth-context';
import { collectFix, photoSize, sendCheckin } from '../lib/checkin';
import { getClient } from '../lib/supabase';
import { useLoad } from '../lib/use-load';
import { getVenue, type Venue } from '../lib/venues';

const load = (id: string) => getVenue(getClient(), id);
const JPEG_QUALITY = 0.8;
/** A fix older than this is read again before sending: the user may have walked away. */
const FIX_FRESH_MS = 60_000;

type CameraError = keyof typeof bg.checkin.camera;

function cameraError(err: unknown): CameraError {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotReadableError') return 'busy';
  return 'failed';
}

/** Verified check-in: a live photo and a GPS fix, sent to verify-checkin. There is deliberately no way to pick an
 *  existing photo (CLAUDE.md: in-app camera only). */
export function Checkin() {
  const { id = '' } = useParams();
  const { loading, failed, value: venue } = useLoad(id, load);

  return (
    <Screen title={venue ? bg.checkin.at(venue.name) : bg.checkin.action} back={`/venues/${id}`}>
      {loading && <div className="panel" aria-busy="true" />}
      {failed && <p className="field-error">{bg.venues.loadFailed}</p>}
      {venue === null && <p className="panel-note">{bg.venues.notFound}</p>}
      {venue && <CheckinBody venue={venue} />}
    </Screen>
  );
}

function CheckinBody({ venue }: { venue: Venue }) {
  const { profile } = useAuth();
  const { gps, locate } = useGps(venue);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // An earlier attempt whose answer never arrived may have gone through.
  const maybeSent = useRef(false);

  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot]);

  async function send() {
    if (!shot) return;
    setSending(true);
    setError(null);
    const fix = await locate(FIX_FRESH_MS);
    if (fix) {
      const code = await sendCheckin(getClient(), venue.id, fix, shot.blob);
      if (code === null || (code === 'already_checked_in' && maybeSent.current)) setDone(true);
      else {
        if (code === 'network') maybeSent.current = true;
        setError(code);
      }
    }
    setSending(false);
  }

  if (done) {
    return (
      <section className="panel" role="status">
        <p className="checkin-done">{bg.checkin.done}</p>
        <p className="panel-note">{bg.checkin.visible}</p>
        <Link className="button" to={`/u/${profile?.username}`}>
          {bg.checkin.toProfile}
        </Link>
      </section>
    );
  }

  return (
    <>
      <section className="panel" aria-live="polite">
        <p className={gps.state === 'ok' ? 'checkin-ready' : 'panel-note'}>{bg.checkin.gps[gps.state]}</p>
        {gps.state !== 'ok' && gps.state !== 'busy' && (
          <button
            type="button"
            className="button button-small button-ghost"
            disabled={sending}
            onClick={() => void locate()}
          >
            {bg.checkin.gpsRetry}
          </button>
        )}
      </section>

      {shot ? (
        <>
          <img className="checkin-photo" src={shot.url} alt={bg.checkin.preview} />
          <p className="panel-note">{bg.checkin.visible}</p>
          <div className="row">
            <button type="button" className="button" disabled={sending} onClick={() => void send()}>
              {sending ? bg.checkin.sending : bg.checkin.send}
            </button>
            <button
              type="button"
              className="button button-ghost"
              disabled={sending}
              onClick={() => {
                setError(null);
                setShot(null);
              }}
            >
              {bg.checkin.retake}
            </button>
          </div>
        </>
      ) : (
        <Camera onShot={(blob) => setShot({ blob, url: URL.createObjectURL(blob) })} />
      )}

      {error && (
        <p className="field-error" role="alert">
          {bg.errors[error] ?? bg.errors.generic}
        </p>
      )}
    </>
  );
}

type GpsState = keyof typeof bg.checkin.gps;

/** Reads the position when the screen opens, so a bad fix or a missing permission shows before the photo. */
function useGps(venue: Venue) {
  const [gps, setGps] = useState<{ state: GpsState }>({ state: 'busy' });
  const last = useRef<{ fix: Fix; at: number } | null>(null);

  /** A usable fix at most maxAgeMs old, reading a new one if needed. null if there is none at the venue. */
  const locate = useCallback(
    async (maxAgeMs = 0): Promise<Fix | null> => {
      if (last.current && Date.now() - last.current.at < maxAgeMs) return last.current.fix;
      setGps({ state: 'busy' });
      const fix = await collectFix();
      if (typeof fix === 'string') {
        setGps({ state: fix });
        return null;
      }
      const state = evaluateLocation({
        distanceM: haversineMeters(venue, fix),
        accuracyM: fix.accuracyM,
        radiusM: venue.checkin_radius_m,
      });
      setGps({ state });
      // Only a hint: the server measures again and has the final word.
      last.current = state === 'ok' ? { fix, at: Date.now() } : null;
      return last.current && fix;
    },
    [venue],
  );

  useEffect(() => {
    const timer = setTimeout(() => void locate(), 0);
    return () => clearTimeout(timer);
  }, [locate]);

  return { gps, locate };
}

/** Live rear camera with a shutter. The camera is on only while this is on screen. */
function Camera({ onShot }: { onShot: (photo: Blob) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<CameraError | null>(null);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    async function start() {
      try {
        // Missing in some in-app browsers (Instagram, Messenger) and on plain HTTP.
        if (!navigator.mediaDevices?.getUserMedia) return setError('unsupported');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        // Left while the permission prompt was open.
        if (!active || !videoRef.current) return stop();
        stream.getVideoTracks()[0]?.addEventListener('ended', revive);
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      } catch (err) {
        stop();
        if (active) setError(cameraError(err));
      }
    }
    // Phones end the camera when the app goes to the background or another app takes it.
    const revive = () => {
      if (document.visibilityState !== 'visible') return;
      if (stream?.getVideoTracks()[0]?.readyState === 'ended') restart();
    };
    void start();
    document.addEventListener('visibilitychange', revive);
    return () => {
      active = false;
      stop();
      document.removeEventListener('visibilitychange', revive);
    };
  }, [attempt]);

  function restart() {
    setReady(false);
    setError(null);
    setAttempt((n) => n + 1);
  }

  function shoot() {
    const video = videoRef.current;
    // No frame yet would give a black photo.
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, photoSize(video.videoWidth, video.videoHeight));
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => (blob ? onShot(blob) : setError('failed')), 'image/jpeg', JPEG_QUALITY);
  }

  if (error) {
    return (
      <section className="panel">
        <p className="panel-error" role="alert">
          {bg.checkin.camera[error]}
        </p>
        <button type="button" className="button" onClick={restart}>
          {bg.checkin.cameraRetry}
        </button>
      </section>
    );
  }
  return (
    <div className="viewfinder">
      <video
        ref={videoRef}
        className="checkin-photo"
        aria-label={bg.checkin.viewfinder}
        playsInline
        muted
        autoPlay
        onLoadedData={() => setReady(true)}
      />
      <button type="button" className="shutter" disabled={!ready} onClick={shoot}>
        <span className="visually-hidden">{bg.checkin.shoot}</span>
      </button>
    </div>
  );
}

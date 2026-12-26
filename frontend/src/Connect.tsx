import { useEffect, useState, type FormEvent } from 'react'
import { api, n0, type Status } from './api'
import { lang, tr } from './i18n'
import { Slashed } from './ui'

const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken'

export function SyncProgress({ status }: { status: Status }) {
  const { state, step, done, total, warnings, error, resume_at } = status.sync
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    if (state !== 'waiting') return
    setNow(Date.now() / 1000)
    const t = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(t)
  }, [state])
  if (state === 'idle') return null
  const busy = state === 'running' || state === 'waiting'
  const part = total ? done / total : 0
  const left = Math.max(0, Math.ceil((resume_at ?? now) - now))
  return (
    <div className="progress">
      {(busy || state === 'done') && (
        <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} aria-label={tr('Sync progress')}>
          <i style={{ width: `${Math.max(2, part * 100)}%` }} />
        </div>
      )}
      <p aria-live="polite">
        {tr(state === 'waiting' ? `Garmin asked for a break. Continuing in ${left} s.`
          : state === 'running' ? step
          : state === 'done' ? `Done. ${n0(status.activities)} activities on this computer.`
          : state === 'stopped' ? 'Stopped. Your progress is saved.' : '')}
      </p>
      {error && <p className="problem" role="alert">{tr(error)}</p>}
      {warnings.map(w => <p className="note" key={w}>{tr(w)}</p>)}
      {busy && <button className="quiet" onClick={() => void api.stop()}>{tr('Stop')}</button>}
    </div>
  )
}

export function Connect({ status, refresh, onSample, onOpen }: {
  status: Status; refresh: () => Promise<void>; onSample: () => void; onOpen: () => void
}) {
  const [key, setKey] = useState('')
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const busy = status.sync.state === 'running' || status.sync.state === 'waiting'
  const again = status.has_key && !status.sync.key_rejected

  const run = async (work: () => Promise<unknown>) => {
    setChecking(true)
    setProblem(null)
    try {
      await work()
      setKey('')
      await refresh()
    } catch (e) {
      setProblem((e as Error).message)
    } finally {
      setChecking(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(() => api.saveKey(key))
  }
  return (
    <main className="screen">
      <div className="head">
        <p className="eyebrow">Garmin Wrapped {status.year}</p>
        <h1>{status.activities > 0
          ? <>{tr('Your year lives here now.')} <em>{tr(`${n0(status.activities)} activities so far.`)}</em></>
          : <>{tr('Your year is still at Garmin.')} <em>{tr("Let's go and get it.")}</em></>}</h1>
        <p className="context"><Slashed parts={['Everything stays on this computer', 'Sync again whenever you like']} /></p>
      </div>
      <div className="connect">
        <section className="card">
          <header><h2>{tr(again ? 'Connected to Garmin' : 'Connect to Garmin')}</h2></header>
          {again ? (
            <>
              <p>{tr('Your key is saved.')} {tr(status.last_sync ? `Last sync: ${new Date(status.last_sync).toLocaleString(lang === 'sl' ? 'sl-SI' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' })}.` : busy ? 'The first sync is running.' : 'Nothing has been synced yet.')}</p>
              {!busy && <div className="row">
                <button className="main" disabled={checking} onClick={() => void run(api.sync)}>{tr('Sync now')}</button>
                {status.activities > 0 && <button onClick={onOpen}>{tr('Open my year')}</button>}
              </div>}
            </>
          ) : (
            <>
              <ol>
                <li>{lang === 'sl' ? <>Odpri <a href={KEY_PAGE} target="_blank" rel="noreferrer">Personal API Key v Garmin Connect</a> in se prijavi.</> : <>Open <a href={KEY_PAGE} target="_blank" rel="noreferrer">Personal API Key in Garmin Connect</a> and sign in.</>}</li>
                <li>{tr('Choose Create Key and pick how long it should last. One year is the longest.')}</li>
                <li>{tr('Copy the key. Garmin shows it only once.')}</li>
              </ol>
              <form onSubmit={submit}>
                <label htmlFor="key">{tr('Personal API key')}</label>
                <div className="row">
                  <input id="key" type="password" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} />
                  <button className="main" disabled={!key.trim() || checking}>{tr(checking ? 'Checking…' : 'Connect')}</button>
                </div>
              </form>
            </>
          )}
          {problem && <p className="problem" role="alert">{tr(problem)}</p>}
          <SyncProgress status={status} />
        </section>
        <section className="card" style={{ animationDelay: '200ms' }}>
          <header><h2>{tr('No key at hand?')}</h2></header>
          <p>{tr('Look around with a made-up year. It is labelled as sample data and never mixes with yours.')}</p>
          <div className="row"><button onClick={onSample}>{tr('Open sample data')}</button></div>
        </section>
      </div>
    </main>
  )
}

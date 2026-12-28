import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatDate } from '../../utils/formatters'

export function ProgressPhotos({ userId, planId }) {
  const [photos, setPhotos] = useState([])
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!opened) return
    let cancelled = false
    setLoading(true)
    async function load() {
      const { data, error: queryError } = await supabase.from('progress_photos')
        .select('id, pose, created_at, storage_path').eq('user_id', userId)
        .eq('coaching_plan_id', planId).order('created_at', { ascending: true })
      if (queryError) throw queryError
      const results = await Promise.all((data ?? []).map(async (photo) => {
        const { data: link, error: linkError } = await supabase.storage
          .from('progress-photos').createSignedUrl(photo.storage_path, 3600)
        return { ...photo, url: linkError ? null : link.signedUrl }
      }))
      if (!cancelled) setPhotos(results)
    }
    load().catch((failure) => { if (!cancelled) setError(failure.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [opened, userId, planId])
  return <section className="plan-card">
    <h2>Progress photos</h2>
    {!opened && <button type="button" onClick={() => setOpened(true)}>Show this plan's photos</button>}
    {loading && <p role="status">Loading photos...</p>}
    {error && <p role="alert">{error}</p>}
    {opened && !loading && !error && !photos.length && <p>No photos saved for this plan.</p>}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
      {photos.map((photo) => <figure key={photo.id} style={{ margin: 0, width: 'min(100%, 220px)' }}>
        {photo.url ? <a href={photo.url} target="_blank" rel="noreferrer">
          <img src={photo.url} alt={photo.pose + ' progress photo'} loading="lazy" style={{ width: '100%' }} />
        </a> : <p>Photo unavailable. Reopen this view to try again.</p>}
        <figcaption>{formatDate(photo.created_at.slice(0, 10))} · {photo.pose}</figcaption>
      </figure>)}
    </div>
  </section>
}

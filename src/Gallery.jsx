import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Play, X } from 'lucide-react'
import { mediaUrl } from './api'
import { Badge } from './ui'

function Preview({ item, video, onClose }) {
  const dialog = useRef(null)
  const [size, setSize] = useState(null)
  function setMediaSize(width, height) {
    if (width > 0 && height > 0) setSize({ width, ratio: width / height })
  }
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="gallery-preview" aria-label={item.title}
    style={size ? { '--media-width': size.width + 'px', '--media-ratio': size.ratio } : undefined}
    onClose={onClose} onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
    <button className="circle" aria-label="Close preview" onClick={() => dialog.current.close()}><X /></button>
    {video
      ? <video src={mediaUrl(item.video)} poster={mediaUrl(item.image)} controls controlsList="nodownload" playsInline preload="metadata"
          onLoadedMetadata={event => setMediaSize(event.currentTarget.videoWidth, event.currentTarget.videoHeight)} />
      : <img src={mediaUrl(item.image)} alt={item.title}
          onLoad={event => setMediaSize(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />}
    <div className="gallery-caption"><h2>{item.title}</h2>{item.description && <p>{item.description}</p>}</div>
  </dialog>
}

export function Gallery({ items, kind, categories = [], videoCategories = { short: [], long: [] } }) {
  const video = kind === 'video'
  const [format, setFormat] = useState('all')
  const [category, setCategory] = useState('')
  const [selected, setSelected] = useState(null)
  const available = video
    ? format === 'all' ? [...new Set([...videoCategories.short, ...videoCategories.long])] : videoCategories[format]
    : categories
  const visible = items.filter(item => (!video || format === 'all' || item.format === format)
    && (!category || item.category === category))
  return <section className="work-page gallery-page">
    <div className="section-intro">
      <Badge>{video ? 'Video gallery' : 'Image gallery'}</Badge>
      <h1>{video ? 'Videos.' : 'Images.'}</h1>
      <p>{video ? 'Explore short and long form motion work.' : 'Explore the image collection.'}</p>
      {video && <div className="filters" aria-label="Video format">
        {[['all', 'All'], ['short', 'Short form'], ['long', 'Long form']].map(([value, label]) =>
          <button key={value} className="chip" aria-pressed={format === value}
            onClick={() => { setFormat(value); setCategory('') }}>{label}</button>)}
      </div>}
      {available.length > 0 && <div className="filters" aria-label="Gallery categories">
        {['', ...available].map(value => <button key={value} className="chip" aria-pressed={category === value}
          onClick={() => setCategory(value)}>{value || 'All categories'}</button>)}
      </div>}
    </div>
    <div className="cards">
      {visible.map(item => <button className="project-card glass gallery-card" key={item.id}
        onClick={() => setSelected(item)}>
        <div className="cover">
          <img src={mediaUrl(item.image)} alt="" loading="lazy" />
          {video && <span className="gallery-play"><Play fill="currentColor" /></span>}
        </div>
        <div className="project-label">
          <div><h2>{item.title}</h2>{(video || item.category) && <p>
            {[video && (item.format === 'short' ? 'Short form' : 'Long form'), item.category].filter(Boolean).join(' · ')}
          </p>}</div>
          <span className="circle"><ArrowUpRight /></span>
        </div>
      </button>)}
    </div>
    {!visible.length && <p className="empty-list">No {video ? 'videos' : 'images'} to show yet.</p>}
    {selected && <Preview item={selected} video={video} onClose={() => setSelected(null)} />}
  </section>
}

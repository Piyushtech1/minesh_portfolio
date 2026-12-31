import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Maximize2, X } from 'lucide-react'
import { Badge } from './ui'
import { mediaUrl } from './api'

export function Projects({ projects, filter, content }) {
  const categories = [...new Set(projects.flatMap(item => item.categories))]
  const selected = categories.includes(filter) ? filter : null
  const visible = selected ? projects.filter(item => item.categories.includes(selected)) : projects

  return (
    <section className="work-page">
      <div className="section-intro">
        <Badge>Work</Badge>
        <h1>{content.title}</h1>
        <p>{content.intro}</p>
        {categories.length > 0 && (
          <nav aria-label="Filter projects" className="filters">
            {[null, ...categories].map(category => (
              <a className="chip" key={category || 'all-projects'}
                aria-current={selected === category ? 'true' : undefined}
                href={category ? '#/projects?filter=' + encodeURIComponent(category) : '#/projects'}>
                {category || 'All'}
              </a>
            ))}
          </nav>
        )}
      </div>
      <div className="cards" aria-live="polite">
        {visible.map(project => (
          <a className="project-card glass" href={'#/projects/' + project.id} key={project.id}>
            <div className={'cover' + (project.categories[0] === 'Editorial' ? ' editorial' : '')}>
              <img src={mediaUrl(project.image)} alt="" loading="lazy" />
            </div>
            <div className="project-label">
              <div>
                <h2>{project.title}</h2>
                <p>{project.categories.slice(0, 2).join(', ')}</p>
              </div>
              <span className="circle"><ArrowUpRight /></span>
            </div>
          </a>
        ))}
      </div>
      {!projects.length && <p className="empty-list">New projects coming soon.</p>}
    </section>
  )
}

function PortraitCarousel({ items, title }) {
  const track = useRef(null)
  const [active, setActive] = useState(0)
  function goTo(index) {
    const element = track.current
    if (!element) return
    const next = Math.max(0, Math.min(items.length - 1, index))
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({ left: next * element.clientWidth, behavior: reducedMotion ? 'instant' : 'smooth' })
  }
  function onScroll() {
    const element = track.current
    if (element?.clientWidth) setActive(Math.max(0, Math.min(items.length - 1, Math.round(element.scrollLeft / element.clientWidth))))
  }
  useEffect(() => {
    track.current?.querySelectorAll('video').forEach((video, index) => {
      if (index !== active) video.pause()
    })
  }, [active])
  return <div className="portrait-carousel" role="region" aria-roledescription="carousel"
    aria-label={title + ' portrait videos'} tabIndex={0} onKeyDown={event => {
      if (event.target !== event.currentTarget) return
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault()
        goTo(active + (event.key === 'ArrowRight' ? 1 : -1))
      }
    }}>
    <div className="portrait-track" ref={track} onScroll={onScroll}>
      {items.map(({ video, thumbnail }, index) => <div className="portrait-slide" key={video}
        role="group" aria-roledescription="slide" aria-label={index + 1 + ' of ' + items.length} aria-hidden={index !== active}>
        <video className="project-video" aria-label={title + ' portrait video ' + (index + 1)}
          controls controlsList="nodownload" playsInline tabIndex={index === active ? 0 : -1}
          preload="metadata" poster={thumbnail ? mediaUrl(thumbnail) : undefined} src={mediaUrl(video)}>
          <a href={mediaUrl(video)}>Watch the project video</a>
        </video>
      </div>)}
    </div>
    {items.length > 1 && <div className="portrait-navigation">
      <button className="circle" aria-label="Previous portrait video" disabled={active === 0} onClick={() => goTo(active - 1)}><ArrowLeft /></button>
      <span aria-live="polite">{active + 1} / {items.length}</span>
      <button className="circle" aria-label="Next portrait video" disabled={active === items.length - 1} onClick={() => goTo(active + 1)}><ArrowRight /></button>
    </div>}
  </div>
}

function ProjectVideos({ videos, details = [], title }) {
  const [detected, setDetected] = useState({})
  const groups = { portrait: [], landscape: [], auto: [] }
  videos.forEach(video => {
    const detail = details.find(item => item.video === video)
    const orientation = detail?.orientation || 'auto'
    groups[orientation === 'auto' ? detected[video] || 'auto' : orientation].push({ video, thumbnail: detail?.thumbnail })
  })
  function detect(video, element) {
    if (!element.videoWidth || !element.videoHeight) return
    const orientation = element.videoHeight > element.videoWidth ? 'portrait' : 'landscape'
    setDetected(previous => previous[video] === orientation ? previous : { ...previous, [video]: orientation })
  }
  return <section className="project-video-section" aria-label="Project videos">
    <h2>Project videos</h2>
    {[['portrait', 'Portrait'], ['landscape', 'Landscape'], ['auto', 'Other videos']].map(([orientation, label]) =>
      groups[orientation].length > 0 && <section className="project-video-group" key={orientation}>
        <h3>{label}</h3>
        {orientation === 'portrait' ? <PortraitCarousel items={groups.portrait} title={title} /> : <div className={'project-video-list ' + orientation}>
          {groups[orientation].map(({ video, thumbnail }) => <div className="project-video-item" key={video}>
            <video className="project-video" aria-label={title + ' video'} controls controlsList="nodownload" playsInline
              preload="metadata" poster={thumbnail ? mediaUrl(thumbnail) : undefined} src={mediaUrl(video)}
              onLoadedMetadata={event => detect(video, event.currentTarget)}>
              <a href={mediaUrl(video)}>Watch the project video</a>
            </video>
          </div>)}
        </div>}
      </section>)}
  </section>
}

export function ProjectDetail({ project }) {
  const { title, categories, image, brief, deliverables, colors } = project
  const preview = useRef(null)
  const [activeImage, setActiveImage] = useState(0)
  const images = [...new Set([image, ...(project.gallery || [])])]
  const videos = project.videos ?? (project.video ? [project.video] : [])
  function openImage(index) {
    setActiveImage(index)
    preview.current.showModal()
  }
  function step(direction) {
    setActiveImage(index => (index + direction + images.length) % images.length)
  }
  return (
    <section className="detail-page">
      <div className="detail-main">
        <a href="#/projects" className="all-projects"><span className="circle"><ArrowLeft /></span> All Projects</a>
        <h1>{title}{categories[0] && ' – ' + categories[0]}</h1>
        <button className={'case-cover' + (categories[0] === 'Editorial' ? ' editorial' : '')}
          style={{ backgroundColor: colors[0] }} aria-label={'View full artwork for ' + title}
          onClick={() => openImage(0)}>
          <img src={mediaUrl(image)} alt={title + ' — ' + categories.join(', ')} />
          <span className="circle"><Maximize2 /></span>
        </button>
        <dialog ref={preview} className="artwork" aria-label={title + ' artwork'}
          onClick={event => { if (event.target === preview.current) preview.current.close() }}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft') step(-1)
            if (event.key === 'ArrowRight') step(1)
          }}>
          <img src={mediaUrl(images[activeImage])} alt={title + ' — image ' + (activeImage + 1)} />
          <button className="circle" aria-label="Close" onClick={() => preview.current.close()}><X /></button>
          {images.length > 1 && <div className="artwork-navigation">
            <button className="button" onClick={() => step(-1)} aria-label="Previous image"><ArrowLeft /></button>
            <span aria-live="polite">{activeImage + 1} / {images.length}</span>
            <button className="button" onClick={() => step(1)} aria-label="Next image"><ArrowRight /></button>
          </div>}
        </dialog>
      </div>
      <aside className="glass">
        <Badge>Case Study</Badge>
        <h2>Project brief</h2>
        <p>{brief}</p>
        <h2>Deliverables</h2>
        <p>{deliverables}</p>
        <h2>Color palette</h2>
        <ul className="palette">
          {colors.map((color, i) => (
            <li key={i} style={{ backgroundColor: color }} title={color} aria-label={color} />
          ))}
        </ul>
      </aside>
      {images.length > 1 && <section className="project-gallery" aria-label="Project gallery">
        <h2>Project gallery</h2>
        <div className="project-gallery-grid">
          {images.slice(1).map((url, index) => <button key={url} className="project-gallery-image"
            aria-label={'View project image ' + (index + 2)} onClick={() => openImage(index + 1)}>
            <img src={mediaUrl(url)} alt={title + ' — image ' + (index + 2)} loading="lazy" />
          </button>)}
        </div>
      </section>}
      {videos.length > 0 && (
        <ProjectVideos videos={videos} details={project.videoDetails} title={title} />
      )}
    </section>
  )
}

function ServiceDetail({ service, onDismiss }) {
  const dialog = useRef(null)

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="service-popup" aria-labelledby="service-title" onClose={onDismiss}
      onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
      <div>
        <button className="circle" aria-label="Close" onClick={() => dialog.current.close()}><X /></button>
        <img src={mediaUrl(service.image)} alt="" />
        <h2 id="service-title">{service.title}</h2>
        <p>{service.details}</p>
        <a href={'#/contact?service=' + service.id} className="button primary">Discuss a project <ArrowRight /></a>
      </div>
    </dialog>
  )
}

export function Services({ services, content }) {
  const [selected, setSelected] = useState(null)
  return (
    <section className="services-page">
      <div className="section-intro">
        <Badge>Services</Badge>
        <h1>{content.title}</h1>
        <p>{content.intro}</p>
      </div>
      <div className="cards">
        {services.map(service => (
          <article className="service-card glass" key={service.id}>
            <img src={mediaUrl(service.image)} loading="lazy" alt="" />
            <h2>{service.title}</h2>
            <p>{service.description}</p>
            <button className="circle primary" aria-label={'Explore ' + service.title}
              onClick={() => setSelected(service)}><ArrowRight /></button>
          </article>
        ))}
      </div>
      {!services.length && <a href="#/contact" className="button primary">Contact me <ArrowRight /></a>}
      {selected && <ServiceDetail service={selected} onDismiss={() => setSelected(null)} />}
    </section>
  )
}

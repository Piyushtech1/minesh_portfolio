import { useState, useEffect, useRef } from 'react'
import { ArrowRight, ArrowDownToLine, Menu, X } from 'lucide-react'
import { Projects, ProjectDetail, Services } from './Work'
import { Gallery } from './Gallery'
import Contact from './Contact'
import { Badge } from './ui'
import { mediaUrl } from './api'

export const pages = {
  home: 'Home',
  about: 'About',
  projects: 'Projects',
  images: 'Images',
  videos: 'Videos',
  services: 'Services',
  contact: 'Contact',
}

function Header({ name, active }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef(null)

  useEffect(() => {
    if (!open) return
    function closeMenu(event) {
      if (event.key === 'Escape') {
        setOpen(false)
        toggle.current.focus()
      }
    }
    document.addEventListener('keydown', closeMenu)
    return () => document.removeEventListener('keydown', closeMenu)
  }, [open])

  return (
    <header className="site-header" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <a className="monogram" href="#/" aria-label={name + ' home'} onClick={() => setOpen(false)}>
        {name.charAt(0).toUpperCase()}
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 0v32M0 16h32M4.7 4.7l22.6 22.6M4.7 27.3L27.3 4.7" stroke="currentColor" strokeWidth="6.5"/>
        </svg>
      </a>
      <button ref={toggle} className="menu-toggle" aria-expanded={open} aria-controls="navigation"
        aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
        {open ? <X/> : <Menu/>}
      </button>
      <nav id="navigation" aria-label="Main navigation" className={open ? 'is-open' : ''}>
        {Object.entries(pages).map(([key, label]) => (
          <a key={key} href={key === 'home' ? '#/' : '#/' + key}
            aria-current={active === key ? 'page' : undefined} onClick={() => setOpen(false)}>
            {label}
          </a>
        ))}
      </nav>
    </header>
  )
}

function Background() {
  return (
    <svg className="waves" viewBox="0 0 1200 660" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="haze" x1="0.5" y1="0" x2="0.4" y2="0.87">
          <stop stopColor="#fef4ff" stopOpacity=".62" />
          <stop offset=".06" stopColor="#ebd9ff" stopOpacity=".24" />
          <stop offset=".62" stopColor="#c79eff" stopOpacity=".03" />
          <stop offset="1" stopColor="#ab73ff" stopOpacity=".15" />
        </linearGradient>
        <linearGradient id="shine" x1="0" y1="0" x2="1" y2=".2">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".34" stopColor="white" stopOpacity="0" />
          <stop offset=".5" stopColor="#fffcff" stopOpacity=".8" />
          <stop offset=".86" stopColor="#fff9ff" stopOpacity=".75" />
          <stop offset="1" stopColor="#fffcff" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <path d="M-50 375C258 640 433 8 766 105S1096 576 1330 227V720H-50Z" fill="url(#haze)" stroke="url(#shine)" strokeWidth="2.4"/>
      <path d="M345 734C597 411 965 799 1260 292V740Z" fill="url(#haze)" stroke="url(#shine)" strokeWidth="2"/>
      <path d="M642 733C885 521 1039 667 1314 676V754Z" fill="url(#haze)" stroke="url(#shine)" strokeWidth="2.6"/>
    </svg>
  )
}

function Home({ profile, image }) {
  const longest = Math.max(...profile.name.split(/\s+/).map(word => word.length))
  return (
    <section className="home-page">
      <div className="hero-copy">
        <Badge>Portfolio</Badge>
        <h1 style={{ '--scale-name': Math.min(1, Math.max(0.47, 6 / longest)) }}>{profile.name}</h1>
        <p className="role">{profile.role}</p>
        <p className="tagline">{profile.tagline}</p>
        <a href="#/projects" className="button primary">View work <ArrowRight /></a>
      </div>
      <div className="hero-art" aria-hidden="true">
        <img fetchPriority="high" src={mediaUrl(image)} alt="" />
      </div>
    </section>
  )
}

function CvButton({ portfolio }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const { cv, name } = portfolio.profile

  async function download() {
    setPending(true)
    setError(false)
    try {
      const { downloadCv } = await import('./downloadCv')
      await downloadCv(portfolio)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return cv ? (
    <a className="button primary" href={mediaUrl(cv)} download={name + '-CV.pdf'}>Download CV <ArrowDownToLine /></a>
  ) : (
    <>
      <button disabled={pending} className="button primary" onClick={download}>
        {pending ? 'Preparing CV…' : 'Download CV'} <ArrowDownToLine />
      </button>
      {error && <p role="alert">Couldn’t create the PDF. Please try again.</p>}
    </>
  )
}

function About({ portfolio }) {
  const { name, bio, portrait, skills } = portfolio.profile
  return (
    <section className="about-page">
      <div className="portrait"><img src={mediaUrl(portrait)} alt={name} /></div>
      <div className="bio">
        <Badge>About me</Badge>
        <h1>Hi, I’m <br />{name}.</h1>
        <p>{bio}</p>
        <h2>Skills</h2>
        <ul>{skills.map((skill, index) => <li className="chip" key={index}>{skill}</li>)}</ul>
        <CvButton portfolio={portfolio} />
      </div>
    </section>
  )
}

export function Portfolio({ portfolio, route }) {
  const { profile, projects, services, pages: content } = portfolio
  const page = Object.hasOwn(pages, route.page) ? route.page : 'home'
  const project = page === 'projects' && projects.find(({ id }) => id === route.id)
  const service = services.find(({ id }) => id === route.params.get('service'))

  return (
    <div className="site">
      <div className={'frame frame-' + page}>
        <Header name={profile.name} active={page} />
        <main key={page + (route.id || '')}>
          <Background />
          {page === 'home' && <Home profile={profile} image={content.home.image} />}
          {page === 'about' && <About portfolio={portfolio} />}
          {page === 'projects' && (project
            ? <ProjectDetail project={project} />
            : <Projects content={content.projects} projects={projects} filter={route.params.get('filter')} />)}
          {page === 'services' && <Services content={content.services} services={services} />}
          {page === 'images' && <Gallery items={portfolio.images || []} kind="image" categories={portfolio.imageCategories || []} />}
          {page === 'videos' && <Gallery items={portfolio.videos || []} kind="video"
            videoCategories={portfolio.videoCategories || { short: [], long: [] }} />}
          {page === 'contact' && <Contact content={content.contact} profile={profile} service={service} />}
        </main>
      </div>
    </div>
  )
}

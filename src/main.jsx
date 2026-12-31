import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect, useState } from 'react'
import '@fontsource-variable/dm-sans/wght.css'
import './styles.css'
import './sections.css'
import './mobile.css'
import { Portfolio, pages } from './Portfolio'
import { apiUrl } from './api'

if (navigator.userAgent.includes('MineshApp/')) document.documentElement.classList.add('native-app')

const Admin = lazy(() => import('./admin/Admin'))

// Support direct links like /admin and /projects/soda as well as hash routes.
if (location.pathname !== '/' && location.pathname !== '/index.html') {
  history.replaceState(null, '', '/' + (location.hash || '#' + location.pathname + location.search))
}

function currentRoute() {
  const [path, search] = location.hash.slice(1).split('?')
  const [page, id] = path.split('/').filter(Boolean)
  return { page: page || 'home', id, params: new URLSearchParams(search) }
}

function App() {
  const [route, setRoute] = useState(currentRoute)
  const [portfolio, setPortfolio] = useState(null)
  const [unavailable, setUnavailable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const admin = route.page === 'admin'

  useEffect(() => {
    function navigate() {
      setRoute(currentRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch(apiUrl('/api/portfolio'), { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!data?.pages || !data.profile) throw new Error()
        setPortfolio(data)
        setUnavailable(false)
      } catch {
        if (!controller.signal.aborted) setUnavailable(true)
      }
    }
    refresh()
    if (!admin) window.addEventListener('focus', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
    }
  }, [admin, attempt])

  useEffect(() => {
    if (!portfolio) return
    const { profile, projects } = portfolio
    const label = admin ? 'Admin' : projects.find(project => project.id === route.id)?.title || pages[route.page]
    document.title = (label && label !== 'Home' ? label + ' | ' : '') + profile.name + ' – ' + profile.role
    document.querySelector('meta[name="description"]').content = profile.tagline
  }, [route, portfolio, admin])

  if (!portfolio && unavailable) {
    return (
      <main className="site">
        <div className="glass unavailable" role="alert">
          <h1>Couldn’t load the portfolio.</h1>
          <p>Please check your connection and try again.</p>
          <button className="button primary" onClick={() => { setUnavailable(false); setAttempt(attempt + 1) }}>Try again</button>
        </div>
      </main>
    )
  }
  if (!portfolio) return <div className="loading" role="status" aria-label="Loading portfolio" />
  if (admin) {
    return (
      <Suspense fallback={<div className="loading" role="status" aria-label="Loading admin" />}>
        <Admin portfolio={portfolio} onSave={setPortfolio} />
      </Suspense>
    )
  }
  return (
    <div className="public-portfolio"
      onContextMenu={event => event.preventDefault()}
      onDragStart={event => {
        if (event.target.closest('img, video, a:has(img)')) event.preventDefault()
      }}>
      <Portfolio portfolio={portfolio} route={route} />
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)

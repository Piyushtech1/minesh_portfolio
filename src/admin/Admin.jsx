import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Asterisk, Check, CircleAlert, Eye, EyeOff,
  Folder, Image, Video, Inbox, LayoutDashboard, LoaderCircle, LockKeyhole, LogOut,
  Mail, MailOpen, Menu, PanelsTopLeft, Plus, RotateCw, Shapes, Trash2, UserRound, X,
} from 'lucide-react'
import { CategoryManager, Collection, Editor, PagesEditor, MediaEditor, MediaCategoryManager } from './Editor'
import { createAdminClient } from './api'
import './admin.css'

const sections = {
  overview: { title: 'Overview', icon: LayoutDashboard },
  profile: { title: 'Profile', icon: UserRound },
  pages: { title: 'Pages', icon: PanelsTopLeft },
  projects: { title: 'Projects', icon: Folder, item: 'project', limit: 100 },
  images: { title: 'Images', icon: Image, item: 'image', limit: 200 },
  videos: { title: 'Videos', icon: Video, item: 'video', limit: 200 },
  services: { title: 'Services', icon: Shapes, item: 'service', limit: 40 },
  messages: { title: 'Inbox', icon: Inbox },
  account: { title: 'Security', icon: LockKeyhole },
}

function requestedSection() {
  const tab = new URLSearchParams(location.hash.split('?')[1]).get('tab')
  return tab && Object.hasOwn(sections, tab) ? tab : 'overview'
}

function Brand({ name }) {
  return <div className="adm-brand">{name.slice(0, 1).toUpperCase()}<Asterisk strokeWidth={3.75} /> <span>Admin</span></div>
}

function PasswordField({ label, name, current, optional = false }) {
  const [show, setShow] = useState(false)
  return (
    <div className="adm-field">
      <label htmlFor={name}>{label}</label>
      <div className="adm-password">
        <input id={name} name={name} required={!optional} type={show ? 'text' : 'password'}
          minLength={current ? undefined : 8} maxLength={256}
          autoComplete={name === 'password' ? 'off' : current ? 'current-password' : 'new-password'} />
        <button type="button" onClick={() => setShow(!show)} className="adm-icon"
          aria-label={(show ? 'Hide ' : 'Show ') + label.toLowerCase()}>
          {show ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  )
}

function SignIn({ name, onLogin, expired }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(expired ? 'Your session expired. Sign in again to continue.' : '')

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onLogin(Object.fromEntries(new FormData(event.currentTarget)))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <main className="adm-login adm-glass">
      <Brand name={name} />
      <h1>Welcome back.</h1>
      <p>Sign in to manage your portfolio.</p>
      <form onSubmit={submit} autoComplete="off">
        <label className="adm-field">Username
          <input name="username" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        <PasswordField name="password" label="Password" current />
        {error && <p className="adm-error" role="alert">{error}</p>}
        <button className="adm-btn adm-primary" disabled={busy}>
          {busy ? <>Signing in <LoaderCircle className="adm-spin" /></> : <>Sign in <ArrowRight /></>}
        </button>
      </form>
      <a href="#/" className="adm-link"><ArrowLeft /> Back to portfolio</a>
    </main>
  )
}

function Security({ run, busy, request, username, onUpdate }) {
  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const { currentPassword, newUsername, newPassword, confirm } = Object.fromEntries(new FormData(form))
    run(async () => {
      if (newPassword !== confirm) throw new Error('The new passwords do not match.')
      const changes = { currentPassword }
      if (newUsername.trim() && newUsername.trim() !== username) changes.newUsername = newUsername.trim()
      if (newPassword) {
        if (newPassword.trim().length < 8 || new TextEncoder().encode(newPassword).length > 72) {
          throw new Error('Use at least 8 characters and at most 72 UTF-8 bytes for your new password.')
        }
        changes.newPassword = newPassword
      }
      if (!changes.newUsername && !changes.newPassword) throw new Error('Enter a new username or password.')
      const updated = await request('password', 'POST', changes)
      onUpdate(updated.username)
      form.reset()
    }, 'Sign-in details updated.')
  }
  return (
    <form className="adm-panel adm-security" onSubmit={submit}>
      <h2>Sign-in details</h2>
      <p>Signed in as <strong>{username}</strong>. Change your username, password or both.</p>
      <input name="username" autoComplete="username" value={username} readOnly hidden />
      <PasswordField name="currentPassword" label="Current password" current />
      <div className="adm-field">
        <label htmlFor="newUsername">New username</label>
        <input id="newUsername" name="newUsername" autoComplete="off" autoCapitalize="none"
          spellCheck={false} pattern="[a-zA-Z0-9_.\-]{3,40}" maxLength={40} aria-describedby="username-format" />
        <small id="username-format">3–40 letters, numbers, periods, underscores or hyphens.</small>
      </div>
      <div className="adm-field">
        <PasswordField name="newPassword" label="New password" optional />
        <small>At least 8 characters and at most 72 UTF-8 bytes.</small>
      </div>
      <PasswordField name="confirm" label="Confirm new password" optional />
      <button className="adm-btn adm-primary" disabled={busy}><LockKeyhole /> Update sign-in details</button>
    </form>
  )
}

function MessageList({ messages, openId, onOpen, onRead, onDelete, busy }) {
  if (!messages) return <p role="status">Loading messages…</p>
  if (!messages.length) return <div className="adm-empty"><Inbox /><h3>No messages yet</h3>
    <p>New enquiries from your contact form will appear here.</p></div>
  return messages.map(message => {
    const { id, name, email, createdAt, read } = message
    const expanded = openId === id
    return (
      <article className="adm-message" key={id}>
        <button className="adm-summary" onClick={() => onOpen(message)} aria-expanded={expanded} disabled={busy}>
          <span className={'adm-avatar' + (read ? '' : ' adm-unread')} aria-label={read ? 'Read' : 'Unread'}>
            {name.slice(0, 1).toUpperCase()}
          </span>
          <span className="adm-ellipsis"><strong>{name}</strong>
            <span className="adm-ellipsis">{expanded ? email : message.message}</span>
          </span>
          <time dateTime={createdAt}>{new Date(createdAt).toLocaleDateString(undefined, {
            day: 'numeric', month: 'short', year: 'numeric',
          })}</time>
        </button>
        {expanded && (
          <div className="adm-message-body">
            <p>{message.message}</p>
            <div className="adm-actions">
              <a className="adm-btn adm-primary" href={'mailto:' + encodeURIComponent(email).replace('%40', '@')}><Mail /> Reply</a>
              <button className="adm-btn" disabled={busy} onClick={() => onRead(id, !read)}>
                {read ? <Mail /> : <MailOpen />} Mark as {read ? 'unread' : 'read'}
              </button>
              <button className="adm-icon adm-danger" disabled={busy} onClick={() => onDelete(message)}
                aria-label="Delete message" title="Delete message"><Trash2 /></button>
            </div>
          </div>
        )}
      </article>
    )
  })
}

function Workspace({ initial, onSave, onExit, request, initialUsername }) {
  const [data, setData] = useState(initial)
  const [username, setUsername] = useState(initialUsername)
  const [section, setSection] = useState(requestedSection)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editIndex, setEditIndex] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [messages, setMessages] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const unread = messages?.filter(message => !message.read).length
  const page = sections[section]
  const editing = editIndex !== null
  const showList = page.item && !editing

  useEffect(() => {
    function openSection() {
      if (new URLSearchParams(location.hash.split('?')[1]).has('tab')) {
        if (dirty && !window.confirm('Discard your unsaved changes?')) return
        setSection(requestedSection())
        setEditIndex(null)
        setDirty(false)
        setMenuOpen(false)
        setOpenId(null)
      }
    }
    window.addEventListener('hashchange', openSection)
    return () => window.removeEventListener('hashchange', openSection)
  }, [dirty])

  const run = useCallback(async (task, success) => {
    setNotice(null)
    setBusy(true)
    try {
      await task()
      if (success) setNotice({ text: success })
    } catch (error) {
      if (error.status === 401) onExit(true)
      else setNotice({ text: error.message, error: true })
    } finally {
      setBusy(false)
    }
  }, [onExit])

  const refresh = useCallback(() => run(async () => {
    setMessages(await request('messages'))
  }), [run, request])

  useEffect(() => {
    if (section === 'overview' || section === 'messages') refresh()
  }, [section, refresh])

  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(null), 3500)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!dirty) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function canLeave() {
    return !busy && (!dirty || window.confirm('Discard your unsaved changes?'))
  }

  function navigate(nextSection, index = null) {
    if (section === nextSection && index === editIndex) return
    if (!canLeave()) return
    setSection(nextSection)
    setEditIndex(index)
    setDirty(false)
    setNotice(null)
    setOpenId(null)
    setMenuOpen(false)
    window.scrollTo(0, 0)
  }

  function signOut() {
    if (!canLeave()) return
    onExit(false)
  }

  function save(value, success, extra = {}) {
    run(async () => {
      const saved = await request('portfolio', 'PUT', { ...data, [section]: value, ...extra })
      setData(saved)
      onSave(saved)
      setDirty(false)
      if (editing) {
        setEditIndex(null)
        window.scrollTo(0, 0)
      }
    }, success)
  }

  function markRead(id, read) {
    run(async () => {
      await request('message', 'PATCH', { id, read })
      setMessages(list => list.map(item => item.id === id ? { ...item, read } : item))
    })
  }

  function openMessage({ id, read }) {
    setOpenId(openId === id ? null : id)
    if (!read && openId !== id) markRead(id, true)
  }

  function removeMessage({ id, name }) {
    if (!window.confirm('Permanently delete this message from ' + name + '?')) return
    run(async () => {
      await request('message', 'DELETE', { id })
      setMessages(list => list.filter(item => item.id !== id))
      setOpenId(null)
    }, 'Message deleted.')
  }

  return (
    <div className="adm-layout">
      <aside className={'adm-sidebar adm-glass' + (menuOpen ? ' menu-open' : '')}>
        <Brand name={data.profile.name} />
        <button className="adm-menu-toggle" aria-label={menuOpen ? 'Close admin menu' : 'Open admin menu'}
          aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
        <nav aria-label="Portfolio management">
          {Object.entries(sections).map(([key, { title, icon: Icon }]) => (
            <button key={key} onClick={() => navigate(key)} aria-current={section === key ? 'page' : undefined}>
              <Icon /> {title} {key === 'messages' && unread > 0 && <span className="adm-count">{unread}</span>}
            </button>
          ))}
        </nav>
        <div className="adm-sidebar-bottom">
          <a href="#/" target="_blank" rel="noreferrer">View portfolio <ArrowUpRight /></a>
          <button onClick={signOut} disabled={busy}>Sign out <LogOut /></button>
        </div>
      </aside>
      <main className="adm-main adm-glass" aria-busy={busy}>
        <div className="adm-heading">
          <div>
            {editing && <button className="adm-link" onClick={() => navigate(section)}><ArrowLeft /> All {section}</button>}
            <h1>{section === 'overview' ? 'Hello, ' + data.profile.name + '.'
              : editing ? (editIndex < 0 ? 'New ' : 'Edit ') + page.item : page.title}</h1>
          </div>
          <button className="adm-btn native-signout" onClick={signOut} disabled={busy}><LogOut /> Sign out</button>
          {showList && <button className="adm-btn adm-primary" onClick={() => navigate(section, -1)}
            disabled={busy || data[section].length >= page.limit}><Plus /> Add {page.item}</button>}
          {section === 'messages' && <button className="adm-btn" disabled={busy} onClick={refresh}><RotateCw /> Refresh</button>}
        </div>
        {section === 'overview' && (
          <div className="adm-stats">
            {['projects', 'services', 'messages'].map(key => {
              const { title, icon: Icon } = sections[key]
              return <button key={key} onClick={() => navigate(key)} className="adm-panel">
                <span><Icon /> {key === 'messages' ? 'Unread' : title}<ArrowUpRight /></span>
                <strong>{key === 'messages' ? (unread ?? '–') : data[key].length}</strong>
              </button>
            })}
          </div>
        )}
        {(section === 'overview' || section === 'messages') && (
          <section className="adm-panel">
            {section === 'overview' && <div className="adm-panel-heading">
              <h2>Recent messages</h2>
              <button className="adm-link" onClick={() => navigate('messages')}>View all <ArrowRight /></button>
            </div>}
            {notice?.error && !messages
              ? <button className="adm-btn" onClick={refresh}>Retry loading messages</button>
              : <MessageList messages={section === 'overview' ? messages?.slice(0, 3) : messages}
                openId={openId} onOpen={openMessage} onRead={markRead} onDelete={removeMessage} busy={busy} />}
          </section>
        )}
        {section === 'account' && <Security run={run} busy={busy} request={request} username={username} onUpdate={setUsername} />}
        {section === 'pages' && <PagesEditor pages={data.pages} onSave={save} onProfile={() => navigate('profile')}
          onDirty={() => setDirty(true)} busy={busy} run={run} request={request} />}
        {section === 'projects' && !editing && <CategoryManager categories={data.projectCategories || []}
          projects={data.projects} onSave={save} busy={busy} />}
        {['images', 'videos'].includes(section) && !editing && <MediaCategoryManager kind={page.item}
          items={data[section] || []} imageCategories={data.imageCategories || []}
          videoCategories={data.videoCategories || { short: [], long: [] }} onSave={save} busy={busy} />}
        {showList && <Collection rows={data[section] || []} item={page.item} onEdit={index => navigate(section, index)}
          onSave={save} busy={busy} />}
        {editing && ['images', 'videos'].includes(section) && <MediaEditor key={section + editIndex}
          kind={page.item} content={data[section] || []} index={editIndex} onSave={save}
          imageCategories={data.imageCategories || []} videoCategories={data.videoCategories || { short: [], long: [] }}
          onCancel={() => navigate(section)} onDirty={() => setDirty(true)} busy={busy} run={run} request={request} />}
        {((editing && !['images', 'videos'].includes(section)) || section === 'profile') && <Editor key={section} content={data[section]}
          categories={data.projectCategories || []}
          item={page.item} index={editIndex} onCancel={() => navigate(section)} onSave={save}
          onDirty={() => setDirty(true)} busy={busy} run={run} request={request} />}
      </main>
      {notice && <div role={notice.error ? 'alert' : 'status'} className={'adm-toast' + (notice.error ? ' adm-error' : '')}>
        {notice.error ? <CircleAlert /> : <Check />} {notice.text}
        <button className="adm-icon" aria-label="Dismiss" onClick={() => setNotice(null)}><X /></button>
      </div>}
    </div>
  )
}

export default function Admin({ portfolio, onSave }) {
  const [client] = useState(createAdminClient)
  const [auth, setAuth] = useState({})
  const exit = useCallback(expired => {
    client.signOut()
    setAuth({ expired })
  }, [client])

  async function signIn(credentials) {
    const { username } = await client.request('login', 'POST', credentials)
    try {
      const data = await client.request('portfolio')
      setAuth({ data, username })
    } catch (error) {
      client.signOut()
      throw error
    }
  }

  useEffect(() => {
    const lock = () => exit(false)
    window.addEventListener('pagehide', lock)
    return () => {
      window.removeEventListener('pagehide', lock)
      client.signOut()
    }
  }, [client, exit])

  return (
    <div className="admin-shell">
      {auth.data
        ? <Workspace initial={auth.data} onSave={onSave} onExit={exit} request={client.request} initialUsername={auth.username} />
        : <SignIn name={portfolio.profile.name} onLogin={signIn} expired={auth.expired} />}
    </div>
  )
}

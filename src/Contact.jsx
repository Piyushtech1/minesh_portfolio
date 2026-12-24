import { useState } from 'react'
import { ArrowRight, Check, Instagram, Linkedin, LockKeyhole, Mail } from 'lucide-react'
import { apiUrl, mediaUrl } from './api'

function ContactLinks({ profile, image }) {
  const { email, instagram, behance, linkedin } = profile
  const links = [
    [email && 'mailto:' + email, <Mail />, email],
    [instagram, <Instagram />, '@' + instagram.split('/').filter(Boolean).pop()],
    [behance, <b>Bē</b>, behance.replace(/^https:\/\/(www\.)?/, '')],
    [linkedin, <Linkedin />, linkedin.replace(/^https:\/\/(www\.)?/, '')],
  ].filter(([url]) => url)

  return (
    <div className={'contact-art' + (links.length ? ' with-links' : '')}>
      <img src={mediaUrl(image)} alt="" />
      {links.length > 0 && (
        <ul>
          {links.map(([url, icon, label]) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener noreferrer">{icon} {label}</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function Contact({ profile, service, content }) {
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')

  async function send(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setState('sending')
    setError('')
    try {
      const response = await fetch(apiUrl('/api/messages'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      const result = await response.json()
      if (!response.ok || !result.ok) throw new Error(result.error || '')
      setState('sent')
    } catch (err) {
      setState('idle')
      setError(err.name === 'Error' && err.message ? err.message : 'Message could not be sent. Please try again.')
    }
  }

  return (
    <section className="contact-page">
      <div className="contact-intro">
        <h1>{content.title}</h1>
        <p>{content.intro}</p>
        <ContactLinks profile={profile} image={content.image} />
      </div>
      {state === 'sent' ? (
        <div className="glass sent-message" role="status">
          <span className="circle primary"><Check /></span>
          <h2>Message sent.</h2>
          <p>Thanks for getting in touch. I’ll reply by email.</p>
          <button type="button" className="button primary" onClick={() => setState('idle')}>Send another message</button>
        </div>
      ) : (
        <form className="glass" onSubmit={send}>
          <div>
            <label htmlFor="visitor-name">Name</label>
            <input required id="visitor-name" name="name" autoComplete="name" placeholder="Your name" maxLength={100} />
          </div>
          <div>
            <label htmlFor="visitor-email">Email</label>
            <input required id="visitor-email" name="email" autoComplete="email" type="email" placeholder="Your email" maxLength={254} />
          </div>
          <div>
            <label htmlFor="visitor-message">Message</label>
            <textarea required id="visitor-message" name="message" placeholder="Tell me about your project…" maxLength={5000}
              defaultValue={service ? 'Hi ' + profile.name + ', I’m interested in ' + service.title + '. ' : ''} />
          </div>
          {error && <p role="alert">{error}</p>}
          <button className="button primary" disabled={state === 'sending'}>
            {state === 'sending' ? 'Sending…' : 'Send message'} <ArrowRight />
          </button>
        </form>
      )}
      <a href="#/admin" className="admin-link"><LockKeyhole /> Admin</a>
    </section>
  )
}

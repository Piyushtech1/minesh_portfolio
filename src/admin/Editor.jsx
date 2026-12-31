import { useState } from 'react'
import { ArrowDown, ArrowUp, FileText, ImagePlus, Pencil, Plus, Save, Trash2, Upload, Video, X } from 'lucide-react'
import { mediaUrl } from '../api'

const formats = {
  image: { types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], label: 'PNG, JPEG, WebP or GIF', limit: 8 },
  pdf: { types: ['application/pdf'], label: 'PDF', limit: 8 },
  video: { types: ['video/mp4', 'video/webm'], label: 'MP4 or WebM', limit: 500 },
}
const blank = {
  project: { title: '', categories: [], image: '', gallery: [], video: '', videos: [], brief: '', deliverables: '', colors: ['#6931eb'] },
  service: { title: '', image: '', description: '', details: '' },
}

function createId(title, item, rows) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 90).replace(/^-|-$/g, '') || item
  let id = base
  for (let i = 2; rows.some(row => row.id === id); i++) id = base + '-' + i
  return id
}

export function Collection({ rows, item, onEdit, onSave, busy }) {
  function move(index, by) {
    const next = [...rows]
    const [record] = next.splice(index, 1)
    next.splice(index + by, 0, record)
    onSave(next, 'Order updated.')
  }

  function remove(row) {
    if (window.confirm('Permanently delete “' + row.title + '” from your portfolio?')) {
      onSave(rows.filter(entry => entry.id !== row.id), 'Deleted “' + row.title + '”.')
    }
  }

  if (!rows.length) return <div className="adm-panel adm-empty">
    <h2>No {item}s yet</h2>
    <p>Add your first {item} to display it on your portfolio.</p>
  </div>

  return <div className="adm-rows">
    {rows.map((row, index) => (
      <article className="adm-row adm-panel" key={row.id}>
        <img src={mediaUrl(row.image)} alt="" className={item === 'service' ? 'adm-contain' : ''} />
        <div className="adm-ellipsis">
          <h3 className="adm-ellipsis">{row.title}</h3>
          <p className="adm-ellipsis">{row.categories?.join(', ') || row.description}</p>
        </div>
        <div className="adm-actions">
          <button className="adm-icon" disabled={busy || !index} title="Move up"
            aria-label={'Move ' + row.title + ' up'} onClick={() => move(index, -1)}><ArrowUp /></button>
          <button className="adm-icon" disabled={busy || index === rows.length - 1} title="Move down"
            aria-label={'Move ' + row.title + ' down'} onClick={() => move(index, 1)}><ArrowDown /></button>
          <button className="adm-btn" disabled={busy} aria-label={'Edit ' + row.title}
            onClick={() => onEdit(index)}><Pencil /> Edit</button>
          <button className="adm-icon adm-danger" disabled={busy} title="Delete"
            aria-label={'Delete ' + row.title} onClick={() => remove(row)}><Trash2 /></button>
        </div>
      </article>
    ))}
  </div>
}

function UploadField({ label, value, onChange, run, request, kind = 'image' }) {
  const format = formats[kind]
  const [uploading, setUploading] = useState(false)
  const url = value && mediaUrl(value)
  function upload(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    run(async () => {
      if (!format.types.includes(file.type)) throw new Error('Please choose a ' + format.label + ' file.')
      if (!file.size || file.size > format.limit * 1024 * 1024) throw new Error('Choose a nonempty file of up to ' + format.limit + ' MB.')
      setUploading(true)
      try {
        const result = await request('upload', 'POST', file)
        onChange(result.url)
      } finally {
        setUploading(false)
      }
    }, 'Uploaded. Save changes to publish.')
  }

  return (
    <div className="adm-upload">
      <div className="adm-preview">
        {kind === 'pdf' ? <FileText /> : kind === 'video' ? <Video /> : url ? <img src={url} alt={label} /> : <ImagePlus />}
      </div>
      <div>
        <strong>{label}</strong>
        <p>{format.label} up to {format.limit} MB</p>
        <div className="adm-actions">
          <label className="adm-btn adm-file">
            <Upload /> {uploading ? 'Uploading…' : value ? 'Replace' : 'Upload'}
            <input type="file" accept={format.types.join(',')} onChange={upload}
              aria-label={(value ? 'Replace ' : 'Upload ') + label} />
          </label>
          {url && <a href={url} className="adm-link" target="_blank" rel="noreferrer">{kind === 'pdf' ? 'Download' : 'View'}</a>}
          {kind !== 'image' && url && <button type="button" className="adm-link adm-danger"
            onClick={() => onChange('')}>Remove</button>}
        </div>
      </div>
    </div>
  )
}

function ProjectGalleryEditor({ images, onChange, run, request }) {
  function move(index, direction) {
    const next = [...images]
    const [image] = next.splice(index, 1)
    next.splice(index + direction, 0, image)
    onChange(next)
  }
  return <section className="adm-wide adm-project-gallery">
    <h2>Project gallery</h2>
    <p>Extra images appear inside the project. The project list uses only the cover image.</p>
    <div className="adm-gallery-list">
      {images.map((image, index) => <div className="adm-gallery-item" key={image}>
        <img src={mediaUrl(image)} alt={'Gallery image ' + (index + 1)} />
        <div className="adm-actions">
          <button type="button" className="adm-icon" aria-label="Move image up" disabled={!index}
            onClick={() => move(index, -1)}><ArrowUp /></button>
          <button type="button" className="adm-icon" aria-label="Move image down" disabled={index === images.length - 1}
            onClick={() => move(index, 1)}><ArrowDown /></button>
          <button type="button" className="adm-icon adm-danger" aria-label="Remove gallery image"
            onClick={() => onChange(images.filter((_, i) => i !== index))}><Trash2 /></button>
        </div>
      </div>)}
    </div>
    {images.length < 30 && <UploadField label="Add gallery image" value="" run={run} request={request}
      onChange={url => { if (!images.includes(url)) onChange([...images, url]) }} />}
  </section>
}

function ProjectVideoEditor({ videos, details, onChange, onDetailChange, run, request }) {
  function move(index, direction) {
    const next = [...videos]
    const [video] = next.splice(index, 1)
    next.splice(index + direction, 0, video)
    onChange(next)
  }
  return <section className="adm-wide adm-project-gallery">
    <h2>Project videos</h2>
    <p>Choose portrait or landscape for each video and optionally upload a thumbnail. Videos can be up to 500 MB.</p>
    <div className="adm-project-video-editor-list">
      {videos.map((video, index) => {
        const detail = details.find(item => item.video === video) || { orientation: 'auto', thumbnail: '' }
        return <div className="adm-gallery-item" key={video}>
        <video className="adm-video" src={mediaUrl(video)} controls playsInline preload="none"
          aria-label={'Project video ' + (index + 1)} />
        <label className="adm-field">Video {index + 1} orientation
          <select value={detail.orientation} onChange={event => onDetailChange(video, { orientation: event.target.value })}>
            <option value="auto">Auto detect</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </label>
        <UploadField label={'Video ' + (index + 1) + ' thumbnail'} value={detail.thumbnail} run={run} request={request}
          onChange={thumbnail => onDetailChange(video, { thumbnail })} />
        {detail.thumbnail && <button type="button" className="adm-link adm-danger"
          onClick={() => onDetailChange(video, { thumbnail: '' })}>Remove thumbnail</button>}
        <div className="adm-actions">
          <button type="button" className="adm-icon" aria-label="Move video up" disabled={!index}
            onClick={() => move(index, -1)}><ArrowUp /></button>
          <button type="button" className="adm-icon" aria-label="Move video down" disabled={index === videos.length - 1}
            onClick={() => move(index, 1)}><ArrowDown /></button>
          <button type="button" className="adm-icon adm-danger" aria-label="Remove project video"
            onClick={() => onChange(videos.filter((_, i) => i !== index))}><Trash2 /></button>
        </div>
      </div>})}
    </div>
    {videos.length < 20 && <UploadField label="Add project video" kind="video" value="" run={run} request={request}
      onChange={url => { if (!videos.includes(url)) onChange([...videos, url]) }} />}
  </section>
}

function Palette({ colors, onChange }) {
  function update(index, value) {
    onChange(colors.map((color, i) => i === index ? value : color))
  }

  return <div className="adm-field adm-wide">
    Color palette
    <div className="adm-actions">
      {colors.map((color, index) => (
        <div key={index} className="adm-color">
          <input type="color" aria-label={'Color ' + (index + 1)}
            value={/^#[a-f0-9]{6}$/i.test(color) ? color : '#000000'} onChange={e => update(index, e.target.value)} />
          <input type="text" aria-label={'Hex code ' + (index + 1)} value={color}
            pattern="#[0-9a-fA-F]{6}" title="Use six hex digits like #6931eb" maxLength={7} required
            onChange={e => update(index, e.target.value)} />
          <button type="button" className="adm-icon" aria-label={'Remove color ' + (index + 1)}
            disabled={colors.length === 1} onClick={() => onChange(colors.filter((_, i) => i !== index))}><X /></button>
        </div>
      ))}
      {colors.length < 12 && <button type="button" className="adm-btn"
        onClick={() => onChange([...colors, '#6931eb'])}><Plus /> Add color</button>}
    </div>
  </div>
}

function splitList(value) {
  return [...new Set(value.split(',').map(part => part.trim()).filter(Boolean))]
}

const categoryKey = value => value.toLocaleLowerCase('en-US')

function CustomCategory({ onAdd, onCancel }) {
  const [name, setName] = useState('')
  function submit() {
    if (!name.trim()) return
    onAdd(name.trim())
    setName('')
  }
  return <div className="adm-actions adm-wide">
    <input className="adm-category-input" aria-label="Custom category name" placeholder="Category name"
      maxLength={80} value={name} onChange={event => setName(event.target.value)}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); submit() }
      }} />
    <button type="button" className="adm-btn" disabled={!name.trim()} onClick={submit}><Plus /> Add</button>
    {onCancel && <button type="button" className="adm-icon" aria-label="Cancel custom category" onClick={onCancel}><X /></button>}
  </div>
}

export function CategoryManager({ categories, projects, onSave, busy }) {
  function add(name) {
    if (categories.some(value => categoryKey(value) === categoryKey(name))) return
    onSave(projects, 'Category added.', { projectCategories: [...categories, name] })
  }
  function remove(name) {
    const count = projects.filter(project => project.categories.includes(name)).length
    if (!window.confirm('Remove “' + name + '” from the category list and ' + count + ' project(s)?')) return
    const next = projects.map(project => ({
      ...project, categories: project.categories.filter(value => value !== name),
    }))
    onSave(next, 'Category removed.', { projectCategories: categories.filter(value => value !== name) })
  }
  return <section className="adm-panel adm-category-manager">
    <h2>Project categories</h2>
    <p>Manage the categories available in project dropdowns. Removing one also removes it from all projects.</p>
    <fieldset disabled={busy} className="adm-category-controls">
      {categories.length > 0 && <div className="adm-actions">
        {categories.map(name => <span className="adm-category-chip" key={name}>{name}
          <button type="button" className="adm-icon" aria-label={'Remove category ' + name} onClick={() => remove(name)}><X /></button>
        </span>)}
      </div>}
      <CustomCategory onAdd={add} />
    </fieldset>
  </section>
}

function CategorySelect({ selected, categories, onChange }) {
  const [custom, setCustom] = useState(false)
  function add(name) {
    const existing = [...categories, ...selected].find(value => categoryKey(value) === categoryKey(name))
    if (!existing || !selected.includes(existing)) onChange([...selected, existing || name])
    setCustom(false)
  }
  return <div className="adm-field adm-wide">
    <label htmlFor="adm-category-select">Project categories</label>
    <select id="adm-category-select" value="" disabled={selected.length >= 20} onChange={event => {
      if (event.target.value === '__custom__') setCustom(true)
      else if (event.target.value) add(categories[Number(event.target.value)])
    }}>
      <option value="">Select a category</option>
      {categories.map((name, index) => !selected.includes(name) && <option key={name} value={String(index)}>{name}</option>)}
      <option value="__custom__">+ Custom category</option>
    </select>
    {custom && selected.length < 20 && <CustomCategory onAdd={add} onCancel={() => setCustom(false)} />}
    <div className="adm-actions">
      {selected.map((name, index) => <span className="adm-category-chip" key={name}>{name}
        <button type="button" className="adm-icon" aria-label={'Remove ' + name} onClick={() => onChange(selected.filter((_, i) => i !== index))}><X /></button>
      </span>)}
    </div>
    <small>The first selected category appears in the project title.</small>
  </div>
}

export function MediaCategoryManager({ kind, items, imageCategories, videoCategories, onSave, busy }) {
  const video = kind === 'video'
  const [format, setFormat] = useState('short')
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const categories = video ? videoCategories[format] : imageCategories
  function saveCategories(next, updated, message) {
    const extra = video
      ? { videoCategories: { ...videoCategories, [format]: next } }
      : { imageCategories: next }
    onSave(updated, message, extra)
  }
  function duplicate(value, except) {
    return categories.some(entry => entry !== except && categoryKey(entry) === categoryKey(value))
  }
  function add(value) {
    if (duplicate(value)) { setError('This category already exists.'); return }
    if (categories.length >= 200) { setError('The category limit has been reached.'); return }
    setError('')
    saveCategories([...categories, value], items, 'Category added.')
  }
  function rename() {
    const value = name.trim()
    if (!value) return
    if (duplicate(value, editing)) { setError('This category already exists.'); return }
    const updated = items.map(item => item.category === editing && (!video || item.format === format)
      ? { ...item, category: value } : item)
    saveCategories(categories.map(entry => entry === editing ? value : entry), updated, 'Category updated.')
    setEditing(null)
    setError('')
  }
  function remove(value) {
    if (!window.confirm('Delete “' + value + '”? Items will remain in the gallery without a category.')) return
    const updated = items.map(item => item.category === value && (!video || item.format === format)
      ? { ...item, category: '' } : item)
    saveCategories(categories.filter(entry => entry !== value), updated, 'Category deleted.')
    setEditing(null)
    setError('')
  }
  return <section className="adm-panel adm-category-manager">
    <h2>{video ? 'Video' : 'Image'} categories</h2>
    <p>{video ? 'Manage separate categories for each video format.' : 'Manage categories for the image gallery.'}</p>
    <fieldset disabled={busy} className="adm-category-controls">
      {video && <label className="adm-field">Video format
        <select value={format} onChange={event => { setFormat(event.target.value); setEditing(null); setError('') }}>
          <option value="short">Short form</option><option value="long">Long form</option>
        </select>
      </label>}
      <div className="adm-actions">
        {categories.map(value => editing === value
          ? <div className="adm-actions" key={value}>
              <input className="adm-category-input" aria-label="New category name" maxLength={80} value={name}
                onChange={event => setName(event.target.value)} onKeyDown={event => {
                  if (event.key === 'Enter') { event.preventDefault(); rename() }
                }} />
              <button type="button" className="adm-btn" disabled={!name.trim()} onClick={rename}><Save /> Save</button>
              <button type="button" className="adm-icon" aria-label="Cancel rename" onClick={() => { setEditing(null); setError('') }}><X /></button>
            </div>
          : <span className="adm-category-chip" key={value}>{value}
              <button type="button" className="adm-icon" aria-label={'Rename ' + value}
                onClick={() => { setEditing(value); setName(value); setError('') }}><Pencil /></button>
              <button type="button" className="adm-icon" aria-label={'Delete ' + value} onClick={() => remove(value)}><Trash2 /></button>
            </span>)}
      </div>
      <CustomCategory onAdd={add} />
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </section>
}

export function MediaEditor({ kind, content, index, imageCategories = [], videoCategories = { short: [], long: [] },
  onSave, onCancel, onDirty, busy, run, request }) {
  const video = kind === 'video'
  const [draft, setDraft] = useState(() => content[index] || {
    title: '', image: '', description: '', category: '', ...(video ? { video: '', format: 'short' } : {}),
  })
  const [custom, setCustom] = useState(false)
  const categories = video ? videoCategories[draft.format] : imageCategories
  function change(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }))
    onDirty()
  }
  function submit(event) {
    event.preventDefault()
    if (!draft.image || (video && !draft.video)) {
      run(() => { throw new Error(video ? 'Upload a thumbnail and video.' : 'Upload an image.') })
      return
    }
    const record = { ...draft, title: draft.title.trim(), description: draft.description.trim() }
    if (!record.title) return
    const next = [...content]
    if (index < 0) next.push({ ...record, id: createId(record.title, kind, content) })
    else next[index] = record
    const updated = record.category && !categories.includes(record.category) ? [...categories, record.category] : categories
    const extra = video ? { videoCategories: { ...videoCategories, [record.format]: updated } } : { imageCategories: updated }
    onSave(next, 'Saved “' + record.title + '”.', extra)
  }
  return <form onSubmit={submit}>
    <fieldset className="adm-editor" disabled={busy}>
      <section className="adm-panel adm-form-grid">
        <label className="adm-field adm-wide">Title
          <input required maxLength={160} value={draft.title} onChange={e => change('title', e.target.value)} />
        </label>
        <div className="adm-wide">
          <UploadField label={video ? 'Video thumbnail' : 'Image'} value={draft.image} run={run}
            request={request} onChange={value => change('image', value)} />
        </div>
        {video && <>
          <label className="adm-field adm-wide">Video format
            <select value={draft.format} onChange={e => {
              setDraft(previous => ({ ...previous, format: e.target.value, category: '' }))
              setCustom(false)
              onDirty()
            }}>
              <option value="short">Short form</option><option value="long">Long form</option>
            </select>
          </label>
          <div className="adm-wide">
            <UploadField label="Video file" kind="video" value={draft.video} run={run}
              request={request} onChange={value => change('video', value)} />
          </div>
          {draft.video && <video className="adm-wide adm-video" src={mediaUrl(draft.video)}
            poster={mediaUrl(draft.image)} controls playsInline preload="metadata" />}
        </>}
        <div className="adm-field adm-wide">
          <label htmlFor="media-category">Category</label>
          <select id="media-category" value={custom ? '__custom__' : !draft.category ? '-1'
            : categories.includes(draft.category) ? String(categories.indexOf(draft.category)) : '__new__'}
            onChange={event => {
              if (event.target.value === '__custom__') setCustom(true)
              else { setCustom(false); change('category', event.target.value === '-1' ? '' : categories[Number(event.target.value)]) }
            }}>
            <option value="-1">Uncategorized</option>
            {categories.map((value, i) => <option key={value} value={String(i)}>{value}</option>)}
            {draft.category && !categories.includes(draft.category) && <option value="__new__" disabled>{draft.category}</option>}
            <option value="__custom__">+ Custom category</option>
          </select>
          {custom && <CustomCategory onAdd={value => {
            const existing = categories.find(name => categoryKey(name) === categoryKey(value))
            change('category', existing || value)
            setCustom(false)
          }} onCancel={() => setCustom(false)} />}
        </div>
        <label className="adm-field adm-wide">Description
          <textarea maxLength={2000} rows={4} value={draft.description}
            onChange={e => change('description', e.target.value)} />
        </label>
      </section>
      <div className="adm-actions">
        <button className="adm-btn adm-primary"><Save /> Save changes</button>
        <button type="button" className="adm-btn" onClick={onCancel}>Cancel</button>
      </div>
    </fieldset>
  </form>
}

export function PagesEditor({ pages, onSave, onProfile, onDirty, busy, run, request }) {
  const [draft, setDraft] = useState(pages)

  function change(page, key, value) {
    setDraft(previous => ({ ...previous, [page]: { ...previous[page], [key]: value } }))
    onDirty()
  }

  function artwork(page, label) {
    return <div className="adm-wide">
      <UploadField label={label} value={draft[page].image} run={run} request={request}
        onChange={value => change(page, 'image', value)} />
    </div>
  }

  return (
    <form onSubmit={event => { event.preventDefault(); onSave(draft, 'Pages updated.') }}>
      <fieldset className="adm-editor" disabled={busy}>
        <section className="adm-panel adm-form-grid">
          <h2 className="adm-wide">Home &amp; About</h2>
          {artwork('home', 'Home artwork')}
          <p className="adm-wide">Edit your name, role, introduction, biography, portrait and CV in{' '}
            <button type="button" className="adm-link" onClick={onProfile}>Profile</button>.</p>
        </section>
        {['projects', 'services', 'contact'].map(page => (
          <section key={page} className="adm-panel adm-form-grid">
            <h2 className="adm-wide">{page[0].toUpperCase() + page.slice(1)}</h2>
            <label className="adm-field adm-wide">Heading
              <input required value={draft[page].title} maxLength={100} onChange={e => change(page, 'title', e.target.value)} />
            </label>
            <div className="adm-field adm-wide">
              <label htmlFor={'intro-' + page}>Introduction</label>
              <textarea id={'intro-' + page} rows={2} maxLength={500} required
                value={draft[page].intro} onChange={e => change(page, 'intro', e.target.value)} />
            </div>
            {page === 'contact' && artwork('contact', 'Contact artwork')}
          </section>
        ))}
        <div className="adm-actions">
          <button type="submit" className="adm-btn adm-primary"><Save /> Save changes</button>
          {busy && <span role="status">Working…</span>}
        </div>
      </fieldset>
    </form>
  )
}

export function Editor({ content, item, index, categories = [], onSave, onCancel, onDirty, busy, run, request }) {
  const [draft, setDraft] = useState(() => {
    const value = item ? (content[index] || blank[item]) : content
    if (item === 'project') return { ...value, videos: value.videos ?? (value.video ? [value.video] : []),
      videoDetails: value.videoDetails || [] }
    if (item) return value
    return { ...value, skills: value.skills.join(', ') }
  })

  function change(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }))
    onDirty()
  }

  function changeVideos(videos) {
    setDraft(previous => ({
      ...previous, videos, videoDetails: videos.map(video => previous.videoDetails.find(detail => detail.video === video)
        || { video, orientation: 'auto', thumbnail: '' }),
    }))
    onDirty()
  }

  function changeVideoDetail(video, patch) {
    setDraft(previous => ({
      ...previous,
      videoDetails: previous.videos.map(url => ({
        video: url, orientation: 'auto', thumbnail: '',
        ...previous.videoDetails.find(detail => detail.video === url), ...(url === video ? patch : {}),
      })),
    }))
    onDirty()
  }

  function field(key, label, maxLength, { rows, type = 'text', optional, wide, placeholder } = {}) {
    const attrs = {
      id: 'adm-' + key, value: draft[key], onChange: e => change(key, e.target.value), maxLength,
      required: !optional, placeholder,
    }
    return <div key={key} className={'adm-field' + (rows || wide ? ' adm-wide' : '')}>
      <label htmlFor={attrs.id}>{label} {optional && <small>(optional)</small>}</label>
      {rows ? <textarea rows={rows} {...attrs} /> : <input type={type} {...attrs}
        pattern={type === 'url' ? 'https://.+' : undefined} title={type === 'url' ? 'Use an https:// link' : undefined} />}
    </div>
  }

  function media(key, label, kind) {
    return <UploadField value={draft[key]} label={label} kind={kind} run={run} request={request}
      onChange={url => change(key, url)} />
  }

  function submit(event) {
    event.preventDefault()
    const record = Object.fromEntries(Object.entries(draft).map(([key, value]) =>
      [key, typeof value === 'string' ? value.trim() : value]))
    if (!item) {
      onSave({ ...record, skills: splitList(record.skills) }, 'Profile updated.')
      return
    }
    if (!record.image) {
      run(() => { throw new Error('Upload an image for this ' + item + '.') })
      return
    }
    if (item === 'project' && record.categories.length > 20) return
    if (item === 'project') record.video = record.videos[0] || ''
    const next = [...content]
    if (index < 0) next.push({ ...record, id: createId(record.title, item, content) })
    else next[index] = record
    onSave(next, 'Saved “' + record.title + '”.', item === 'project'
      ? { projectCategories: [...categories, ...record.categories.filter(name => !categories.includes(name))] } : {})
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="adm-editor">
        {!item ? <>
          <section className="adm-panel adm-form-grid">
            <h2 className="adm-wide">About you</h2>
            {field('name', 'Display name', 100)}
            {field('role', 'Job title', 100)}
            {field('tagline', 'Home introduction', 500, { rows: 2 })}
            {field('bio', 'Biography', 3000, { rows: 4 })}
            {field('skills', 'Skills, separated by commas', 2460, { wide: true })}
          </section>
          <section className="adm-panel adm-form-grid">
            <h2 className="adm-wide">Portrait & CV</h2>
            {media('portrait', 'Portrait')}
            {media('cv', 'CV', 'pdf')}
            {!draft.cv && <p className="adm-wide">Your profile is used to generate a CV until you upload one.</p>}
          </section>
          <section className="adm-panel adm-form-grid">
            <h2 className="adm-wide">Contact details</h2>
            {field('email', 'Email', 254, { optional: true, type: 'email' })}
            {['Instagram', 'Behance', 'LinkedIn'].map(label =>
              field(label.toLowerCase(), label, 1000, { optional: true, type: 'url', placeholder: 'https://' }))}
          </section>
        </> : (
          <section className="adm-panel adm-form-grid">
            <div className="adm-wide">{media('image', item === 'project' ? 'Cover image' : 'Service image')}</div>
            {field('title', 'Title', 160, { wide: true })}
            {item === 'project' ? <>
              <CategorySelect selected={draft.categories} categories={categories} onChange={value => change('categories', value)} />
              <ProjectGalleryEditor images={draft.gallery || []} onChange={value => change('gallery', value)}
                run={run} request={request} />
              <ProjectVideoEditor videos={draft.videos} details={draft.videoDetails} onChange={changeVideos}
                onDetailChange={changeVideoDetail}
                run={run} request={request} />
              {field('brief', 'Project brief', 5000, { rows: 4 })}
              {field('deliverables', 'Deliverables', 5000, { rows: 3 })}
              <Palette colors={draft.colors} onChange={colors => change('colors', colors)} />
            </> : <>
              {field('description', 'Short description', 1000, { rows: 3 })}
              {field('details', 'Service details', 5000, { rows: 5 })}
            </>}
          </section>
        )}
        <div className="adm-actions">
          <button type="submit" className="adm-btn adm-primary"><Save /> Save changes</button>
          {item && <button type="button" className="adm-btn" onClick={onCancel}>Cancel</button>}
          {busy && <span role="status">Working…</span>}
        </div>
      </fieldset>
    </form>
  )
}

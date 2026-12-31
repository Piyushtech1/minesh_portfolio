import { httpError } from './errors.js'
import { mediaType } from './media.js'

export { httpError }

function field(value, label, limit, optional = false) {
  if (typeof value !== 'string' || (!optional && !value.trim())) {
    throw httpError(400, `${label} is required.`)
  }
  if (value.trim().length > limit) {
    throw httpError(400, `${label} must be ${limit} characters or fewer.`)
  }
  return value.trim()
}

function email(value, optional = false) {
  const address = field(value, 'Email', 254, optional)
  if (address && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    throw httpError(400, 'Enter a valid email address.')
  }
  return address
}

export function parseMessage(body) {
  return {
    name: field(body?.name, 'Name', 100),
    email: email(body?.email),
    message: field(body?.message, 'Message', 5000),
  }
}

function social(value, label) {
  const link = field(value, label, 1000, true)
  if (!link) return ''
  const url = URL.parse(link)
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw httpError(400, `Use an HTTPS link for ${label}.`)
  }
  return url.href
}

function media(value, type = 'image/') {
  if (type !== 'image/' && value === '') return ''
  const path = field(value, 'Media path', 500)
  const match = path.match(/^\/(images|uploads)\/([^/]+)$/)
  if (!match || !mediaType(match[1], match[2])?.startsWith(type)) {
    throw httpError(400, 'Choose an uploaded file of the correct type.')
  }
  return path
}

function list(values, label, min, max, parse) {
  if (!Array.isArray(values) || values.length < min || values.length > max) {
    throw httpError(400, `${label} must have between ${min} and ${max} items.`)
  }
  return values.map(parse)
}

function entries(values, label, max, parseDetails) {
  const ids = new Set()
  return list(values, label, 0, max, item => {
    const id = field(item?.id, 'ID', 100)
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || ids.has(id)) {
      throw httpError(400, `${label} must have unique, lowercase URL slugs.`)
    }
    ids.add(id)
    return { id, title: field(item.title, 'Title', 160), image: media(item.image), ...parseDetails(item) }
  })
}

export function parsePortfolio(body) {
  const profile = body?.profile
  const pages = body?.pages
  const pageText = page => ({
    title: field(page?.title, 'Page title', 100),
    intro: field(page?.intro, 'Page introduction', 500),
  })
  const parsed = {
    pages: {
      home: { image: media(pages?.home?.image) },
      projects: pageText(pages?.projects),
      services: pageText(pages?.services),
      contact: { ...pageText(pages?.contact), image: media(pages.contact.image) },
    },
    profile: {
      name: field(profile?.name, 'Name', 100),
      role: field(profile.role, 'Role', 100),
      tagline: field(profile.tagline, 'Tagline', 500),
      bio: field(profile.bio, 'Bio', 3000),
      skills: list(profile.skills, 'Skills', 1, 30, value => field(value, 'Skill', 80)),
      portrait: media(profile.portrait),
      cv: media(profile.cv, 'application/pdf'),
      email: email(profile.email, true),
      instagram: social(profile.instagram, 'Instagram'),
      behance: social(profile.behance, 'Behance'),
      linkedin: social(profile.linkedin, 'LinkedIn'),
    },
    projects: entries(body.projects, 'Projects', 100, project => {
      const legacyVideo = project.video ? [project.video] : []
      const videos = [...new Set(list(project.videos ?? legacyVideo, 'Project videos', 0, 20, value => {
        const path = media(value, 'video/')
        if (!path) throw httpError(400, 'Choose a video file.')
        return path
      }))]
      const details = list(project.videoDetails ?? [], 'Video details', 0, 20, detail => {
        if (!videos.includes(detail?.video)) throw httpError(400, 'Video details must match a project video.')
        if (!['auto', 'portrait', 'landscape'].includes(detail.orientation)) {
          throw httpError(400, 'Choose a video orientation.')
        }
        return { video: detail.video, orientation: detail.orientation,
          thumbnail: detail.thumbnail ? media(detail.thumbnail) : '' }
      })
      return {
        video: videos[0] || '',
        videos,
        videoDetails: videos.map(video => details.find(detail => detail.video === video)
          || { video, orientation: 'auto', thumbnail: '' }),
        gallery: [...new Set(list(project.gallery ?? [], 'Project gallery', 0, 30, value => media(value)))],
        categories: list(project.categories, 'Categories', 0, 20, value => field(value, 'Category', 80)),
        brief: field(project.brief, 'Brief', 5000),
        deliverables: field(project.deliverables, 'Deliverables', 5000),
        colors: list(project.colors, 'Colors', 1, 12, color => {
          if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) {
            throw httpError(400, 'Enter a six-digit hex color, e.g. #5622ff.')
          }
          return color
        }),
      }
    }),
    images: entries(body.images ?? [], 'Images', 200, item => ({
      category: field(item.category ?? '', 'Category', 80, true),
      description: field(item.description, 'Description', 2000, true),
    })),
    videos: entries(body.videos ?? [], 'Videos', 200, item => {
      if (!['short', 'long'].includes(item.format)) throw httpError(400, 'Choose short or long video.')
      const video = media(item.video, 'video/')
      if (!video) throw httpError(400, 'Upload a video.')
      return { video, format: item.format, category: field(item.category ?? '', 'Category', 80, true),
        description: field(item.description, 'Description', 2000, true) }
    }),
    services: entries(body.services, 'Services', 40, service => ({
      description: field(service.description, 'Description', 1000),
      details: field(service.details, 'Details', 5000),
    })),
  }
  const names = new Map()
  const add = name => {
    const key = name.toLocaleLowerCase('en-US')
    if (!names.has(key)) names.set(key, name)
    return names.get(key)
  }
  list(body.projectCategories ?? [], 'Project categories', 0, 200, value => field(value, 'Category', 80)).forEach(add)
  parsed.projects = parsed.projects.map(project => ({
    ...project, categories: [...new Set(project.categories.map(add))],
  }))
  if (names.size > 200) throw httpError(400, 'Use at most 200 project categories.')
  function mediaCategories(values, items) {
    const categories = new Map()
    function register(name) {
      if (!name) return ''
      const key = name.toLocaleLowerCase('en-US')
      if (!categories.has(key)) categories.set(key, name)
      return categories.get(key)
    }
    list(values ?? [], 'Media categories', 0, 200, value => field(value, 'Category', 80)).forEach(register)
    items.forEach(item => { item.category = register(item.category) })
    if (categories.size > 200) throw httpError(400, 'Use at most 200 categories per gallery.')
    return [...categories.values()]
  }
  const imageCategories = mediaCategories(body.imageCategories, parsed.images)
  const videoCategories = Object.fromEntries(['short', 'long'].map(format => [
    format, mediaCategories(body.videoCategories?.[format], parsed.videos.filter(item => item.format === format)),
  ]))
  return { ...parsed, projectCategories: [...names.values()], imageCategories, videoCategories }
}


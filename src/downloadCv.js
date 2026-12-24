import { PDFDocument, PDFString, PageSizes, StandardFonts, rgb } from 'pdf-lib'

function color(hex) {
  return rgb(...hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255))
}

const ink = '#171022'
const purple = '#5923cf'
const muted = '#4a4258'

// Use a single A4 page with a bounded selection of the published work.
export async function downloadCv({ profile, projects = [], services = [] }) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage(PageSizes.A4)
  const { width, height } = page.getSize()
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const supported = new Set(regular.getCharacterSet())
  const name = profile.name.trim()
  pdf.setTitle(`${name} - ${profile.role}`)
  pdf.setAuthor(name)

  // Most lines stay selectable. For scripts outside Helvetica's character set,
  // let the browser shape the text with its own fallback fonts.
  async function text(value, x, top, maxWidth, size, { strong = false, fill = ink, lines = 1 } = {}) {
    const copy = value.trim().replace(/\s+/g, ' ').normalize()
    if (!copy) return
    const font = strong ? bold : regular
    const useCanvas = [...copy].some(char => !supported.has(char.codePointAt(0)))
    let canvas, ctx
    if (useCanvas) {
      canvas = document.createElement('canvas')
      canvas.width = Math.ceil(maxWidth * 3)
      canvas.height = Math.ceil(size * 5)
      ctx = canvas.getContext('2d')
      ctx.scale(3, 3)
      ctx.fillStyle = fill
      ctx.font = `${strong ? 'bold ' : ''}${size}px Arial, sans-serif`
    }
    const measure = line => ctx ? ctx.measureText(line).width : font.widthOfTextAtSize(line, size)
    const words = copy.split(' ')
    let cursor = 0
    for (let row = 0; row < lines && cursor < words.length; row++) {
      let line = words[cursor++]
      while (cursor < words.length && measure(line + ' ' + words[cursor]) <= maxWidth) {
        line += ' ' + words[cursor++]
      }
      if (measure(line) > maxWidth || (row === lines - 1 && cursor < words.length)) {
        const chars = [...line]
        let low = 0, high = chars.length
        while (low < high) {
          const mid = Math.ceil((low + high) / 2)
          if (measure(chars.slice(0, mid).join('') + '…') <= maxWidth) low = mid
          else high = mid - 1
        }
        line = chars.slice(0, low).join('').trimEnd() + '…'
      }

      const y = height - top - row * size * 1.4
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.fillText(line, 0, size * 1.2)
        const image = await pdf.embedPng(canvas.toDataURL())
        page.drawImage(image, { x, y: y + size * 1.2 - canvas.height / 3, width: canvas.width / 3, height: canvas.height / 3 })
      } else {
        page.drawText(line, { x, y, size, font, color: color(fill) })
      }
    }
  }

  const label = (value, x, top) => text(value, x, top, 200, 10, { strong: true, fill: purple })
  const left = 42
  const main = 232
  const right = width - left
  const column = right - main
  page.drawRectangle({ x: 0, y: height - 188, width, height: 188, color: color('#eee6ff') })
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI * i / 4
    const point = r => ({ x: right - 55 + r * Math.cos(angle), y: height - 94 + r * Math.sin(angle) })
    page.drawLine({ start: point(-55), end: point(55), thickness: 23, color: color(purple) })
  }
  await label('CURRICULUM VITAE', left, 44)
  const latin = [...name].every(char => supported.has(char.codePointAt(0)))
  const nameWidth = latin ? bold.widthOfTextAtSize(name, 1) : name.length * 0.75
  const nameSize = Math.max(22, Math.min(62, 374 / nameWidth))
  await text(name, left - 2, 113, 378, nameSize, { strong: true })
  await text(profile.role, left, 150, 378, 20)

  await label('SKILLS', left, 237)
  const skills = profile.skills.slice(0, 11)
  for (const [index, skill] of skills.entries()) {
    await text(skill, left, 265 + index * 23, 157, 11.5)
  }

  const contacts = [
    ['Email', profile.email],
    ['Instagram', profile.instagram],
    ['Behance', profile.behance],
    ['LinkedIn', profile.linkedin],
  ].filter(([, value]) => value?.trim())
  let top = 297 + skills.length * 23
  if (contacts.length) {
    await label('CONTACT', left, top)
    for (const [title, value] of contacts) {
      const url = title === 'Email' ? 'mailto:' + value : value
      await text(title, left, top + 27, 157, 10.5, { strong: true })
      await text(value.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, ''), left, top + 43, 157, 10, { fill: muted })
      page.node.addAnnot(pdf.context.register(pdf.context.obj({
        Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
        Rect: [left, height - top - 48, left + 157, height - top - 16],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(url.replace(/[\\()]/g, '\\$&')) },
      })))
      top += 59
    }
  } else if (projects.length && services.length) {
    await label('SERVICES', left, top)
    for (const service of services.slice(0, Math.min(3, Math.floor((800 - top) / 100)))) {
      await text(service.title, left, top + 29, 157, 12, { strong: true })
      await text(service.description, left, top + 48, 157, 10.5, { lines: 4, fill: muted })
      top += 104
    }
  }

  await label('PROFILE', main, 237)
  await text(profile.bio || profile.tagline, main, 265, column, 11.5, { lines: 5, fill: muted })
  const selected = projects.length ? projects : services
  if (selected.length) await label(projects.length ? 'SELECTED WORK' : 'SERVICES', main, 375)
  for (const [index, item] of selected.slice(0, 3).entries()) {
    const top = 416 + index * 135
    const colors = item.colors?.slice(0, 5) || []
    const titleWidth = column - colors.length * 17
    await text(item.title, main, top, titleWidth, 19, { strong: true })
    colors.forEach((hex, i) => {
      page.drawCircle({
        x: right - 6 - 16 * (colors.length - 1 - i), y: height - top + 7,
        size: 6, color: color(hex), borderColor: color('#ece8ef'), borderWidth: 0.4,
      })
    })
    if (item.categories) await text(item.categories.join('  /  '), main, top + 19, column, 10, { fill: purple })
    await text(item.brief || item.description, main, top + (item.categories ? 41 : 24), column, 11, { lines: 4, fill: muted })
  }

  const file = new Blob([await pdf.save()], { type: 'application/pdf' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name.replace(/[^\p{L}\p{N}]+/gu, '-') + '-CV.pdf'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Maximize2 } from 'lucide-react'
import { mediaUrl } from './api'

export function ProjectImageArc({ images, title, onOpen }) {
  const stage = useRef(null)
  const touchStart = useRef(null)
  const [position, setPosition] = useState(0)
  const count = images.length
  const indexAt = value => ((value % count) + count) % count
  const current = indexAt(position)
  const reach = Math.min(2, Math.max(1, Math.floor(count / 2)))
  const offsets = Array.from({ length: reach * 2 + 1 }, (_, index) => index - reach)

  useEffect(() => {
    const element = stage.current
    let distance = 0
    let lastStep = 0
    let lastEvent = 0
    function rotate(event) {
      const now = performance.now()
      if (now - lastEvent > 180) distance = 0
      lastEvent = now
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      distance += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1)
      if (Math.abs(distance) >= 45 && now - lastStep > 260) {
        const direction = Math.sign(distance)
        setPosition(value => value + direction)
        distance = 0
        lastStep = now
      }
    }
    element.addEventListener('wheel', rotate, { passive: true })
    return () => element.removeEventListener('wheel', rotate)
  }, [])

  function select(index) {
    let distance = (index - current + count) % count
    if (distance > count / 2) distance -= count
    setPosition(value => value + distance)
  }

  return <section className="project-gallery" aria-label="Project gallery">
    <h2>Project gallery</h2>
    <div className="image-arc" role="region" aria-roledescription="carousel" aria-label={title + ' image gallery'}
      tabIndex={0} onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          setPosition(value => value + (event.key === 'ArrowRight' ? 1 : -1))
        }
      }}>
      <div className="image-arc-stage" ref={stage}
        onTouchStart={event => { touchStart.current = event.touches[0].clientX }}
        onTouchEnd={event => {
          if (touchStart.current === null) return
          const distance = event.changedTouches[0].clientX - touchStart.current
          if (Math.abs(distance) > 45) setPosition(value => value + (distance < 0 ? 1 : -1))
          touchStart.current = null
        }}>
        {offsets.map(offset => {
          const slot = position + offset
          const index = indexAt(slot)
          const angle = offset * 27 * Math.PI / 180
          return <button key={slot} className={'image-arc-card' + (offset === 0 ? ' is-active' : '')}
            style={{ '--arc-x': 50 + Math.sin(angle) * 49 + '%', '--arc-y': 39 + (1 - Math.cos(angle)) * 90 + '%',
              '--arc-rotation': offset * 17.5 + 'deg', '--arc-scale': 1 - Math.abs(offset) * .09,
              '--arc-layer': 5 - Math.abs(offset) }}
            aria-label={offset === 0 ? 'Open image ' + (index + 1) + ' full-screen' : 'Center image ' + (index + 1)}
            onClick={() => offset === 0 ? onOpen(index) : setPosition(slot)}>
            <img src={mediaUrl(images[index])} alt={title + ' — image ' + (index + 1)} loading="lazy" />
            {offset === 0 && <span className="image-arc-expand" aria-hidden="true"><Maximize2 /></span>}
          </button>
        })}
      </div>
      <div className="image-arc-nav">
        <button className="circle" aria-label="Previous image" onClick={() => setPosition(value => value - 1)}><ArrowLeft /></button>
        <div className="portrait-dots">
          {images.map((image, index) => <button className="portrait-dot" key={image}
            aria-label={'Go to image ' + (index + 1)} aria-current={index === current ? 'true' : undefined}
            onClick={() => select(index)} />)}
        </div>
        <span aria-live="polite">{current + 1} / {count}</span>
        <button className="circle" aria-label="Next image" onClick={() => setPosition(value => value + 1)}><ArrowRight /></button>
      </div>
    </div>
  </section>
}

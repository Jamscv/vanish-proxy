(function () {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function initReveal () {
    const els = document.querySelectorAll('.reveal, .reveal-stagger > *')
    if (!els.length) return
    if (reduced) {
      els.forEach(el => el.classList.add('is-visible'))
      return
    }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible')
          io.unobserve(e.target)
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    els.forEach(el => io.observe(el))
  }

  function initNavScroll () {
    const nav = document.querySelector('.nav')
    if (!nav) return
    const onScroll = () => nav.classList.toggle('nav-scrolled', window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
  }

  function initRipple () {
    if (reduced) return
    document.addEventListener('click', e => {
      const btn = e.target.closest('.btn-ripple')
      if (!btn) return
      const rect = btn.getBoundingClientRect()
      const ripple = document.createElement('span')
      ripple.className = 'btn-ripple-wave'
      const size = Math.max(rect.width, rect.height)
      ripple.style.width = ripple.style.height = `${size}px`
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`
      btn.appendChild(ripple)
      ripple.addEventListener('animationend', () => ripple.remove())
    })
  }

  function initCursorGlow () {
    if (reduced || window.innerWidth < 900) return
    const glow = document.createElement('div')
    glow.className = 'cursor-glow'
    document.body.appendChild(glow)
    let x = 0; let y = 0; let tx = 0; let ty = 0
    window.addEventListener('mousemove', e => { tx = e.clientX; ty = e.clientY }, { passive: true })
    function tick () {
      x += (tx - x) * 0.12
      y += (ty - y) * 0.12
      glow.style.transform = `translate(${x - 200}px, ${y - 200}px)`
      requestAnimationFrame(tick)
    }
    tick()
  }

  function initPageLoad () {
    document.body.classList.add('page-ready')
  }

  window.Motion = {
    init () {
      initPageLoad()
      initReveal()
      initNavScroll()
      initRipple()
      initCursorGlow()
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.Motion.init())
  } else {
    window.Motion.init()
  }
})()
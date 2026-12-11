import { money } from './finance.js'
export const istDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })
const localTime = iso => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true }) + ' IST'

export function recentLoads(records, node, t, reviewForm) {
  const list = node('section')
  list.className = 'load-list'
  if (reviewForm) list.setAttribute('aria-label', t('ಲೋಡ್ ದಾಖಲೆ','Load register'))
  else list.append(node('h2', t('ಇತ್ತೀಚಿನ ಲೋಡ್‌ಗಳು','Recent loads')))
  if (!records.length) list.append(node('p', t('ಇನ್ನೂ ಲೋಡ್‌ಗಳಿಲ್ಲ.','No loads yet.')))
  const today = istDay.format(new Date())
  for (const load of records) {
    const details = node('article')
    details.className = 'load-record'
    details.dataset.loadId = load.id
    if (reviewForm) {
      details.dataset.reviewStatus = load.load_day === today
        ? (load.reviewed ? 'reviewed' : 'pending')
        : 'past'
    }
    const evidence = node('div')
    evidence.className = 'load-evidence'
    const heading = node('div')
    heading.className = 'load-heading'
    heading.append(node('h3', '#' + load.id + ' · ' + load.tractor),
      node('p', t('ಚಾಲಕ','Driver') + ' · ' + load.driver))
    details.append(heading)
    evidence.append(node('p', t('ಫೋಟೋ ತೆಗೆದ ಸಮಯ','Captured') + ' · ' + localTime(load.captured_at)))
    const img = node('img')
    img.loading = 'lazy'
    img.alt = t('ಮುದ್ರಿತ ಲೋಡ್ ಫೋಟೋ','Stamped load photo')
    img.src = '/api/loads/' + load.id + '/photo'
    const audio = node('audio')
    audio.controls = true
    audio.preload = 'none'
    audio.src = '/api/loads/' + load.id + '/audio'
    const photoStamp = node('figure')
    photoStamp.className = 'load-photo'
    const photoAddress = node('figcaption')
    photoAddress.hidden = true
    const stampText = node('div')
    photoAddress.append(stampText)
    img.addEventListener('load', () => {
      const stampHeight = Math.max(14, Math.round(img.naturalWidth / 37)) * 3.5
      photoAddress.style.minHeight = Math.min(100, stampHeight / img.naturalHeight * 100) + '%'
    })
    photoStamp.append(img, photoAddress)
    evidence.append(photoStamp, loadLocation(load, node, t, photoAddress, stampText),
      node('p', t('ಸ್ವೀಕರಿಸಿದ ಸಮಯ','Received') + ' · ' + localTime(load.received_at)), audio)
    if (Object.hasOwn(load, 'driver_pay')) {
      const pay = node('div')
      pay.className = 'load-driver-pay'
      evidence.append(pay)
    }
    if (load.customer_payment) {
      const payment = node('section')
      payment.className = 'load-customer-payment'
      evidence.append(payment)
    }
    details.append(evidence)
    if (!reviewForm) updateDriverLoad(details, load, node, t)
    if (reviewForm) {
      const work = reviewForm(load)
      work.className = 'load-work'
      details.append(work)
    }
    list.append(details)
  }
  return list
}

export function updateDriverLoad(card, load, node, t) {
  card.querySelector('.load-heading h3').textContent = '#' + load.id + ' · ' + load.tractor
  card.querySelector('.load-heading p').textContent = t('ಚಾಲಕ','Driver') + ' · ' + load.driver
  const customer = card.querySelector('.load-customer-payment')
  if (customer) renderCustomerPayment(customer, load.customer_payment, node, t)
  const pay = card.querySelector('.load-driver-pay')
  if (!pay) return
  pay.replaceChildren(node('p', load.driver_pay === null ? t('ಮೊತ್ತ ನಿಗದಿಯಾಗಿಲ್ಲ','Pay not set') :
    t('ಈ ಲೋಡ್‌ಗೆ ನಿಗದಿತ ಮೊತ್ತ','Agreed pay for this load') + ' · ' + money(load.driver_pay)),
    node('p', t('ಪಾವತಿಸಿದ್ದು','Paid') + ' · ' + money(load.driver_paid)))
  if (load.driver_pay !== null) {
    pay.append(node('p', t('ಬಾಕಿ','Outstanding') + ' · ' + money(Math.max(0, load.driver_pay - load.driver_paid))))
  }
}

function renderCustomerPayment(panel, payment, node, t) {
  let status = 'unpaid'
  if (payment.settled) status = 'settled'
  else if (payment.charge === null) status = 'unset'
  else if (payment.overpayment > 0) status = 'overpaid'
  else if (payment.outstanding === 0) status = 'paid'
  else if (payment.received > 0) status = 'partial'
  const labels = {
    unpaid: t('ಪಾವತಿ ಬಾಕಿ','Unpaid'),
    settled: t('ಇತ್ಯರ್ಥವಾಗಿದೆ','Settled'),
    unset: t('ಮೊತ್ತ ನಿಗದಿಯಾಗಿಲ್ಲ','Charge not set'),
    overpaid: t('ಹೆಚ್ಚುವರಿ ಪಾವತಿ','Overpaid'),
    paid: t('ಪೂರ್ಣವಾಗಿ ಪಾವತಿಸಲಾಗಿದೆ','Paid in full'),
    partial: t('ಭಾಗಶಃ ಪಾವತಿ','Part paid')
  }

  panel.dataset.paymentStatus = status
  panel.replaceChildren(node('h4', t('ಗ್ರಾಹಕರ ಪಾವತಿ','Customer payment')), node('p', labels[status]))
  if (payment.charge !== null) panel.append(node('p', t('ಒಪ್ಪಿದ ಮೊತ್ತ','Agreed charge') + ' · ' + money(payment.charge)))
  panel.append(node('p', t('ಗ್ರಾಹಕರು ಪಾವತಿಸಿದ್ದು','Customer paid') + ' · ' + money(payment.received)))
  if (payment.outstanding !== null) {
    panel.append(node('p', t('ಗ್ರಾಹಕರ ಬಾಕಿ','Customer balance due') + ' · ' + money(payment.outstanding)))
  }
  if (payment.settled) {
    panel.append(node('p', t('ಅಂತಿಮ ಮೊತ್ತ','Final settled amount') + ' · ' + money(payment.final_charge)))
  }
}

function loadLocation(load, node, t, photoAddress, stampText) {
  if (load.latitude == null || load.longitude == null) {
    return node('p', t('ಸ್ಥಳ ಲಭ್ಯವಿಲ್ಲ','Location unavailable'))
  }
  const location = node('div')
  const coordinates = load.latitude + ', ' + load.longitude
  const map = node('a', t('ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ','Open in Google Maps'))
  map.href = 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: '1', query: coordinates })
  map.target = '_blank'
  map.rel = 'noopener noreferrer'
  const unavailable = t('ವಿಳಾಸ ಲಭ್ಯವಿಲ್ಲ','Address unavailable')
  const address = node('p', t('ವಿಳಾಸ ಹುಡುಕಲಾಗುತ್ತಿದೆ…','Looking up address…'))
  location.append(address, map)
  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return
    observer.disconnect()
    address.textContent = unavailable
    try {
      const response = await fetch('/api/loads/' + load.id + '/address')
      if (!response.ok) return
      const result = await response.json()
      if (!result.address) return
      address.textContent = result.address
      stampText.replaceChildren(node('div', localTime(load.captured_at)),
        node('div', load.latitude.toFixed(6) + ', ' + load.longitude.toFixed(6) + ' ±' + Math.round(load.accuracy) + ' m'),
        node('div', result.address))
      address.hidden = true
      photoAddress.hidden = false
      showMapCredit(node)
    } catch {
      // Keep the map link usable when lookup fails.
    }
  })
  observer.observe(location)
  return location
}

function showMapCredit(node) {
  if (document.querySelector('.map-attribution')) return
  const credit = node('footer')
  credit.className = 'map-attribution'
  const geoapify = node('a', 'Geoapify')
  geoapify.href = 'https://www.geoapify.com/'
  const osm = node('a', '© OpenStreetMap contributors')
  osm.href = 'https://www.openstreetmap.org/copyright'
  credit.append(geoapify, ' · ', osm)
  document.querySelector('main').after(credit)
}

export function capturePanel(tractor, node, t, onSaved) {
  const panel = node('section')
  const status = node('p')
  status.setAttribute('role','status')
  const controls = node('div')
  panel.append(controls, status)
  let stream, canvas, photo, gps, captured, audio, playback, recorder, timer
  const key = crypto.randomUUID()
  function stopTracks() { stream?.getTracks().forEach(track => track.stop()); stream = null }
  function cleanup() {
    clearTimeout(timer)
    if (recorder?.state === 'recording') recorder.stop()
    stopTracks()
    if (playback) URL.revokeObjectURL(playback)
  }
  window.addEventListener('pagehide', cleanup, { once: true })
  function button(label, fn) {
    const el = node('button', label)
    el.onclick = async () => {
      el.disabled = true
      status.textContent = ''
      try { await fn() } catch (e) { status.textContent = e.message } finally { el.disabled = false }
    }
    return el
  }
  async function take() {
    if (!tractor.value) { tractor.reportValidity(); return }
    const video = node('video')
    video.muted = true
    video.playsInline = true
    tractor.disabled = true
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      video.srcObject = stream
      await video.play()
    } catch (error) {
      stopTracks()
      tractor.disabled = false
      throw error
    }
    controls.replaceChildren(video, button(t('ಫೋಟೋ ತೆಗೆಯಿರಿ','Take photo'), async () => {
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
      canvas = node('canvas')
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      captured = new Date().toISOString()
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
      stopTracks()
      await locate()
    }))
  }
  async function locate() {
    controls.replaceChildren(canvas)
    status.textContent = t('ಸ್ಥಳ ಪಡೆಯಲಾಗುತ್ತಿದೆ…','Getting location…')
    let reason = ''
    gps = null
    if (!window.isSecureContext || !navigator.geolocation) {
      reason = t('ಸ್ಥಳ ಪಡೆಯಲು HTTPS ಅಥವಾ localhost ಬಳಸಿ.', 'Location is unavailable in this browser. Open the HTTPS site or localhost.')
    } else {
      try {
        gps = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
          p => resolve(p.coords), reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }))
      } catch (error) {
        const reasons = {
          1: t('ಈ ತಾಣಕ್ಕೆ ಸ್ಥಳ ಅನುಮತಿ ನೀಡಿ ಮತ್ತು ಸಾಧನದ ಸ್ಥಳ ಸೇವೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.', 'Location access was denied. Allow location for this site and check device Location Services.'),
          2: t('ಸಾಧನಕ್ಕೆ ಸ್ಥಳ ಸಿಗಲಿಲ್ಲ. ಸ್ಥಳ ಸೇವೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.', 'Your device could not determine its location. Check Location Services and retry.'),
          3: t('ಸ್ಥಳ ಪಡೆಯಲು ಸಮಯ ಮೀರಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.', 'The location request timed out. Retry location.')
        }
        reason = reasons[error.code] || t('ಸ್ಥಳ ಪಡೆಯಲಾಗಲಿಲ್ಲ.', 'The browser could not obtain a location.')
      }
    }
    const stamped = node('canvas')
    stamped.width = canvas.width
    stamped.height = canvas.height
    const ctx = stamped.getContext('2d')
    ctx.drawImage(canvas, 0, 0)
    const font = Math.max(14, Math.round(canvas.width / 37))
    ctx.fillStyle = 'rgba(0,0,0,.82)'
    ctx.fillRect(0, canvas.height - font * 3.5, canvas.width, font * 3.5)
    ctx.font = font + 'px sans-serif'
    ctx.fillStyle = 'white'
    ctx.fillText(localTime(captured), font / 2, canvas.height - font * 2, canvas.width - font)
    const label = gps ? gps.latitude.toFixed(6) + ', ' + gps.longitude.toFixed(6) + ' ±' + Math.round(gps.accuracy) + ' m' : 'Location unavailable'
    ctx.fillText(label, font / 2, canvas.height - font / 2, canvas.width - font)
    for (const quality of [.78,.55,.32]) {
      photo = await new Promise(resolve => stamped.toBlob(resolve, 'image/jpeg', quality))
      if (photo && photo.size <= 500000) break
    }
    controls.replaceChildren(stamped)
    status.textContent = reason || label
    controls.append(button(t('ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ','Retake photo'), take))
    if (!gps) controls.append(button(t('ಸ್ಥಳಕ್ಕಾಗಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ','Retry location'), locate))
    if (photo && photo.size <= 500000) controls.append(button(t('ಫೋಟೋ ಖಚಿತಪಡಿಸಿ','Confirm photo'), voice))
    else status.textContent = t('ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ.','Photo too large. Retake the photo.')
  }
  function voice() {
    controls.replaceChildren(node('p', t('ಲೋಡ್ ಕೇಳಿದವರ ಹೆಸರು, ಸಾಮಗ್ರಿ ಮತ್ತು ಗೊತ್ತಿದ್ದರೆ ಪ್ರಮಾಣವನ್ನು ತಿಳಿಸಿ.',
      'Say in Kannada who ordered the load, the material and the quantity if known.')))
    controls.append(button(t('ಧ್ವನಿ ದಾಖಲಿಸಿ','Record voice note'), record))
  }
  async function record() {
    if (!window.MediaRecorder) throw Error(t('ಈ ಬ್ರೌಸರ್ ಧ್ವನಿ ರೆಕಾರ್ಡಿಂಗ್ ಬೆಂಬಲಿಸುವುದಿಲ್ಲ.','This browser cannot record audio.'))
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const chunks = []
    const type = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x => MediaRecorder.isTypeSupported(x))
    try {
      recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 48000 })
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      recorder.onstop = () => {
        clearTimeout(timer)
        stopTracks()
        audio = new Blob(chunks, { type: recorder.mimeType })
        if (!audio.size || audio.size + photo.size > 900000) {
          voice()
          status.textContent = t('ಚಿಕ್ಕ ಧ್ವನಿ ಟಿಪ್ಪಣಿ ಮತ್ತೆ ದಾಖಲಿಸಿ.','Please record a shorter voice note.')
          return
        }
        if (playback) URL.revokeObjectURL(playback)
        playback = URL.createObjectURL(audio)
        const player = node('audio')
        player.controls = true
        player.src = playback
        controls.replaceChildren(player, button(t('ಮತ್ತೆ ದಾಖಲಿಸಿ','Re-record'), record), button(t('ಲೋಡ್ ಸಲ್ಲಿಸಿ','Submit load'), submit))
        status.textContent = ''
      }
      recorder.start()
    } catch (e) { stopTracks(); throw e }
    const stop = () => { if (recorder.state === 'recording') recorder.stop() }
    controls.replaceChildren(button(t('ನಿಲ್ಲಿಸಿ','Stop recording'), stop))
    status.textContent = t('ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ · ಗರಿಷ್ಠ 45 ಸೆಕೆಂಡುಗಳು','Recording · up to 45 seconds')
    timer = setTimeout(stop, 45000)
  }
  async function submit() {
    const form = new FormData()
    for (const [k,v] of Object.entries({ tractor: tractor.value, captured, requestId: key })) form.set(k,v)
    if (gps) for (const field of ['latitude','longitude','accuracy']) form.set(field, gps[field])
    form.set('photo', photo, 'load.jpg')
    form.set('audio', audio, 'voice')
    const upload = button(t('ಮತ್ತೆ ಸಲ್ಲಿಸಿ','Retry submission'), submit)
    controls.replaceChildren()
    status.textContent = t('ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ…','Uploading…')
    let result
    try {
      const response = await fetch('/api/loads', { method: 'POST', body: form, signal: AbortSignal.timeout(60000) })
      result = await response.json()
      if (!response.ok) throw Error(result.error)
    } catch (e) { controls.append(upload); throw e }
    cleanup()
    window.removeEventListener('pagehide', cleanup)
    const message = t('ಲೋಡ್ ಉಳಿಸಲಾಗಿದೆ','Load saved') + ' #' + result.id
    status.textContent = message
    try { await onSaved(message) } catch { status.textContent = message }
  }
  controls.append(button(t('＋ ಲೋಡ್ ಸೇರಿಸಿ','＋ Add load'), take))
  return panel
}

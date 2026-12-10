import { financePanels } from './finance.js'
import { capturePanel, recentLoads } from './capture.js'
const login = document.querySelector('#login')
const t = (kn, en) => document.documentElement.lang === 'en' ? en : kn
const main = document.querySelector('main')
async function api(path, data) {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  } : {})
  const result = await response.json()
  if (!response.ok) throw Object.assign(Error(result.error), { status: response.status })
  return result
}
function node(tag, text) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  return el
}
function input(name, type = 'text') {
  const el = node('input')
  el.name = name
  el.type = type
  el.required = true
  if (type === 'password') { el.minLength = 12; el.autocomplete = 'new-password' }
  return el
}
function select(name, items, prompt) {
  const el = node('select')
  el.name = name
  el.required = true
  if (prompt) el.add(new Option(prompt, ''))
  for (const item of items) el.add(new Option(item.name, item.id))
  return el
}
function field(label, control) {
  const el = node('label', label)
  el.append(control)
  return el
}
function reviewForm(load) {
  const form = node('form')
  form.append(node('h4', t('ಧ್ವನಿ ಟಿಪ್ಪಣಿ','Voice note')))
  if (load.transcript) form.append(node('p', t('ಕನ್ನಡ ಪಠ್ಯ','Kannada transcript') + ' · ' + load.transcript))
  if (load.translation) form.append(node('p', t('ಇಂಗ್ಲಿಷ್ ಅನುವಾದ','English translation') + ' · ' + load.translation))
  if (load.status !== 'ready') {
    const info = node('p', !load.speechEnabled ? t('ಸ್ವಯಂಚಾಲಿತ ಅನುವಾದ ಆಫ್ ಆಗಿದೆ','Automatic translation is off') :
      load.status === 'processing' ? t('ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ','Processing voice note') :
      load.status === 'failed' ? t('ಪ್ರಕ್ರಿಯೆ ವಿಫಲವಾಗಿದೆ','Voice processing failed') : t('ಇನ್ನೂ ಸಂಸ್ಕರಿಸಿಲ್ಲ','Awaiting processing'))
    info.setAttribute('role','status')
    form.append(info)
    if (load.speechEnabled && load.status !== 'processing') {
      const retry = node('button',t('ಪ್ರಕ್ರಿಯೆ ಪ್ರಾರಂಭಿಸಿ','Process voice note'))
      retry.type = 'button'
      retry.onclick = async () => {
        retry.disabled = true
        try {
          const result = await api('loads/' + load.id + '/speech', {})
          info.textContent = result.status === 'ready' ? t('ಸಿದ್ಧವಾಗಿದೆ. ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.','Ready. Refresh to see the translation.') :
            t('ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ','Try again')
        } catch (e) { info.textContent = e.message } finally { retry.disabled = false }
      }
      form.append(retry)
    }
  }
  for (const [name, label] of [
    ['customer', t('ಗ್ರಾಹಕರ ಹೆಸರು','Customer name')], ['material', t('ಸಾಮಗ್ರಿ','Material')],
    ['quantity', t('ಪ್ರಮಾಣ','Quantity')], ['summary', t('ಸಾರಾಂಶ','Summary')]
  ]) {
    const control = node(name === 'summary' ? 'textarea' : 'input')
    control.name = name
    control.maxLength = name === 'summary' ? 1200 : 200
    control.value = load[name] || ''
    if (load.suggested?.[name]) {
      const suggestion = node('button', t('ಸಲಹೆ ಬಳಸಿ','Use suggestion') + ' · ' + load.suggested[name])
      suggestion.type = 'button'
      suggestion.onclick = () => { control.value = load.suggested[name].slice(0,control.maxLength) }
      form.append(suggestion)
    }
    form.append(field(label, control))
  }
  const reviewed = input('reviewed', 'checkbox')
  reviewed.required = false
  reviewed.checked = Boolean(load.reviewed)
  const submit = node('button', t('ವಿವರಗಳನ್ನು ಉಳಿಸಿ','Save review'))
  const message = node('p', reviewed.checked ? t('ಪರಿಶೀಲಿಸಲಾಗಿದೆ','Reviewed') : t('ಪರಿಶೀಲನೆ ಬಾಕಿ','Awaiting review'))
  message.setAttribute('role','status')
  form.append(field(t('ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿ','Mark reviewed'), reviewed), submit, message)
  form.onsubmit = async event => {
    event.preventDefault()
    submit.disabled = true
    const data = { ...Object.fromEntries(new FormData(form)), reviewed: reviewed.checked, version: load.version }
    try {
      const saved = await api('loads/' + load.id + '/review', data)
      load.version = saved.version
      message.textContent = data.reviewed ? t('ಪರಿಶೀಲಿಸಲಾಗಿದೆ · ಉಳಿಸಲಾಗಿದೆ','Reviewed · saved') : t('ವಿವರಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ','Details saved')
    } catch (e) { message.textContent = e.message } finally { submit.disabled = false }
  }
  return form
}
async function dashboard(user, notice = '') {
  const owner = user.role === 'owner'
  const data = await api(owner ? 'owner/setup' : 'driver')
  const title = node('h1', user.name)
  const logout = node('button', t('ಹೊರಬನ್ನಿ', 'Sign out'))
  const status = node('p', notice)
  status.setAttribute('role', 'status')
  logout.onclick = async () => {
    try { await api('logout', {}); location.reload() } catch (e) { status.textContent = e.message }
  }
  main.replaceChildren(title, logout, status)
  const tractor = t('ಟ್ರ್ಯಾಕ್ಟರ್', 'Tractor')
  const driver = t('ಚಾಲಕ', 'Driver')
  if (!owner) {
    if (!data.tractors.length) main.append(node('p', t('ಟ್ರ್ಯಾಕ್ಟರ್ ನಿಯೋಜಿಸಿಲ್ಲ.', 'No tractor assigned yet.')))
    else {
      const choice = select('tractor', data.tractors, data.tractors.length > 1 ? t('ಆಯ್ಕೆ ಮಾಡಿ','Choose a tractor') : '')
      main.append(field(tractor, choice), capturePanel(choice, node, t, notice => dashboard(user, notice)))
    }
    main.append(recentLoads(await api('loads'), node, t))
    return
  }
  const manage = location.hash === '#manage'
  const link = node('a', manage ? t('ಲೋಡ್‌ಗಳಿಗೆ ಹಿಂತಿರುಗಿ','Back to loads') : t('ಟ್ರ್ಯಾಕ್ಟರ್ ಮತ್ತು ಚಾಲಕರ ನಿರ್ವಹಣೆ','Manage tractors and drivers'))
  const header = document.querySelector('header')
  const languages = header.querySelector('.languages')
  header.querySelector('.owner-profile')?.remove()
  const profile = node('div')
  profile.className = 'owner-profile'
  const toggle = node('button')
  toggle.type = 'button'
  toggle.className = 'profile-toggle'
  toggle.append(node('span'))
  toggle.setAttribute('aria-expanded', 'false')
  toggle.setAttribute('aria-controls', 'owner-profile-actions')
  toggle.setAttribute('aria-label', t('ಖಾತೆ','Profile'))
  const actions = node('div')
  actions.className = 'owner-actions'
  actions.id = 'owner-profile-actions'
  function setOpen(open) {
    actions.hidden = !open
    toggle.setAttribute('aria-expanded', String(open))
  }
  setOpen(false)
  toggle.onclick = () => setOpen(actions.hidden)
  document.body.onclick = event => {
    if (!profile.contains(event.target)) setOpen(false)
  }
  link.className = 'management-link'
  link.href = location.pathname + location.search + (manage ? '' : '#manage')
  actions.append(languages, link, logout)
  profile.append(toggle, actions)
  header.append(profile)
  profile.onkeydown = event => {
    if (event.key === 'Escape' && !actions.hidden) {
      setOpen(false)
      toggle.focus()
    }
  }
  if (!manage) {
    link.target = '_blank'
    link.rel = 'noopener'
    const filters = node('form')
    filters.className = 'filters'
    const tractorFilter = select('tractor', data.tractors, t('ಎಲ್ಲಾ ಟ್ರ್ಯಾಕ್ಟರ್‌ಗಳು','All tractors'))
    tractorFilter.required = false
    const from = input('from', 'date')
    const to = input('to', 'date')
    from.required = to.required = false
    const period = select('period', [
      { id: 'all', name: t('ಎಲ್ಲಾ ದಿನಾಂಕಗಳು','All dates') },
      { id: '1', name: t('ಇಂದು','Today') },
      { id: '7', name: t('ಕಳೆದ 7 ದಿನಗಳು','Last 7 days') },
      { id: '30', name: t('ಕಳೆದ 30 ದಿನಗಳು','Last 30 days') },
      { id: 'custom', name: t('ದಿನಾಂಕ ಆಯ್ಕೆ','Custom range') }
    ])
    const dates = node('div')
    dates.className = 'filter-dates'
    dates.append(field(t('ಆರಂಭ (IST)','From (IST)'), from), field(t('ಅಂತ್ಯ (IST)','To (IST)'), to))
    dates.hidden = true
    period.onchange = () => { dates.hidden = period.value !== 'custom' }
    const apply = node('button', t('ಅನ್ವಯಿಸಿ','Apply'))
    filters.append(field(tractor, tractorFilter), field(t('ದಿನಾಂಕ (IST)','Load date (IST)'), period), apply, dates)
    let applied = new URLSearchParams()
    function filterParams() {
      const params = new URLSearchParams()
      if (tractorFilter.value) params.set('tractor', tractorFilter.value)
      if (period.value === 'custom') {
        if (from.value) params.set('from', from.value)
        if (to.value) params.set('to', to.value)
      } else if (period.value !== 'all') {
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
        const start = new Date(today + 'T00:00:00Z')
        start.setUTCDate(start.getUTCDate() - Number(period.value) + 1)
        params.set('from', start.toISOString().slice(0, 10))
        params.set('to', today)
      }
      return params
    }
    const register = node('div')
    const expenses = node('div')
    main.append(filters, register, expenses)
    let visible = new Map()
    const panels = financePanels({ data, api, node, input, select, field, t, afterSave: refreshFinance })
    async function refreshFinance() {
      const report = await api('owner/finance?' + applied)
      for (const load of report.loads) {
        const slot = visible.get(load.id)
        if (slot) slot.replaceChildren(panels.loadPanel(load, report.history.filter(e => e.load_id === load.id)))
      }
      expenses.replaceChildren(panels.summary(report))
    }
    async function refresh(params = applied) {
      const records = await api('loads/register?' + params)
      applied = params
      visible = new Map()
      register.replaceChildren(recentLoads(records, node, t, load => {
        const block = node('div')
        const slot = node('div')
        visible.set(load.id,slot)
        block.append(reviewForm(load),slot)
        return block
      }))
      await refreshFinance()
    }
    filters.onsubmit = async event => {
      event.preventDefault()
      apply.disabled = true
      try { await refresh(filterParams()); status.textContent = '' } catch (e) { status.textContent = e.message }
      finally { apply.disabled = false }
    }
    await refresh()
    return
  }
  link.onclick = event => { event.preventDefault(); location.hash = ''; location.reload() }
  title.textContent = t('ಟ್ರ್ಯಾಕ್ಟರ್ ಮತ್ತು ಚಾಲಕರ ನಿರ್ವಹಣೆ','Manage tractors and drivers')
  for (const language of document.querySelectorAll('.languages a')) language.hash = 'manage'
  function form(action, heading, fields, params = {}) {
    const block = node('section')
    const el = node('form')
    const submit = node('button', heading)
    el.append(...fields, submit)
    el.onsubmit = async event => {
      event.preventDefault()
      submit.disabled = true
      try {
        await api('owner/setup', { action, ...params, ...Object.fromEntries(new FormData(el)) })
        await dashboard(user, t('ಉಳಿಸಲಾಗಿದೆ.', 'Saved.'))
      } catch (e) { status.textContent = e.message; submit.disabled = false }
    }
    block.append(el)
    main.append(block)
  }
  form('tractor', t('ಟ್ರ್ಯಾಕ್ಟರ್ ಸೇರಿಸಿ','Add tractor'), [field(tractor, input('name'))])
  if (data.tractors.length) form('rename', t('ಹೆಸರು ಬದಲಿಸಿ','Rename tractor'), [
    field(tractor, select('tractor', data.tractors)), field(t('ಹೊಸ ಹೆಸರು','New name'), input('name'))])
  form('driver', t('ಚಾಲಕರ ಖಾತೆ ರಚಿಸಿ','Create driver account'), [
    field(t('ಚಾಲಕರ ಹೆಸರು','Driver name'), input('name')), field(t('ಬಳಕೆದಾರರ ಹೆಸರು','Username'), input('username')),
    field(t('ಪಾಸ್‌ವರ್ಡ್ (ಕನಿಷ್ಠ 12 ಅಕ್ಷರಗಳು)','Password (at least 12 characters)'), input('password','password'))])
  if (data.tractors.length && data.drivers.length) form('assign', t('ಟ್ರ್ಯಾಕ್ಟರ್ ನಿಯೋಜಿಸಿ','Assign tractor'), [
    field(driver, select('driver', data.drivers.map(d => ({ ...d, name: d.name + ' (' + d.username + ')' })))),
    field(tractor, select('tractor', data.tractors))])
  main.append(node('h2', t('ನಿಯೋಜನೆಗಳು','Assignments')))
  if (!data.assignments.length) main.append(node('p', t('ಯಾವುದೇ ನಿಯೋಜನೆಗಳಿಲ್ಲ.', 'No assignments yet.')))
  for (const a of data.assignments) form('unassign', t('ನಿಯೋಜನೆ ತೆಗೆದುಹಾಕಿ','Remove assignment'),
    [node('p', a.driver + ' · ' + a.tractor)], { driver: a.driver_id, tractor: a.tractor_id })
}
if (login) {
  const message = document.querySelector('#message')
  login.onsubmit = async event => {
    event.preventDefault()
    const button = login.querySelector('button')
    button.disabled = true
    try {
      await api('login', Object.fromEntries(new FormData(login)))
      await dashboard(await api('me'))
    } catch (e) { message.textContent = e.message; button.disabled = false }
  }
  try { await dashboard(await api('me')) } catch (e) { if (e.status !== 401) message.textContent = e.message }
}

import { financePanels, money } from './finance.js'
import { capturePanel, istDay, recentLoads, updateDriverLoad } from './capture.js'
const login = document.querySelector('#login')
const t = (kn, en) => document.documentElement.lang === 'en' ? en : kn
const main = document.querySelector('main')
let stopDriverUpdates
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
function materialSelect(saved) {
  const options = [
    { id: 'Debris', name: t('ಕಟ್ಟಡದ ಅವಶೇಷಗಳು', 'Debris') },
    { id: 'M-Sand', name: t('ಎಂ-ಸ್ಯಾಂಡ್', 'M-Sand') },
    { id: 'P-Sand', name: t('ಪಿ-ಸ್ಯಾಂಡ್', 'P-Sand') },
    { id: 'Jelly', name: t('ಜಲ್ಲಿ', 'Jelly (Crushed stone)') },
    { id: 'Block', name: t('ಬ್ಲಾಕ್', 'Block') },
    { id: 'Others', name: t('ಇತರೆ', 'Others') }
  ]
  if (saved && !options.some(option => option.id === saved)) {
    options.push({ id: saved, name: saved })
  }
  const control = select('material', options, t('ಸಾಮಗ್ರಿ ಆಯ್ಕೆ ಮಾಡಿ', 'Select material'))
  control.value = saved || ''
  return control
}
function reviewForm(load, presets, applyFinancePreset) {
  const form = node('form')
  const customer = input('customer')
  customer.maxLength = 200
  customer.value = load.customer || ''
  const material = materialSelect(load.material)
  const preset = select('preset_id', presets, t('ಪೂರ್ವನಿಗದಿಯನ್ನು ಆಯ್ಕೆ ಮಾಡಿ','Choose a preset'))
  if (presets.length) {
    preset.required = false
    preset.value = String(load.preset_id ?? '')
    preset.onchange = () => {
      const selected = presets.find(item => String(item.id) === preset.value)
      if (!selected) { applyFinancePreset(null); return }
      customer.value = selected.customer
      if (![...material.options].some(option => option.value === selected.material)) {
        material.add(new Option(selected.material, selected.material))
      }
      material.value = selected.material
      applyFinancePreset(selected)
    }
    customer.oninput = () => {
      const selected = presets.find(item => String(item.id) === preset.value)
      if (selected && selected.customer !== customer.value.trim()) {
        preset.value = ''
        applyFinancePreset(null)
      }
    }
    form.append(field(t('ಲೋಡ್ ಪೂರ್ವನಿಗದಿ','Load preset'), preset))
  }
  form.append(field(t('ಗ್ರಾಹಕರ ಹೆಸರು','Customer name'), customer),
    field(t('ಸಾಮಗ್ರಿ','Material'), material))
  const submit = node('button', t('ವಿವರಗಳನ್ನು ಉಳಿಸಿ','Save review'))
  const message = node('p', load.reviewed ? t('ಪರಿಶೀಲಿಸಲಾಗಿದೆ','Reviewed') : t('ಪರಿಶೀಲನೆ ಬಾಕಿ','Awaiting review'))
  message.setAttribute('role','status')
  const footer = node('div')
  footer.className = 'review-footer'
  const saveRow = node('div')
  saveRow.className = 'review-save-row'
  saveRow.append(message, submit)
  footer.append(saveRow)
  form.append(footer)
  form.onsubmit = async event => {
    event.preventDefault()
    customer.value = customer.value.trim()
    if (!form.reportValidity()) return
    submit.disabled = true
    const data = { ...Object.fromEntries(new FormData(form)), quantity: load.quantity ?? '', summary: load.summary ?? '',
      preset_id: Number(preset.value) || null, reviewed: true, version: load.version }
    try {
      const saved = await api('loads/' + load.id + '/review', data)
      load.version = saved.version
      load.reviewed = true
      const card = form.closest('.load-record')
      if (card) card.dataset.reviewStatus = load.load_day === istDay.format(new Date()) ? 'reviewed' : 'past'
      message.textContent = t('ಪರಿಶೀಲಿಸಲಾಗಿದೆ · ಉಳಿಸಲಾಗಿದೆ','Reviewed · saved')
    } catch (e) { message.textContent = e.message } finally { submit.disabled = false }
  }
  return form
}

function presetPaymentTotals(group) {
  return [
    node('p', t('ಒಟ್ಟು ಲೋಡ್‌ಗಳು','Loads') + ' · ' + group.load_count),
    node('p', t('ಪಾವತಿ ಬಾಕಿಯಿರುವ ಲೋಡ್‌ಗಳು','Unpaid loads') + ' · ' + group.unpaid_count),
    node('p', t('ಗ್ರಾಹಕರು ಪಾವತಿಸಿದ್ದು','Customer paid') + ' · ' + money(group.received)),
    node('p', t('ಗ್ರಾಹಕರ ಬಾಕಿ','Customer balance due') + ' · ' + money(group.outstanding))
  ]
}

async function presetPaymentsPage(presets) {
  const panel = node('section')
  main.append(panel)
  if (!presets.length) {
    panel.append(node('p', t('ಮೊದಲು ಲೋಡ್ ಪೂರ್ವನಿಗದಿಯನ್ನು ಉಳಿಸಿ.','Save a load preset first under Profile → Load presets.')))
    return
  }
  const form = node('form')
  const controls = node('fieldset')
  const preset = select('preset_id', presets.map(item => ({
    id: item.id, name: item.name + ' · ' + item.customer
  })), t('ಪೂರ್ವನಿಗದಿಯನ್ನು ಆಯ್ಕೆ ಮಾಡಿ','Choose a preset'))
  const totals = node('div')
  const paymentFields = node('div')
  paymentFields.hidden = true
  const amount = input('amount', 'number')
  amount.min = '0.01'
  amount.step = '0.01'
  const day = input('day', 'date')
  day.value = istDay.format(new Date())
  const save = node('button', t('ಪಾವತಿ ಉಳಿಸಿ','Record payment'))
  const status = node('p')
  status.setAttribute('role', 'status')
  paymentFields.append(field(t('ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತ (₹)','Amount received (₹)'), amount),
    field(t('ವಹಿವಾಟಿನ ದಿನಾಂಕ','Transaction date'), day), save)
  controls.append(field(t('ಲೋಡ್ ಪೂರ್ವನಿಗದಿ','Load preset'), preset), totals, paymentFields)
  form.append(controls, status)
  panel.append(form)
  let groups = await api('owner/preset-payments')
  let requestId = crypto.randomUUID()
  const selectedGroup = () => groups.find(group => group.preset_id === Number(preset.value))
  function showBalance() {
    const group = selectedGroup()
    totals.replaceChildren()
    if (group) totals.append(...presetPaymentTotals(group))
    else if (preset.value) totals.append(node('p', t('ಈ ಪೂರ್ವನಿಗದಿಗೆ ಲೋಡ್‌ಗಳನ್ನು ಸೇರಿಸಲು ಲೋಡ್ ಪರಿಶೀಲನೆಯನ್ನು ಉಳಿಸಿ.',
      'To link loads to this preset, select it on each load and save the review.')))
    paymentFields.hidden = save.disabled = !group?.outstanding
    amount.max = group ? (group.outstanding / 100).toFixed(2) : ''
  }
  preset.onchange = () => {
    amount.value = ''
    status.textContent = ''
    showBalance()
  }
  showBalance()
  form.onsubmit = async event => {
    event.preventDefault()
    const group = selectedGroup()
    if (!group?.outstanding) return
    const { amount, day } = Object.fromEntries(new FormData(form))
    controls.disabled = true
    try {
      const saved = await api('owner/finance', { kind: 'settle_preset_customer', preset_id: group.preset_id, amount, day,
        expected_outstanding: group.outstanding, expected_count: group.unpaid_count, request_id: requestId })
      requestId = crypto.randomUUID()
      form.elements.amount.value = ''
      status.textContent = t('ಪಾವತಿ ಉಳಿಸಲಾಗಿದೆ','Payment saved') + ' · ' +
        t('ಪಾವತಿ ಹಂಚಿದ ಲೋಡ್‌ಗಳು','Loads credited') + ' ' + saved.allocations
    } catch (error) {
      status.textContent = error.message
      if (error.status !== 409) { controls.disabled = false; return }
    }
    try {
      groups = await api('owner/preset-payments')
      showBalance()
      controls.disabled = false
    } catch {
      status.textContent += ' ' + t('ಬಾಕಿಯನ್ನು ನೋಡಲು ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.','Refresh to check the updated balance.')
    }
  }
}

async function dashboard(user, notice = '') {
  const owner = user.role === 'owner'
  const data = await api(owner ? 'owner/setup' : 'driver')
  stopDriverUpdates?.()
  main.className = owner ? 'workspace owner-workspace' : 'workspace driver-workspace'
  const pageHeading = node('div')
  pageHeading.className = 'page-heading'
  const identity = node('p', user.name)
  const title = node('h1', owner ? t('ಲೋಡ್ ದಾಖಲೆ','Load register') : t('ನನ್ನ ಲೋಡ್‌ಗಳು','My loads'))
  pageHeading.append(identity, title)
  const logout = node('button', t('ಹೊರಬನ್ನಿ', 'Sign out'))
  logout.className = 'secondary-button'
  const status = node('p', notice)
  status.setAttribute('role', 'status')
  logout.onclick = async () => {
    try { await api('logout', {}); location.reload() } catch (e) { status.textContent = e.message }
  }
  status.className = 'page-status'
  main.replaceChildren(pageHeading, logout, status)
  const tractor = t('ಟ್ರ್ಯಾಕ್ಟರ್', 'Tractor')
  const driver = t('ಚಾಲಕ', 'Driver')
  if (!owner) {
    pageHeading.append(logout)
    const choice = select('tractor', [])
    const capture = capturePanel(choice, node, t, notice => dashboard(user, notice))
    capture.className = 'capture-panel'
    capture.prepend(node('h2', t('ಹೊಸ ಲೋಡ್','New load')), field(tractor, choice))
    const unassigned = node('p', t('ಟ್ರ್ಯಾಕ್ಟರ್ ನಿಯೋಜಿಸಿಲ್ಲ.', 'No tractor assigned yet.'))
    let tractorOptions
    function updateTractors(tractors) {
      if (choice.disabled) return
      const nextOptions = JSON.stringify(tractors)
      if (nextOptions === tractorOptions) return
      tractorOptions = nextOptions
      const selected = choice.value
      const options = select('tractor', tractors, tractors.length > 1 ? t('ಆಯ್ಕೆ ಮಾಡಿ','Choose a tractor') : '')
      choice.replaceChildren(...options.options)
      if (tractors.some(tractor => String(tractor.id) === selected)) choice.value = selected
      capture.hidden = !tractors.length
      unassigned.hidden = Boolean(tractors.length)
    }
    updateTractors(data.tractors)
    const earnings = node('section')
    earnings.className = 'driver-earnings'
    const due = node('p')
    const paid = node('p')
    earnings.append(node('h2', t('ನನ್ನ ಪಾವತಿಗಳು','My pay')), due, paid)
    const presetSummary = node('section')
    presetSummary.hidden = true
    const register = node('div')
    main.append(capture, unassigned, earnings, presetSummary, register)
    const lifecycle = new AbortController()
    let updating = false
    let records = []
    let presetTotals
    async function updateDriver() {
      if (updating || document.hidden || lifecycle.signal.aborted) return
      updating = true
      try {
        const [{ tractors }, pay, loads] = await Promise.all([api('driver'), api('driver/pay'), api('loads')])
        if (lifecycle.signal.aborted) return
        updateTractors(tractors)
        due.textContent = t('ಒಟ್ಟು ಬಾಕಿ','Total outstanding') + ' · ' + money(pay.due)
        paid.textContent = t('ಒಟ್ಟು ಸ್ವೀಕರಿಸಿದ್ದು','Total received') + ' · ' + money(pay.paid)
        const groups = pay.presetPayments ?? []
        const totals = JSON.stringify(groups)
        if (totals !== presetTotals) {
          presetTotals = totals
          presetSummary.hidden = !groups.length
          presetSummary.replaceChildren(node('h2', t('ಪೂರ್ವನಿಗದಿ ಗ್ರಾಹಕರ ಪಾವತಿಗಳು','Customer payments by preset')))
          for (const group of groups) {
            presetSummary.append(node('h3', group.name), ...presetPaymentTotals(group))
          }
        }
        if (!register.firstChild || loads.length !== records.length || loads.some((load, index) => load.id !== records[index].id)) {
          register.replaceChildren(recentLoads(loads, node, t))
        } else {
          const cards = register.querySelectorAll('[data-load-id]')
          loads.forEach((load, index) => {
            const previous = records[index]
            if (load.driver_pay !== previous.driver_pay || load.driver_paid !== previous.driver_paid ||
              load.customer_payment?.charge !== previous.customer_payment?.charge ||
              load.customer_payment?.received !== previous.customer_payment?.received ||
              load.customer_payment?.settled !== previous.customer_payment?.settled ||
              load.tractor !== previous.tractor || load.driver !== previous.driver) updateDriverLoad(cards[index], load, node, t)
          })
        }
        records = loads
      } catch (error) {
        if (!lifecycle.signal.aborted && error.status === 401) {
          status.textContent = t('ಸೆಷನ್ ಮುಗಿದಿದೆ. ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.','Your session ended. Sign in again.')
          stopDriverUpdates()
        }
      } finally {
        updating = false
      }
    }
    const timer = setInterval(updateDriver, 30000)
    stopDriverUpdates = () => {
      lifecycle.abort()
      clearInterval(timer)
    }
    const options = { signal: lifecycle.signal }
    document.addEventListener('visibilitychange', updateDriver, options)
    window.addEventListener('focus', updateDriver, options)
    window.addEventListener('online', updateDriver, options)
    await updateDriver()
    return
  }
  const manage = location.hash === '#manage'
  const showDriverPayments = location.hash === '#driver-payments'
  const showFinanceSummary = location.hash === '#finance-summary'
  const showFuelExpenses = location.hash === '#fuel-expenses'
  const showLoadPresets = location.hash === '#load-presets'
  const showPresetPayments = location.hash === '#preset-payments'
  const link = node('a', manage ? t('ಲೋಡ್‌ಗಳಿಗೆ ಹಿಂತಿರುಗಿ','Back to loads') : t('ಟ್ರ್ಯಾಕ್ಟರ್ ಮತ್ತು ಚಾಲಕರ ನಿರ್ವಹಣೆ','Manage tractors and drivers'))
  const header = document.querySelector('header')
  const languages = header.querySelector('.languages')
  header.querySelector('.owner-profile')?.remove()
  const profile = node('div')
  profile.className = 'owner-profile'
  const toggle = node('button')
  toggle.type = 'button'
  toggle.className = 'profile-toggle'
  const initials = node('span', Array.from(user.name.trim())[0]?.toUpperCase() || 'L')
  initials.setAttribute('aria-hidden', 'true')
  toggle.append(initials, node('span', t('ಖಾತೆ','Profile')))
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
  const payLink = node('a', showDriverPayments ? t('ಲೋಡ್‌ಗಳಿಗೆ ಹಿಂತಿರುಗಿ','Back to loads') : t('ಚಾಲಕರ ಪಾವತಿಗಳು','Driver payments'))
  payLink.className = 'management-link'
  payLink.href = location.pathname + location.search + (showDriverPayments ? '' : '#driver-payments')
  payLink.onclick = event => {
    event.preventDefault()
    location.hash = showDriverPayments ? '' : 'driver-payments'
    location.reload()
  }
  function profilePageLink(label, hash) {
    const pageLink = node('a', label)
    pageLink.className = 'management-link'
    pageLink.href = location.pathname + location.search + hash
    pageLink.onclick = event => {
      event.preventDefault()
      location.hash = hash
      location.reload()
    }
    if (location.hash === hash) pageLink.setAttribute('aria-current', 'page')
    return pageLink
  }
  const financeLink = profilePageLink(t('ಹಣಕಾಸು ಸಾರಾಂಶ','Finance summary'), '#finance-summary')
  const fuelLink = profilePageLink(t('ಇಂಧನ ವೆಚ್ಚಗಳು','Fuel expenses'), '#fuel-expenses')
  const presetsLink = profilePageLink(t('ಲೋಡ್ ಪೂರ್ವನಿಗದಿಗಳು','Load presets'), '#load-presets')
  const presetPaymentsLink = profilePageLink(t('ಪೂರ್ವನಿಗದಿ ಪಾವತಿಗಳು','Preset payments'), '#preset-payments')
  const financePage = showFinanceSummary || showFuelExpenses
  actions.append(languages, link, payLink, financeLink, fuelLink, presetsLink, presetPaymentsLink, logout)
  profile.append(toggle, actions)
  header.append(profile)
  profile.onkeydown = event => {
    if (event.key === 'Escape' && !actions.hidden) {
      setOpen(false)
      toggle.focus()
    }
  }
  if (manage || showDriverPayments || financePage || showLoadPresets || showPresetPayments) {
    const back = node('a', '← ' + t('ಲೋಡ್‌ಗಳಿಗೆ ಹಿಂತಿರುಗಿ','Back to loads'))
    back.className = 'back'
    back.href = location.pathname + location.search
    back.onclick = event => {
      event.preventDefault()
      location.hash = ''
      location.reload()
    }
    pageHeading.before(back)
  }
  if (showPresetPayments) {
    title.textContent = presetPaymentsLink.textContent
    for (const language of languages.querySelectorAll('a')) language.hash = 'preset-payments'
    await presetPaymentsPage(data.reviewPresets ?? [])
    return
  }
  if (showDriverPayments) {
    title.textContent = t('ಚಾಲಕರ ಪಾವತಿಗಳು','Driver payments')
    link.target = '_blank'
    link.rel = 'noopener'
    for (const language of languages.querySelectorAll('a')) language.hash = 'driver-payments'
    const filters = node('form')
    filters.className = 'filters'
    const from = input('from', 'date')
    const to = input('to', 'date')
    from.required = to.required = false
    const apply = node('button', t('ಅನ್ವಯಿಸಿ','Apply'))
    filters.append(field(t('ಆರಂಭ (IST)','From load date (IST)'), from),
      field(t('ಅಂತ್ಯ (IST)','To load date (IST)'), to), apply)
    const content = node('div')
    main.append(filters, content)
    let applied = new URLSearchParams()
    const panels = financePanels({ data, api, node, input, select, field, t, afterSave: refreshPayments })
    async function refreshPayments(range = applied) {
      const report = await api('owner/finance?' + range)
      applied = range
      content.replaceChildren(panels.driverPayments(report.loads, Object.fromEntries(range)))
    }
    filters.onsubmit = async event => {
      event.preventDefault()
      apply.disabled = true
      try {
        await refreshPayments(new URLSearchParams(new FormData(filters)))
        status.textContent = ''
      } catch (err) {
        status.textContent = err.message
      } finally {
        apply.disabled = false
      }
    }
    await refreshPayments()
    return
  }
  if (!manage && !showLoadPresets) {
    if (financePage) {
      title.textContent = (showFuelExpenses ? fuelLink : financeLink).textContent
      for (const language of languages.querySelectorAll('a')) language.hash = location.hash
    }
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
    const dateLabel = financePage ? t('ದಿನಾಂಕ (IST)','Date (IST)') : t('ಲೋಡ್ ದಿನಾಂಕ (IST)','Load date (IST)')
    filters.append(field(tractor, tractorFilter), field(dateLabel, period), apply, dates)
    let applied = new URLSearchParams()
    function filterParams() {
      const params = new URLSearchParams()
      if (tractorFilter.value) params.set('tractor', tractorFilter.value)
      if (period.value === 'custom') {
        if (from.value) params.set('from', from.value)
        if (to.value) params.set('to', to.value)
      } else if (period.value !== 'all') {
        const today = istDay.format(new Date())
        const start = new Date(today + 'T00:00:00Z')
        start.setUTCDate(start.getUTCDate() - Number(period.value) + 1)
        params.set('from', start.toISOString().slice(0, 10))
        params.set('to', today)
      }
      return params
    }
    const register = node('div')
    main.append(filters, register)
    let visible = new Map()
    const panels = financePanels({ data, api, node, input, select, field, t,
      afterSave: financePage ? refresh : refreshFinance })
    async function refreshFinance() {
      const report = await api('owner/finance?' + applied)
      for (const load of report.loads) {
        const view = visible.get(load.id)
        if (view) {
          const entries = report.history.filter(e => e.load_id === load.id)
          view.render = () => view.slot.replaceChildren(panels.loadPanel(load, entries, view.amounts))
          view.render()
        }
      }
    }
    async function refresh(params = applied) {
      if (financePage) {
        const report = await api('owner/finance?' + params)
        applied = params
        register.replaceChildren(showFuelExpenses ? panels.fuelPanel(report) : panels.summary(report))
        return
      }
      const records = await api('loads/register?' + params)
      applied = params
      visible = new Map()
      register.replaceChildren(recentLoads(records, node, t, load => {
        const block = node('div')
        const slot = node('div')
        const view = { slot }
        visible.set(load.id, view)
        block.append(reviewForm(load, data.reviewPresets ?? [], preset => {
          view.amounts = preset ? { charge: preset.charge, driver_pay: preset.driver_pay } : undefined
          view.render?.()
        }), slot)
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
  title.textContent = showLoadPresets ? presetsLink.textContent : t('ಟ್ರ್ಯಾಕ್ಟರ್ ಮತ್ತು ಚಾಲಕರ ನಿರ್ವಹಣೆ','Manage tractors and drivers')
  for (const language of languages.querySelectorAll('a')) language.hash = location.hash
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
  if (showLoadPresets) {
    const name = input('name')
    name.maxLength = 80
    const customer = input('customer')
    customer.maxLength = 200
    const charge = input('charge', 'number')
    const driverPay = input('driver_pay', 'number')
    for (const amount of [charge, driverPay]) {
      amount.required = false
      amount.min = '0'
      amount.step = '0.01'
    }
    form('review_preset', t('ಪೂರ್ವನಿಗದಿಯನ್ನು ಉಳಿಸಿ','Save preset'), [
      field(t('ಪೂರ್ವನಿಗದಿಯ ಹೆಸರು','Preset name'), name),
      field(t('ಗ್ರಾಹಕರ ಹೆಸರು','Customer name'), customer),
      field(t('ಸಾಮಗ್ರಿ','Material'), materialSelect()),
      field(t('ಒಪ್ಪಿದ ಮೊತ್ತ (₹, ಐಚ್ಛಿಕ)','Agreed charge (₹, optional)'), charge),
      field(t('ಚಾಲಕರ ನಿಗದಿತ ಮೊತ್ತ (₹, ಐಚ್ಛಿಕ)','Agreed driver pay (₹, optional)'), driverPay)
    ])
    if (data.reviewPresets?.length) {
      main.append(node('h2', t('ಉಳಿಸಿದ ಪೂರ್ವನಿಗದಿಗಳು','Saved presets')))
      for (const preset of data.reviewPresets) {
        const savedCharge = charge.cloneNode()
        const savedPay = driverPay.cloneNode()
        savedCharge.value = preset.charge == null ? '' : (preset.charge / 100).toFixed(2)
        savedPay.value = preset.driver_pay == null ? '' : (preset.driver_pay / 100).toFixed(2)
        form('review_preset', t('ಮೊತ್ತಗಳನ್ನು ನವೀಕರಿಸಿ','Update amounts'), [
          node('h3', preset.name),
          node('p', [preset.customer, preset.material].join(' · ')),
          field(t('ಒಪ್ಪಿದ ಮೊತ್ತ (₹, ಐಚ್ಛಿಕ)','Agreed charge (₹, optional)'), savedCharge),
          field(t('ಚಾಲಕರ ನಿಗದಿತ ಮೊತ್ತ (₹, ಐಚ್ಛಿಕ)','Agreed driver pay (₹, optional)'), savedPay)
        ], { preset_id: preset.id })
      }
    }
    return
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

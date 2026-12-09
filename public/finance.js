export function financePanels({ data, api, node, input, select, field, t, afterSave }) {
  const labels = {
    charge: t('ಒಪ್ಪಿದ ಮೊತ್ತ','Agreed charge'), receipt: t('ಗ್ರಾಹಕರ ಪಾವತಿ','Customer receipt'),
    payout: t('ಚಾಲಕರಿಗೆ ಪಾವತಿ','Driver payout'), fuel: t('ಇಂಧನ ವೆಚ್ಚ','Fuel expense'),
    outstanding: t('ಬಾಕಿ','Outstanding'), overpayment: t('ಹೆಚ್ಚುವರಿ ಪಾವತಿ','Overpayment')
  }
  const money = value => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'}).format(value / 100)
  function entryForm(kinds, load) {
    const form = node('form')
    const kind = select('kind', kinds.map(id => ({id,name:labels[id]})))
    const amount = input('amount','number')
    amount.step = '0.01'
    const day = input('day','date')
    day.value = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata', year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    const dateField = field(t('ವಹಿವಾಟಿನ ದಿನಾಂಕ','Transaction date'),day)
    const button = node('button',t('ಉಳಿಸಿ','Save entry'))
    if (load) form.append(field(t('ವಹಿವಾಟಿನ ಪ್ರಕಾರ','Entry type'),kind))
    form.append(field(t('ಮೊತ್ತ (₹)','Amount (₹)'),amount),dateField)
    if (!load) form.append(field(t('ಟ್ರ್ಯಾಕ್ಟರ್','Tractor'), select('tractor',data.tractors)))
    const status = node('p')
    status.setAttribute('role','status')
    form.append(button, status)
    function update() {
      dateField.hidden = day.disabled = kind.value === 'charge'
      amount.min = kind.value === 'charge' ? '0' : '0.01'
    }
    kind.onchange = update
    update()
    let requestId = crypto.randomUUID()
    form.onsubmit = async event => {
      event.preventDefault()
      button.disabled = true
      try {
        await api('owner/finance',{...Object.fromEntries(new FormData(form)),kind:kind.value,load:load?.id,request_id:requestId})
        requestId = crypto.randomUUID()
        amount.value = ''
        status.textContent = t('ಉಳಿಸಲಾಗಿದೆ','Saved')
        await afterSave()
      } catch (e) { status.textContent = e.message } finally { button.disabled = false }
    }
    return form
  }
  function history(entries) {
    const list = node('ul')
    for (const e of entries) list.append(node('li', [e.day, labels[e.kind], money(e.amount), e.tractor, e.driver].filter(Boolean).join(' · ')))
    return list
  }
  function loadPanel(load, entries) {
    const panel = node('section')
    panel.append(node('h3', t('ಲೋಡ್ ಹಣಕಾಸು','Load finances')))
    const state = load.charge === null ? t('ಮೊತ್ತ ನಿಗದಿಯಾಗಿಲ್ಲ','Charge not set') : load.overpayment ? labels.overpayment : !load.outstanding ? t('ಪಾವತಿಸಲಾಗಿದೆ','Paid') : load.received ? t('ಭಾಗಶಃ ಪಾವತಿ','Part paid') : t('ಪಾವತಿ ಬಾಕಿ','Unpaid')
    panel.append(node('p', state))
    for (const key of ['charge','received','outstanding','overpayment']) {
      if (load[key] !== null) panel.append(node('p', (key === 'received' ? labels.receipt : labels[key]) + ' · ' + money(load[key])))
    }
    panel.append(history(entries),entryForm(['charge','receipt','payout'],load))
    return panel
  }
  function summary(report) {
    const panel = node('section')
    panel.append(node('h2', t('ಒಟ್ಟು','Totals')))
    for (const [key,value] of Object.entries(report.totals)) panel.append(node('p',labels[key] + ' · ' + money(value)))
    panel.append(node('h2',labels.fuel),entryForm(['fuel']),history(report.entries.filter(e => e.kind === 'fuel' || !e.load_id)))
    return panel
  }
  return { loadPanel, summary }
}

export const money = value => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'}).format(value / 100)
const istDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' })

export function financePanels({ data, api, node, input, select, field, t, afterSave }) {
  const labels = {
    driver_pay: t('ಚಾಲಕರಿಗೆ ನಿಗದಿತ ಮೊತ್ತ','Driver payout (amount owed)'),
    charge: t('ಒಪ್ಪಿದ ಮೊತ್ತ','Agreed charge'), receipt: t('ಗ್ರಾಹಕರ ಪಾವತಿ','Customer receipt'),
    payout: t('ಚಾಲಕರಿಗೆ ಪಾವತಿಸಿದ್ದು','Driver paid'), fuel: t('ಇಂಧನ ವೆಚ್ಚ','Fuel expense'),
    miscellaneous: t('ಇತರೆ ವೆಚ್ಚ','Miscellaneous amount'), dumping: t('ತ್ಯಾಜ್ಯ ವಿಲೇವಾರಿ ಶುಲ್ಕ','Dumping charges'),
    outstanding: t('ಗ್ರಾಹಕರ ಬಾಕಿ','Customer outstanding'), overpayment: t('ಗ್ರಾಹಕರ ಹೆಚ್ಚುವರಿ ಪಾವತಿ','Customer overpayment')
  }
  function entryForm(kinds, load, presetAmounts) {
    const form = node('form')
    const kind = select('kind', kinds.map(id => {
      const value = presetAmounts?.[id]
      return { id, name: value == null ? labels[id] : labels[id] + ' · ' + money(value) }
    }))
    const prefilledKind = kinds.find(id => presetAmounts?.[id] != null)
    if (prefilledKind) kind.value = prefilledKind
    const amount = input('amount','number')
    amount.step = '0.01'
    const day = input('day','date')
    day.value = istDay.format(new Date())
    const dateField = field(t('ವಹಿವಾಟಿನ ದಿನಾಂಕ','Transaction date'),day)
    const description = node('textarea')
    description.name = 'description'
    description.rows = 3
    description.maxLength = 500
    const descriptionField = node('div')
    descriptionField.append(field(t('ವಿವರಣೆ (ಐಚ್ಛಿಕ)','Description (optional)'), description))
    const receiptDecision = kinds.includes('receipt') ? shortPaymentField(load, amount, () => kind.value === 'receipt') : null
    const button = node('button',t('ಉಳಿಸಿ','Save entry'))
    if (load && kinds.length > 1) form.append(field(t('ವಹಿವಾಟಿನ ಪ್ರಕಾರ','Entry type'),kind))
    form.append(field(t('ಮೊತ್ತ (₹)','Amount (₹)'),amount),dateField,descriptionField)
    if (receiptDecision) form.append(receiptDecision.element)
    if (!load) form.append(field(t('ಟ್ರ್ಯಾಕ್ಟರ್','Tractor'), select('tractor',data.tractors)))
    const status = node('p')
    status.setAttribute('role','status')
    form.append(button, status)
    function update() {
      const setsAmount = kind.value === 'charge' || kind.value === 'driver_pay'
      dateField.hidden = day.disabled = setsAmount
      amount.min = setsAmount ? '0' : '0.01'
      descriptionField.hidden = description.disabled = kind.value !== 'miscellaneous'
      if (presetAmounts) {
        const value = presetAmounts[kind.value]
        amount.value = value == null ? '' : (value / 100).toFixed(2)
      }
      receiptDecision?.update()
    }
    kind.onchange = update
    update()
    let requestId = crypto.randomUUID()
    form.onsubmit = async event => {
      event.preventDefault()
      button.disabled = true
      try {
        const entryKind = kind.value
        const { short_payment, ...fields } = Object.fromEntries(new FormData(form))
        const receipt = entryKind === 'receipt' ? receiptOptions(load, short_payment) : {}
        await api('owner/finance',{...fields,...receipt,kind:entryKind,load:load?.id,request_id:requestId})
        if (presetAmounts) delete presetAmounts[entryKind]
        requestId = crypto.randomUUID()
        amount.value = ''
        receiptDecision?.update()
        description.value = ''
        status.textContent = t('ಉಳಿಸಲಾಗಿದೆ','Saved')
        await afterSave()
      } catch (e) { status.textContent = e.message } finally { button.disabled = false }
    }
    return form
  }
  function entryEditor(entry) {
    const toggle = node('button')
    toggle.type = 'button'
    toggle.className = 'entry-editor-toggle'
    toggle.setAttribute('aria-label', t('ವಹಿವಾಟನ್ನು ತಿದ್ದಿ ಅಥವಾ ಅಳಿಸಿ','Edit or delete entry'))
    toggle.setAttribute('aria-expanded', 'false')
    const pencil = node('span', '✎')
    pencil.setAttribute('aria-hidden', 'true')
    toggle.append(pencil)
    const form = node('form')
    form.className = 'entry-editor'
    form.id = 'edit-' + entry.kind + '-' + entry.request_id
    form.hidden = true
    toggle.setAttribute('aria-controls', form.id)
    toggle.onclick = () => {
      form.hidden = !form.hidden
      toggle.setAttribute('aria-expanded', String(!form.hidden))
    }
    const amount = input('amount', 'number')
    amount.min = '0.01'
    amount.step = '0.01'
    amount.value = (entry.amount / 100).toFixed(2)
    const day = input('day', 'date')
    day.value = entry.day
    form.append(field(t('ಮೊತ್ತ (₹)','Amount (₹)'), amount),
      field(t('ವಹಿವಾಟಿನ ದಿನಾಂಕ','Transaction date'), day))
    if (entry.kind === 'miscellaneous') {
      const description = node('textarea')
      description.name = 'description'
      description.maxLength = 500
      description.value = entry.description ?? ''
      form.append(field(t('ವಿವರಣೆ (ಐಚ್ಛಿಕ)','Description (optional)'), description))
    }
    const save = node('button', t('ಬದಲಾವಣೆಗಳನ್ನು ಉಳಿಸಿ','Save changes'))
    const remove = node('button', t('ವಹಿವಾಟನ್ನು ಅಳಿಸಿ','Delete entry'))
    remove.type = 'button'
    remove.className = 'delete-entry'
    const status = node('p')
    status.setAttribute('role', 'status')
    form.append(save, remove, status)
    async function correct(kind) {
      save.disabled = remove.disabled = true
      try {
        await api('owner/finance', { ...Object.fromEntries(new FormData(form)), kind,
          entry_kind: entry.kind, load: entry.load_id, request_id: entry.request_id,
          previous_amount: entry.amount, previous_day: entry.day, previous_description: entry.description })
      } catch (error) {
        status.textContent = error.message
        save.disabled = remove.disabled = false
        return
      }
      try {
        await afterSave()
      } catch {
        status.textContent = t('ಬದಲಾವಣೆ ಉಳಿಸಲಾಗಿದೆ. ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.','Change saved. Refresh to see the updated totals.')
      }
    }
    form.onsubmit = event => {
      event.preventDefault()
      return correct('edit_entry')
    }
    remove.onclick = () => {
      const prompt = t('ಈ ವಹಿವಾಟನ್ನು ಅಳಿಸಬೇಕೇ?','Delete this entry?')
      if (confirm(prompt + ' ' + labels[entry.kind] + ' · ' + money(entry.amount))) return correct('delete_entry')
    }
    return { toggle, form }
  }
  function history(entries, editable = false) {
    const list = node('ul')
    list.className = 'transaction-list'
    for (const entry of entries) {
      const details = [entry.day, labels[entry.kind], money(entry.amount), entry.description, entry.tractor, entry.driver]
      const item = node('li')
      const line = node('span', details.filter(Boolean).join(' · '))
      item.append(line)
      if (editable && ['receipt', 'payout', 'miscellaneous', 'dumping'].includes(entry.kind)) {
        const { toggle, form } = entryEditor(entry)
        line.append(document.createTextNode(' '), toggle)
        item.append(form)
      }
      list.append(item)
    }
    return list
  }
  function loadPanel(load, entries, presetAmounts) {
    const panel = node('section')
    panel.className = 'load-finances'
    const state = load.charge === null ? t('ಮೊತ್ತ ನಿಗದಿಯಾಗಿಲ್ಲ','Charge not set') : load.overpayment ? labels.overpayment : !load.outstanding ? t('ಪಾವತಿಸಲಾಗಿದೆ','Paid') : load.received ? t('ಭಾಗಶಃ ಪಾವತಿ','Part paid') : t('ಪಾವತಿ ಬಾಕಿ','Unpaid')
    const balance = node('div')
    balance.className = 'balance-grid'
    balance.append(node('p', state))
    for (const key of ['charge','received','outstanding','overpayment']) {
      if (load[key] !== null) balance.append(node('p', (key === 'received' ? labels.receipt : labels[key]) + ' · ' + money(load[key])))
    }
    if (load.settled) balance.append(node('p', t('ಅಂತಿಮವಾಗಿ ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತ','Final settled amount') + ' · ' + money(load.final_charge)))
    const kinds = ['driver_pay','miscellaneous','dumping']
    if (!load.settled) kinds.unshift('charge', 'receipt')
    balance.append(node('p', load.driver_pay === null ? t('ಚಾಲಕರ ಮೊತ್ತ ನಿಗದಿಯಾಗಿಲ್ಲ','Driver pay not set') :
      t('ಚಾಲಕರ ನಿಗದಿತ ಮೊತ್ತ','Agreed driver pay') + ' · ' + money(load.driver_pay)),
      node('p', t('ಚಾಲಕರಿಗೆ ಪಾವತಿಸಿದ್ದು','Driver paid') + ' · ' + money(load.driver_paid)))
    if (load.driver_pay !== null && load.driver_paid > load.driver_pay) {
      balance.append(node('p', t('ಚಾಲಕರಿಗೆ ಹೆಚ್ಚುವರಿ ಪಾವತಿ','Driver overpayment') + ' · ' +
        money(load.driver_paid - load.driver_pay)))
    }
    panel.append(balance, entryForm(kinds, load, presetAmounts))
    if (entries.length) {
      panel.append(node('h4', t('ವಹಿವಾಟುಗಳು', 'Transactions')), history(entries, true))
    }
    return panel
  }
  function fuelPanel(report) {
    const panel = node('section')
    panel.append(node('h2',labels.fuel),entryForm(['fuel']),history(report.entries.filter(e => e.kind === 'fuel' || !e.load_id)))
    return panel
  }
  function receiptOptions(load, decision) {
    return { expected_outstanding: load.outstanding > 0 ? load.outstanding : null, accept_as_final: decision === 'final' }
  }
  function shortPaymentField(load, amount, isReceipt = () => true) {
    const keepOpen = t('ಉಳಿದ ಬಾಕಿಯನ್ನು ತೆರೆದಿಡಿ','Keep the remaining balance open')
    const acceptFinal = t('ಈ ಪಾವತಿಯನ್ನು ಅಂತಿಮವಾಗಿ ಒಪ್ಪಿಕೊಳ್ಳಿ','Accept this payment as final')
    const decision = select('short_payment', [{ id: 'open', name: keepOpen }, { id: 'final', name: acceptFinal }])
    const shortPayment = node('div')
    const remaining = node('p')
    shortPayment.append(field(t('ಒಪ್ಪಿದ ಮೊತ್ತ ಪೂರ್ತಿಯಾಗಿಲ್ಲ','Agreed amount not met'), decision), remaining)
    function updateDecision() {
      const paid = Math.round(amount.valueAsNumber * 100)
      const isShort = isReceipt() && paid > 0 && paid < load.outstanding
      shortPayment.hidden = decision.disabled = !isShort
      if (!isShort) decision.value = 'open'
      remaining.textContent = decision.value === 'final'
        ? t('ಅಂತಿಮವಾಗಿ ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತ','Final settled amount') + ' · ' + money(load.received + paid)
        : t('ಉಳಿದ ಬಾಕಿ','Remaining balance') + ' · ' + money(load.outstanding - paid)
    }
    amount.oninput = updateDecision
    decision.onchange = updateDecision
    updateDecision()
    return { element: shortPayment, update: updateDecision }
  }
  function receiptForm(load) {
    const form = node('form')
    const amount = input('amount', 'number')
    amount.min = '0.01'
    amount.step = '0.01'
    const day = input('day', 'date')
    day.value = istDay.format(new Date())
    const { element: shortPayment } = shortPaymentField(load, amount)
    const save = node('button', t('ಗ್ರಾಹಕರ ಪಾವತಿ ಉಳಿಸಿ','Record customer receipt'))
    const status = node('p')
    status.setAttribute('role', 'status')
    form.append(field(t('ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತ (₹)','Amount received (₹)'), amount),
      field(t('ವಹಿವಾಟಿನ ದಿನಾಂಕ','Transaction date'), day), shortPayment, save, status)
    const requestId = crypto.randomUUID()
    form.onsubmit = async event => {
      event.preventDefault()
      save.disabled = true
      const fields = Object.fromEntries(new FormData(form))
      try {
        await api('owner/finance', { kind: 'receipt', load: load.id, amount: fields.amount, day: fields.day,
          ...receiptOptions(load, fields.short_payment), request_id: requestId })
      } catch (error) {
        status.textContent = error.message
        save.disabled = false
        return
      }
      status.textContent = t('ಪಾವತಿ ಉಳಿಸಲಾಗಿದೆ','Receipt saved')
      try {
        await afterSave()
      } catch {
        status.textContent = t('ಪಾವತಿ ಉಳಿಸಲಾಗಿದೆ. ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.','Receipt saved. Refresh to see the updated balance.')
      }
    }
    return form
  }
  function summary({ totals, summary, loads }) {
    const { driverOutstanding, operatingExpenses, netCash } = summary
    const result = node('section')
    result.className = 'finance-highlight'
    const gain = node('p', money(netCash))
    gain.className = 'finance-amount'
    result.append(node('h2', t('ನಿವ್ವಳ ನಗದು','Net cash gain')), gain,
      node('p', t('ಗ್ರಾಹಕರಿಂದ ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತದಿಂದ ಚಾಲಕರಿಗೆ ಪಾವತಿಸಿದ ಮೊತ್ತ ಮತ್ತು ದಾಖಲಿಸಿದ ವೆಚ್ಚಗಳನ್ನು ಕಳೆಯಲಾಗಿದೆ.',
        'Customer receipts minus driver payments, fuel, miscellaneous expenses, and dumping charges.')))
    const cash = node('section')
    cash.className = 'finance-breakdown'
    cash.append(node('h2', t('ವಹಿವಾಟಿನ ದಿನಾಂಕದ ಪ್ರಕಾರ','By transaction date')))
    for (const key of ['receipt', 'payout', 'fuel', 'miscellaneous', 'dumping']) {
      cash.append(node('p', labels[key] + ' · ' + money(totals[key])))
    }
    cash.append(node('p', t('ಒಟ್ಟು ಕಾರ್ಯಾಚರಣೆಯ ವೆಚ್ಚ','Total operating expenses') + ' · ' + money(operatingExpenses)))
    const balances = node('section')
    balances.className = 'finance-breakdown'
    balances.append(node('h2', t('ಲೋಡ್ ದಿನಾಂಕದ ಪ್ರಕಾರ','By load date')),
      node('p', t('ಗ್ರಾಹಕರ ಶುಲ್ಕಗಳು ಮತ್ತು ಅಂತಿಮ ಮೊತ್ತಗಳು','Customer charges and settlements') + ' · ' + money(totals.charge)),
      node('p', labels.outstanding + ' · ' + money(totals.outstanding)),
      node('p', labels.overpayment + ' · ' + money(totals.overpayment)),
      node('p', t('ಚಾಲಕರಿಗೆ ಪಾವತಿಸಬೇಕಾದ ಬಾಕಿ','Driver pay outstanding') + ' · ' + money(driverOutstanding)))
    const unpaid = node('section')
    unpaid.className = 'unpaid-loads'
    unpaid.append(node('h2', t('ಪಾವತಿ ಬಾಕಿಯಿರುವ ಲೋಡ್‌ಗಳು','Unpaid loads')))
    const unpaidLoads = loads.filter(load => load.outstanding > 0)
    if (!unpaidLoads.length) unpaid.append(node('p', t('ಪಾವತಿ ಬಾಕಿಯಿರುವ ಲೋಡ್‌ಗಳಿಲ್ಲ.','No unpaid loads match these filters.')))
    for (const load of unpaidLoads) {
      const card = node('section')
      const heading = ['#' + load.id, load.load_day, load.tractor, load.customer].filter(Boolean).join(' · ')
      card.append(node('h3', heading),
        node('p', labels.charge + ' · ' + money(load.charge)),
        node('p', t('ಸ್ವೀಕರಿಸಿದ ಮೊತ್ತ','Already received') + ' · ' + money(load.received)),
        node('p', labels.outstanding + ' · ' + money(load.outstanding)), receiptForm(load))
      unpaid.append(card)
    }
    const panel = node('div')
    panel.className = 'finance-summary'
    panel.append(result, cash, balances, unpaid)
    return panel
  }
  function driverPayments(loads, range) {
    const panel = node('section')
    panel.append(node('h2', t('ಚಾಲಕರ ಪಾವತಿಗಳು','Driver payments')))
    if (!loads.length) panel.append(node('p', t('ಲೋಡ್‌ಗಳು ಇಲ್ಲ','No loads match these filters.')))
    if (loads.some(load => !Number.isSafeInteger(load.driver_id) ||
      !Number.isSafeInteger(load.tractor_id) || !Number.isSafeInteger(load.driver_paid) ||
      typeof load.driver !== 'string' || !Object.hasOwn(load, 'driver_pay'))) {
      const error = node('p', t('ಪಾವತಿ ವಿವರಗಳು ಲಭ್ಯವಿಲ್ಲ. ಸರ್ವರ್ ಮರುಪ್ರಾರಂಭಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
        'Payment details are unavailable. Restart the LoadLekka server and refresh.'))
      error.setAttribute('role', 'alert')
      panel.append(error)
      return panel
    }
    const groups = new Map()
    for (const load of loads) {
      const key = load.tractor_id + ':' + load.driver_id
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(load)
    }
    for (const records of groups.values()) {
      const [first] = records
      const group = node('section')
      const agreed = records.reduce((sum, load) => sum + (load.driver_pay ?? 0), 0)
      const recordedPaid = records.reduce((sum, load) => sum + load.driver_paid, 0)
      const balances = records.map(load => Math.max(0, (load.driver_pay ?? 0) - load.driver_paid))
      const amount = balances.reduce((sum, due) => sum + due, 0)
      const count = balances.filter(due => due > 0).length
      group.append(node('h3', first.tractor + ' · ' + first.driver),
        node('p', t('ಒಟ್ಟು ನಿಗದಿತ ಮೊತ್ತ','Total agreed pay') + ' · ' + money(agreed)),
        node('p', t('ಪಾವತಿಸಿದ ಮೊತ್ತ','Amount paid') + ' · ' + money(recordedPaid)),
        node('p', t('ಒಟ್ಟು ಬಾಕಿ','Total outstanding') + ' · ' + money(amount)),
        node('p', t('ಪಾವತಿ ಬಾಕಿ ಇರುವ ಲೋಡ್‌ಗಳು','Loads awaiting payment') + ' · ' + count))
      const overpaid = records.reduce((sum, load) => sum +
        (load.driver_pay === null ? 0 : Math.max(0, load.driver_paid - load.driver_pay)), 0)
      if (overpaid) group.append(node('p', t('ಹೆಚ್ಚುವರಿ ಪಾವತಿ','Overpaid across loads') + ' · ' + money(overpaid)))
      if (count) {
        const form = node('form')
        const payment = input('payment', 'number')
        payment.min = '0.01'
        payment.max = (amount / 100).toFixed(2)
        payment.step = '0.01'
        payment.placeholder = payment.max
        const pay = node('button', t('ಪಾವತಿ ದಾಖಲಿಸಿ','Record payment'))
        const status = node('p')
        status.setAttribute('role', 'status')
        const requestId = crypto.randomUUID()
        form.append(field(t('ಪಾವತಿ ಮೊತ್ತ (₹)','Payment amount (₹)'), payment), pay, status)
        form.onsubmit = async event => {
          event.preventDefault()
          const paid = Math.round(Number(payment.value) * 100)
          if (!confirm(t('ಪಾವತಿ ದಾಖಲಿಸಬೇಕೇ?', 'Record payment?') + ' ' + money(paid))) return
          pay.disabled = true
          payment.readOnly = true
          try {
            await api('owner/finance', { kind: 'settle_driver_amount', tractor: first.tractor_id,
              driver: first.driver_id, amount, count, payment: paid, request_id: requestId, ...range })
            await afterSave()
          } catch (err) { status.textContent = err.message; pay.disabled = false }
        }
        group.append(form)
      }
      panel.append(group)
    }
    return panel
  }
  return { loadPanel, fuelPanel, summary, driverPayments }
}

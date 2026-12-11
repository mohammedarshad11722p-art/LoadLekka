import { readFileSync } from 'node:fs'

const styles = readFileSync(new URL('./style.css', import.meta.url), 'utf8')
export function renderView(path, language) {
  const lang = language === 'en' ? 'en' : 'kn'
  const t = (kn, en) => lang === 'en' ? en : kn
  const suffix = lang === 'en' ? '?lang=en' : ''
  const views = {
    '/': {
      title: t("ಪ್ರವೇಶ", "Sign-in"), body: `<div class="intro"><h1>${t("ನಿಮ್ಮ ಲೋಡ್‌ಗಳ ಲೆಕ್ಕ.", "Your load register.")}</h1><p>${t("ಟ್ರ್ಯಾಕ್ಟರ್ ಲೋಡ್‌ಗಳು, ಪಾವತಿಗಳು ಮತ್ತು ಖರ್ಚುಗಳು ಒಂದೇ ಕಡೆ.", "Tractor loads, payments and expenses in one place.")}</p></div>
      <section class="sign-in-card"><h2>${t("ಲಾಗಿನ್ ಮಾಡಿ", "Sign in")}</h2><form id="login"><label>${t("ಬಳಕೆದಾರರ ಹೆಸರು", "Username")}<input required name="username" autocomplete="username"></label><label>${t("ಪಾಸ್‌ವರ್ಡ್", "Password")}<input required name="password" type="password" autocomplete="current-password"></label><button>${t("ಪ್ರವೇಶಿಸಿ", "Sign in")}</button></form><p role="status" id="message"></p></section>
      <nav class="preview-links" aria-label="Screen previews"><h2>${t("ಪೂರ್ವವೀಕ್ಷಣೆ", "Preview")}</h2><a href="/preview/driver${suffix}">${t("ಚಾಲಕರ ಪರದೆ", "Driver view")} <span aria-hidden="true">↗</span></a><a href="/preview/owner${suffix}">${t("ಮಾಲೀಕರ ಪರದೆ", "Owner view")} <span aria-hidden="true">↗</span></a></nav>`
    },
    '/preview/driver': {
      title: t("ಚಾಲಕರ ಪರದೆ", "Driver view"), body: `<a class="back" href="/${suffix}">← ${t("ಪ್ರವೇಶ", "Sign-in")}</a><p class="eyebrow">${t("ಪೂರ್ವವೀಕ್ಷಣೆ / ಚಾಲಕ", "Preview / Driver")}</p><h1>${t("ನನ್ನ ಲೋಡ್‌ಗಳು", "My loads")}</h1>
      <section><h2>${t("ಹೊಸ ಲೋಡ್", "New load")}</h2><p>${t("ಫೋಟೋ ಮತ್ತು ಕನ್ನಡ ಧ್ವನಿ ಟಿಪ್ಪಣಿಯೊಂದಿಗೆ ಲೋಡ್ ದಾಖಲಿಸಿ.", "Record a load with a photo and a Kannada voice note.")}</p>
      <details><summary>＋ ${t("ಲೋಡ್ ಸೇರಿಸಿ", "Add load")}</summary><p>${t("ಲೋಡ್ ದಾಖಲಿಸಲು ಚಾಲಕರ ಖಾತೆಗೆ ಟ್ರ್ಯಾಕ್ಟರ್ ನಿಯೋಜಿಸಬೇಕು.", "A tractor must be assigned to the driver before recording a load.")}</p></details></section>
      <section><h2>${t("ಇತ್ತೀಚಿನ ಲೋಡ್‌ಗಳು", "Recent loads")}</h2><p>${t("ತೋರಿಸಲು ಯಾವುದೇ ಲೋಡ್‌ಗಳಿಲ್ಲ.", "No loads to display.")}</p></section>`
    },
    '/preview/owner': {
      title: t("ಲೋಡ್‌ಗಳ ದಾಖಲೆ", "Load register"), body: `<a class="back" href="/${suffix}">← ${t("ಪ್ರವೇಶಕ್ಕೆ ಹಿಂತಿರುಗಿ", "Back to sign-in")}</a><p class="eyebrow">${t("ಪೂರ್ವವೀಕ್ಷಣೆ / ಮಾಲೀಕ", "PREVIEW / OWNER")}</p><h1>${t("ಲೋಡ್‌ಗಳ ದಾಖಲೆ", "Load register")}</h1>
      <section><h2>${t("ದಾಖಲೆಯ ಆಯ್ಕೆಗಳು", "Register filters")}</h2><div class="filters"><label>${t("ಟ್ರ್ಯಾಕ್ಟರ್", "Tractor")}<select><option>${t("ಎಲ್ಲಾ ಟ್ರ್ಯಾಕ್ಟರ್‌ಗಳು", "All tractors")}</option></select></label><label>${t("ಗ್ರಾಹಕರ ಪಾವತಿ", "Customer payment")}<select><option>${t("ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು", "All states")}</option><option>${t("ದರ ನಿಗದಿಯಾಗಿಲ್ಲ", "Charge not set")}</option><option>${t("ಪಾವತಿಯಾಗಿಲ್ಲ", "Unpaid")}</option><option>${t("ಭಾಗಶಃ ಪಾವತಿಯಾಗಿದೆ", "Partially paid")}</option><option>${t("ಪಾವತಿಯಾಗಿದೆ", "Paid")}</option></select></label><label>${t("ಪ್ರಾರಂಭದ ದಿನಾಂಕ", "From date")}<input type="date"></label><label>${t("ಕೊನೆಯ ದಿನಾಂಕ", "To date")}<input type="date"></label></div></section>
      <section><h2>${t("ಲೋಡ್‌ಗಳು", "Loads")}</h2><p>${t("ಈ ಪೂರ್ವವೀಕ್ಷಣೆಯಲ್ಲಿ ಯಾವುದೇ ಲೋಡ್‌ಗಳಿಲ್ಲ.", "No loads to display in this preview.")}</p></section>`
    }
  }
  if (!Object.hasOwn(views, path)) return null
  const { title, body } = views[path]
  const masthead = `<header><a class="brand" href="/${suffix}" lang="en"><b aria-hidden="true">LL</b>LoadLekka</a><div class="languages"><a lang="kn" href="${path}?lang=kn" ${lang === 'kn' ? 'aria-current="true"' : ''}>ಕನ್ನಡ</a><a lang="en" href="${path}?lang=en" ${lang === 'en' ? 'aria-current="true"' : ''}>English</a></div></header>`
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · LoadLekka</title><style>${styles}</style></head><body>${masthead}<main${path === '/' ? ' class="sign-in-layout"' : ''}>${body}</main><script type="module" src="/accounts.js"></script></body></html>`
}

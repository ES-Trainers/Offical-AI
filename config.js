/* ES Trainers AI: runtime configuration. PUBLIC FILE: never put passwords, API secrets, tokens or AI keys here. */
window.ES_AI_CONFIG = Object.assign({
  // URL of the SEPARATE ES Trainers AI Google Apps Script web app (ai-backend.gs + aifiredata.gs), ending in /exec. An Apps Script deployment URL is not a secret.
  // Empty = not deployed: the assistant answers FAQs only and says live tournament data is not connected. Never point this at the payment/registration script.
  AI_BACKEND_URL: "https://script.google.com/macros/s/AKfycbyyQxCU5evRuj1ySvYHQGVA2Uuezk_yBLX5PuubQP3o24phL0JzUPrJH_x5W9KwG80/exec",
  // Synthetic tournaments and teams for development without a backend. Never enable on the production website.
  DEMO_DATA: false
}, window.ES_AI_CONFIG || {});

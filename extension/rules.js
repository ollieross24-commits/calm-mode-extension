// Decisions only: no DOM, no chrome APIs. Loaded as a content script and by the tests.
// English-only guesses. The safety check runs first and wins over every hide rule.
globalThis.CalmRules = (() => {
  const PROTECTED_TEXT = new RegExp([
    // cookies, consent, legal, privacy
    'cookie', 'consent', 'gdpr', '\\bccpa\\b', 'your (privacy|data) (choices|rights|settings)', 'do not sell',
    '(updated?|changes? to|new) (our |the )?(terms|privacy)', '(terms|privacy policy)[^.]{0,30}(changed|updated)',
    '\\baccept\\b', '\\bi agree\\b', 'legal notice', 'disclaimer',
    // security, fraud, errors, warnings
    'security', '\\bsecure your\\b', 'fraud', 'scam', 'phishing', 'suspicious', 'unusual (activity|sign|log)',
    'unauthori[sz]ed', 'compromised', 'breach', 'virus', 'malware', '\\berrors?\\b', 'warning', 'caution', 'danger',
    'failed', 'declined', 'invalid', '\\bexpired\\b', 'went wrong', 'not (saved|sent|completed)', 'unable to',
    'connection (lost|problem)', '\\boffline\\b', 'emergency', 'recall(ed)?', '\\balert\\b',
    // sign-in, payment, account
    'sign[ -]?in\\b', 'signed (in|out)', 'log[ -]?(in|on|out)\\b', 'logged (in|out)', 'password', 'passcode',
    'one[- ]time', 'verification', 'verify', '(security|confirmation|access) code', 'two[- ]factor', 'captcha',
    'payment', 'checkout', 'check out now', 'card number', '\\bcvv\\b', '\\bcvc\\b', 'billing', 'invoice', 'overdue',
    'your (account|order|subscription|plan|membership|card|bank)',
    // age checks
    '\\bage\\b', 'years (old|of age)', '(over|under|at least) (13|16|18|19|21)\\b', '(18|19|21)\\s?\\+', 'date of birth',
    // real deadlines
    'session', 'time[ds]?[ -]?out', '\\bexams?\\b', '\\bquiz', '\\btest\\b', 'assignment', 'submit', 'deadline', '\\bdue\\b',
    'auction', '\\bbid(s|ding)?\\b', 'tickets?', '\\bseats?\\b', 'reserv(ed|ation)', '\\bheld\\b', '\\bhold(ing)?\\b',
    'booking', 'appointment', 'flight', 'check[- ]in', 'registration', 'polls?\\b', 'voting', 'application',
  ].join('|'), 'i');

  const PROTECTED_ATTRS = /cookie|consent|gdpr|onetrust|didomi|truste|cookiebot|error|warn|alert|security|fraud|log[-_]?in|sign[-_]?in|auth|passw|captcha|checkout|payment|age[-_]?(gate|verif|check)|legal/i;

  const POPUP = /subscribe|newsletter|sign up (and|to|for|now)|\d+\s?% off|discount|coupon|promo code|free (shipping|delivery|gift)|(exclusive|special|limited[- ]time) (offer|deal)|join (our|the) (list|club|community|family|newsletter)|before you (go|leave)|don['’]t miss|(get|download) (our|the) app/i;

  const STOCK = /\b(only|just) \d+ (items? )?(left|remaining|in stock|available)\b|\b\d+ left in stock\b|\blow (in |on )?stock\b|selling (fast|out)|almost (gone|sold out)|in high demand|\b\d+ (other )?(people|others|shoppers|visitors|customers)( are)?( currently| also)? (viewing|looking|watching|browsing)|\b\d+ (sold|bought|purchased) (in|within) the (last|past)|\b\d+ (people|shoppers) (have )?(this |it )?in (their )?(cart|basket)/i;

  const CLOCK = /\b\d{1,2}(:[0-5]\d){1,2}\b|\b\d+\s?(d|h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)\b/i;
  const SALES = /\bsale\b|offer|\bdeals?\b|discount|% off|\bprices?\b|hurry|order (with)?in|free (shipping|delivery)|promo|coupon|savings|\bsave\b/i;

  // info: { text, context, attrs, roles: [], guarded }
  // guarded = a password, payment or code field, a form, or something else the page scan marks as off limits.
  function isProtected({ text = '', context = '', attrs = '', roles = [], guarded = false }) {
    return guarded
      || roles.some((r) => r === 'alert' || r === 'alertdialog' || r === 'assertive')
      || PROTECTED_TEXT.test(`${text} ${context}`)
      || PROTECTED_ATTRS.test(attrs);
  }

  function isMarketingPopup(info) {
    return !isProtected(info) && info.overlay === true && info.text.length <= 600 && POPUP.test(info.text);
  }

  function urgencyKind(info) {
    // Never take a price away with the message.
    if (isProtected(info) || info.text.length > 160 || /[$£€]\s?\d/.test(info.text)) return null;
    if (STOCK.test(info.text)) return 'stock';
    // A clock alone is never enough: it must also be selling something.
    if (CLOCK.test(info.text) && SALES.test(info.text)) return 'countdown';
    return null;
  }

  // Cart, sign-in, payment and account pages are left completely alone.
  const sensitivePath = (path) => /(^|[/_-])(checkout|cart|basket|pay(ment)?s?|billing|log-?in|sign-?in|sign-?up|auth|account|password|verify|security)([/_.-]|$)/i.test(path);

  const isEnglish = (lang) => !lang || /^en\b/i.test(lang);

  // Chrome match patterns ignore the port.
  const sitePattern = (url) => {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null;
  };

  const siteIsOn = (patterns, url) => patterns.some((p) => {
    const m = /^(\*|https?):\/\/([^/]+)\//.exec(p);
    if (p === '<all_urls>') return true;
    if (!m) return false;
    const u = new URL(url);
    const scheme = m[1] === '*' || `${m[1]}:` === u.protocol;
    const host = m[2] === '*' || m[2] === u.hostname || (m[2].startsWith('*.') && `.${u.hostname}`.endsWith(m[2].slice(1)));
    return scheme && host;
  });

  return { isProtected, isMarketingPopup, urgencyKind, sensitivePath, isEnglish, sitePattern, siteIsOn };
})();

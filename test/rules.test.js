import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';

const R = globalThis.CalmRules;
const popup = (text, more = {}) => R.isMarketingPopup({ text, overlay: true, ...more });

test('marketing pop-ups need an overlay and marketing words', () => {
  assert.ok(popup('Subscribe to our newsletter'));
  assert.ok(popup('Get 15% off your first order'));
  assert.ok(popup('Before you go, download our app'));
  assert.ok(!popup('Chat with us'));
  assert.ok(!R.isMarketingPopup({ text: 'Subscribe to our newsletter', overlay: false }));
  assert.ok(!popup(`Subscribe ${'x'.repeat(700)}`));
});

test('urgency: low stock and viewers, and clocks only when selling', () => {
  for (const text of ['Only 2 left', 'Only 3 items left in stock', '27 people are viewing this', 'Selling fast!', '40 sold in the last 24 hours']) {
    assert.equal(R.urgencyKind({ text }), 'stock', text);
  }
  assert.equal(R.urgencyKind({ text: 'Sale ends in 09:59' }), 'countdown');
  assert.equal(R.urgencyKind({ text: 'Order within 2 hrs 5 mins' }), 'countdown');
  assert.equal(R.urgencyKind({ text: 'Ends in 09:59' }), null);
  assert.equal(R.urgencyKind({ text: 'Sale $19, only 2 left' }), null);
  assert.equal(R.urgencyKind({ text: 'The shop opens at 09:00' }), null);
});

test('the safety check wins over every hide rule', () => {
  const words = [
    'cookie', 'consent', 'security', 'fraud', 'error', 'warning', 'payment failed', 'sign in', 'log in', 'password',
    'verification code', 'checkout', 'are you over 18', 'age', 'your account', 'we updated our terms', 'session',
    'timed out', 'exam', 'auction', 'ticket', 'reservation', 'deadline', 'seats', 'accept',
  ];
  for (const word of words) {
    assert.ok(!popup(`Subscribe: ${word}`), word);
    assert.equal(R.urgencyKind({ text: `Only 2 left ${word}` }), null, word);
    assert.equal(R.urgencyKind({ text: 'Only 2 left', context: word }), null, `context ${word}`);
  }
  for (const info of [{ roles: ['alert'] }, { roles: ['alertdialog'] }, { roles: ['assertive'] }, { guarded: true }, { attrs: 'CookieBanner' }, { attrs: 'form-error' }]) {
    assert.ok(!popup('Subscribe', info), JSON.stringify(info));
    assert.equal(R.urgencyKind({ text: 'Only 2 left', ...info }), null);
  }
});

test('sensitive pages, language and site patterns', () => {
  for (const path of ['/checkout', '/cart', '/en/login', '/user/sign-in', '/account/settings', '/pay']) assert.ok(R.sensitivePath(path), path);
  for (const path of ['/', '/shop.html', '/payload-news', '/cartoons']) assert.ok(!R.sensitivePath(path), path);
  assert.ok(R.isEnglish('en-CA') && R.isEnglish('') && !R.isEnglish('de'));
  assert.equal(R.sitePattern('http://localhost:4180/a?b'), 'http://localhost/*');
  assert.equal(R.sitePattern('chrome://extensions'), null);
  assert.ok(R.siteIsOn(['http://localhost/*'], 'http://localhost:1/x'));
  assert.ok(R.siteIsOn(['https://*.example.com/*'], 'https://shop.example.com/'));
  assert.ok(R.siteIsOn(['*://*/*'], 'https://a.test/'));
  assert.ok(!R.siteIsOn(['https://example.com/*'], 'http://example.com/'));
  assert.ok(!R.siteIsOn(['https://*.example.com/*'], 'https://badexample.com/'));
  assert.ok(!R.siteIsOn([], 'https://example.com/'));
});

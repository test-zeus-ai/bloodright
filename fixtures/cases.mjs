const click = (css, timeoutMs = 650, waitUntil) => ({op: 'click', css, timeoutMs, ...(waitUntil ? {waitUntil} : {})});
const expect = (css, text, timeoutMs = 350) => ({op: 'expectVisibleText', css, text, timeoutMs});
const fill = (css, value, timeoutMs = 650) => ({op: 'fill', css, value, timeoutMs});
const value = (css, text) => ({op: 'expectValue', css, value: text});
const pass = (scenario, steps, events = [], extra = {}) => ({scenario, steps, events, result: 'PASS', ...extra});
const fail = (scenario, steps, reason, events = [], extra = {}) => ({scenario, steps, events, result: 'FAIL', reason, ...extra});
export const core = [
  fail('fieldset', [click('#target')], 'ACTION_TIMEOUT'),
  pass('delayed-enable', [click('#target', 1500)], ['enabled','target']),
  fail('aria-disabled', [click('#target')], 'ACTION_TIMEOUT'),
  fail('zero-area', [expect('#zero','Approved')], 'ASSERTION_TIMEOUT'),
  fail('delayed-navigation', [click('#target', 2500, 'domcontentloaded'), expect('#result','Approved')], 'ASSERTION_TIMEOUT', ['target']),
  fail('overlay', [click('#target')], 'ACTION_TIMEOUT'),
  pass('moving', [click('#target', 1500)], ['stopped','target']),
  pass('replaced', [click('#target', 1500)], ['replaced','new']),
  fail('ambiguous', [click('.match')], 'STRICT_LOCATOR'),
  fail('readonly', [fill('#target','modified')], 'ACTION_TIMEOUT'),
  fail('network', [], 'NAVIGATION_NETWORK'),
  {scenario: 'cancel', steps: [], events: [], result: 'ERROR', reason: 'CANCELLED', cancel: 'step:goto', cancelDelay: 80},
];
export const variants = [
  pass('legend', [click('#legend')], ['legend']),
  pass('zero-area', [expect('#positive','Approved')]),
  pass('delayed-navigation', [click('#target', 2500, 'domcontentloaded'), expect('#result','Declined')], ['target']),
  pass('overlay-removes', [click('#target', 1500)], ['uncovered','target']),
  fail('http', [], 'NAVIGATION_HTTP'),
  pass('unicode', [fill('#name','fixture-秘密-🎯'), value('#name','fixture-秘密-🎯'),
    {op:'readText',css:'#echo'}, {op:'screenshot',name:'redacted'}, fill('#name',''), value('#name','')], ['input','input'],
    {redaction: 'fixture-秘密-🎯'}),
  pass('hash', [click('#target', 2200, 'domcontentloaded'), expect('#result','After')], ['target']),
  pass('reload', [click('#target', 2200, 'load'), expect('#result','Loaded')], ['target']),
  fail('scope', [click('#inside', 330)], 'ACTION_TIMEOUT'),
  {scenario: 'navigation-cancel', steps: [click('#target', 5000, 'load')], events: ['target'],
    result: 'UNKNOWN', reason: 'CANCELLED', cancel: 'dispatch:click', cancelDelay: 110},
];
// Each case reproduces a defect found in QA of 0.1.0-rc.1.
export const regressions = [
  pass('label-for', [click('#target'), expect('#result','on')], ['change']),
  pass('slow-image', [click('#target', 1500), expect('#result','Done')], ['target']),
  pass('link-download', [click('#target', 1500), expect('#result','Done')], ['target']),
  pass('link-no-content', [click('#target', 1500), expect('#result','Done')], ['target']),
  pass('dialogs', [click('#target', 1500), expect('#result','no')], ['target'], {evidence: 'dialog=alert:dismissed;dialog=confirm:dismissed'}),
  pass('rerender', [click('#target', 3000), expect('#result','Done')], ['target']),
  fail('number', [fill('#target','12')], 'ACTION_TIMEOUT'),
  pass('overlap', [fill('#a','Robin'), fill('#b','Robin Gupta'), {op:'readText',css:'#echo'}], [], {evidence: '[redacted]'}),
  pass('mask', [fill('#name','AAAA-1111'), {op:'screenshot',name:'first'}, fill('#name','WWWW-8888'), {op:'screenshot',name:'second'}], [],
    {identical: ['first','second']}),
  {scenario: 'artifact-exists', steps: [click('#target'), {op:'screenshot',name:'taken'}], events: [], result: 'INVALID',
    reason: 'ARTIFACT_EXISTS', invalid: true, occupied: 'taken'},
];
export const booking = ['zero', 'one', 'two', 'unavailable'].map((suffix, index) => ({
  scenario: 'booking-' + suffix,
  steps: [
    {op: 'fill', testId: 'booking-name', value: 'Fixture Customer', timeoutMs: 1500},
    {op: 'click', testId: 'confirm-now', timeoutMs: 1500},
    expect('#result', 'Booked', 1800),
  ],
  events: ['confirm'],
  result: ['FAIL', 'PASS', 'FAIL', 'UNKNOWN'][index],
  reason: ['RECORD_CONTRADICTED', 'COMPLETE', 'RECORD_CONTRADICTED', 'VERIFIER_UNAVAILABLE'][index],
  rows: [0, 1, 2, 0][index],
  verify: true,
}));

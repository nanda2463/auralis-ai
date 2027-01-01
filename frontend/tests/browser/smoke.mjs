import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = process.env.AURALIS_QA_URL;
assert.match(base || '', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/, 'Start a local Vite server and set AURALIS_QA_URL');
await mkdir(new URL('./release/', import.meta.url), { recursive: true });
const browser = await chromium.launch({
  channel: process.env.QA_BROWSER || 'chrome',
  headless: true, args: ['--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });
const user = { id: 1, name: 'Alex', email: 'alex@example.test', isVerified: true };
const provider = { id: 21, name: 'Fixture NVIDIA', providerType: 'nvidia', isDefault: true, hasApiKey: true };
const models = [
  { id: 31, providerId: 21, modelId: 'fixture-primary', label: 'Fixture primary' },
  { id: 32, providerId: 21, modelId: 'fixture-alternate', label: 'Fixture alternate' },
];
let selection = { providerId: 21, modelId: 'fixture-primary' };
const readiness = { activeSource: 'provider', activeModelId: 'fixture-primary', onboardingCompleted: true, cloud: { available: true, configured: true }, localLlm: { available: false } };
const calls = [];
const checks = [];
const record = result => { checks.push(result); console.log('PASS', result); };
await context.route('**/api/**', async route => {
  const request = route.request();
  const path = new URL(request.url()).pathname;
  const method = request.method();
  const headers = request.headers();
  let body;
  if (headers['content-type']?.includes('application/json')) body = request.postDataJSON();
  calls.push({ path, method, body, contentType: headers['content-type'] });
  if (path === '/api/ai-providers/routing' && method === 'PUT') selection = body.taskRouting.generalAssistant;
  const data = ({
    '/api/auth/register': { email: user.email, resendCooldownSeconds: 60 },
    '/api/auth/login': { user, token: 'synthetic-session' },
    '/api/auth/me': { user },
    '/api/ai/initialize': readiness,
    '/api/ai/status': readiness,
    '/api/ai-providers': { providers: [provider], models, selection, settings: {} },
    '/api/ai/chat': { reply: 'This is the fixture chat response.', model: selection.modelId, provider: provider.name },
    '/api/study/resources': { resources: [] },
    '/api/study/resources/upload': { resource: { id: 8, title: 'qa.txt' } },
    '/api/focus/start': { session: { id: 71 } },
    '/api/focus/history': { sessions: [] },
    '/api/environments/preferences': { preferences: {}, presets: [] },
  })[path] || {};
  await route.fulfill({ json: { success: true, requiresVerification: path === '/api/auth/register', data } });
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const requestFor = (path, method = 'POST') => calls.find(call => call.path === path && call.method === method);
page.setDefaultTimeout(8000);
page.setDefaultNavigationTimeout(8000);

try {
  await page.goto(base);
  await page.getByRole('heading', { name: /learn deeply/i }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await page.keyboard.press('Tab');
  assert.match(await page.evaluate(() => document.activeElement.textContent), /skip to content/i);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'landing-main');
  assert.equal(await page.locator('.workspace-preview').evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Focus Mode' }).click();
  assert.equal(new URL(page.url()).hash, '#focus');
  record('320px landing layout, keyboard skip link, section navigation, and reduced motion');
  await page.getByRole('button', { name: 'Get help from Auralis' }).click();
  await page.getByRole('dialog').waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Quick question' }).count(), 0);
  await page.keyboard.press('Escape');
  record('Signed-out companion shows guidance without AI requests');

  for (const [filename, width, height] of [['homepage-mobile.png', 390, 844], ['homepage.png', 1440, 960]]) {
    await page.setViewportSize({ width, height });
    const picture = page.locator('.landing-environment img');
    await picture.scrollIntoViewIfNeeded();
    await picture.evaluate(image => image.decode());
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1800))]));
    await page.screenshot({ path: fileURLToPath(new URL('./release/' + filename, import.meta.url)), fullPage: true });
  }
  record('Homepage screenshots include decoded environment artwork');

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Get started' }).click();
  await page.waitForURL('**/signup');
  await page.getByLabel('Full Name').fill(user.name);
  await page.getByLabel('Email Address').fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('SyntheticPass4!');
  await page.getByLabel('Confirm Password').fill('SyntheticPass4!');
  await page.getByRole('button', { name: 'Create Account' }).click();
  await page.waitForURL('**/verify-otp');
  await page.getByRole('textbox', { name: 'Verification digit 1' }).fill('123456');
  await page.locator('form button[type=submit]').click();
  await page.waitForURL('**/login');
  assert.equal(requestFor('/api/auth/register').body.email, user.email);
  assert.equal(requestFor('/api/auth/verify-otp').body.otp, '123456');
  await page.getByRole('heading', { name: 'Sign in to Auralis AI' }).waitFor();
  await page.getByRole('button', { name: 'Show password' }).click();
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  const loginEmail = page.getByLabel('Email Address');
  const loginPassword = page.getByLabel('Password', { exact: true });
  await loginEmail.pressSequentially(user.email);
  await loginPassword.pressSequentially('SyntheticPass4!');
  assert.equal(await loginEmail.inputValue(), user.email);
  assert.equal(await loginPassword.inputValue(), 'SyntheticPass4!');
  await loginPassword.press('Enter');
  await page.waitForURL('**/dashboard');
  assert.equal(requestFor('/api/auth/login').body.email, user.email);
  record('Signup, OTP submission, sign-in, and password toggle');

  const orb = page.locator('.study-orbit canvas');
  await orb.waitFor();
  // Compare only the opaque face. The scene behind the canvas moves independently.
  const snapshot = async name => {
    const box = await orb.boundingBox();
    return page.screenshot({
      clip: { x: Math.round(box.x + box.width / 2) - 48, y: Math.round(box.y + box.height / 2) - 33, width: 96, height: 66 },
      path: fileURLToPath(new URL('./release/' + name + '.png', import.meta.url)),
    });
  };
  assert.equal(await page.getByRole('button', { name: /orb animation/ }).count(), 0);
  await page.mouse.move(30, 170);
  await page.waitForTimeout(550);
  const left = await snapshot('pearl-left');
  await page.mouse.move(1390, 170);
  await page.waitForTimeout(550);
  assert.ok(!left.equals(await snapshot('pearl-right')), 'Eyes respond outside the orb');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(1100);
  const first = await snapshot('pearl-glance');
  await page.waitForTimeout(850);
  assert.ok(!first.equals(await snapshot('pearl-hover')), 'The pearl moves without input');
  const center = await orb.boundingBox();
  await page.mouse.move(center.x + 100, center.y + 100);
  await page.mouse.down();
  await page.mouse.move(center.x + 128, center.y + 100, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await orb.click();
  await page.getByRole('dialog', { name: 'Ask Auralis' }).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(320);
  await snapshot('pearl-greeting');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  record('Home orb follows the dashboard pointer and plays without a button');

  await page.goto(base + '/');
  await page.getByRole('link', { name: 'Open Study Studio' }).click();
  await page.waitForURL('**/study');
  await page.locator('.study-orbit').waitFor({ state: 'detached' });
  const upload = page.waitForResponse(res => new URL(res.url()).pathname === '/api/study/resources/upload');
  await page.locator('input[type=file]').setInputFiles({ name: 'qa.txt', mimeType: 'text/plain', buffer: Buffer.from('Cell biology notes') });
  await upload;
  assert.match(requestFor('/api/study/resources/upload').contentType, /multipart\/form-data/i);
  record('Signed-in Study Studio link and multipart document upload');

  const switchPanel = name => page.getByRole('group', { name: 'Studio layout' })
    .getByRole('button', { name, exact: true }).click();
  const question = page.locator('.studio-paper textarea').first();
  await switchPanel('Workspace');
  await question.fill('Explain osmosis');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 840 });
    for (const name of ['Tutor', 'Library', 'Workspace']) {
      await switchPanel(name);
      await page.locator('.studio-' + name.toLowerCase()).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, name + ' at ' + width);
    }
    assert.equal(await question.inputValue(), 'Explain osmosis');
  }
  await page.getByLabel('More study tools').selectOption('focus');
  await page.getByRole('heading', { name: 'Study Focus Sessions' }).waitFor();
  await page.setViewportSize({ width: 1440, height: 960 });
  record('Studio panel switching, draft persistence, timer access and five viewport widths');

  await page.goto(base + '/');
  await page.getByRole('link', { name: 'Open Focus Mode' }).click();
  await page.getByRole('button', { name: 'Begin Session' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(() => /24:4[0-8]/.test(document.body.innerText), undefined, { timeout: 18000 });
  const completion = page.waitForResponse(res => new URL(res.url()).pathname === '/api/focus/complete');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await completion;
  await page.getByRole('button', { name: 'Begin Session' }).waitFor();
  assert.equal(requestFor('/api/focus/complete','PUT').body.sessionId, 71);
  record('Focus Mode start, pause, resume, and stop');

  await page.goto(base + '/chat');
  await page.locator('select').filter({ has: page.locator('option[value="provider"]') }).selectOption('provider');
  await page.locator('select').filter({ has: page.locator('option[value="32"]') }).selectOption('32');
  await page.waitForFunction(() => [...document.querySelectorAll('select')].some(el => el.value === '32'));
  await page.reload();
  await page.waitForFunction(() => [...document.querySelectorAll('select')].some(el => el.value === '32'));
  const prompt = page.getByPlaceholder(/Ask anything/);
  await prompt.fill('What is ATP?');
  await prompt.press('Enter');
  await page.getByText('This is the fixture chat response.', { exact: true }).waitFor();
  assert.equal(requestFor('/api/ai/chat').body.providerId, 21);
  assert.equal(requestFor('/api/ai/chat').body.model, 'fixture-alternate');
  record('BYOK model selection, reload persistence, and chat response');

  const companion = page.locator('.companion-trigger');
  const dialog = page.getByRole('dialog', { name: 'Ask Auralis' });
  await companion.click();
  await dialog.getByRole('textbox', { name: 'Quick question' }).fill('Explain photosynthesis');
  await dialog.getByRole('textbox', { name: 'Quick question' }).press('Enter');
  await dialog.getByText('This is the fixture chat response.').waitFor();
  await dialog.screenshot({path: fileURLToPath(new URL('./release/companion.png', import.meta.url))});
  assert.deepEqual(calls.filter(c => c.path === '/api/ai/chat').at(-1).body.messages,
    [{ role: 'user', content: 'Explain photosynthesis' }]);
  await dialog.getByLabel('Close companion').click();
  await companion.click();
  assert.equal(await dialog.getByText('Explain photosynthesis').count(), 0);
  await page.keyboard.press('Escape');
  record('Quick chat uses only submitted messages and clears on close');

  await page.keyboard.press('Control+k');
  await page.getByLabel('Search workspace modules').waitFor();
  await page.getByRole('button', { name: 'Close workspace search' }).click();
  await page.getByLabel('Search workspace modules').waitFor({ state: 'hidden' });
  record('Workspace search open and close');

  await page.evaluate(() => localStorage.setItem('auralis-theme-v2', 'light'));
  await page.goto(base);
  await page.getByRole('heading', { name: /learn deeply/i }).waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('.landing').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(245, 241, 232)');
  record('Homepage honors the saved light theme');

  assert.deepEqual(errors, []);
  console.log('All browser smoke checks passed.');
} catch(error) {
  console.error(error.message);
  console.error('Last URL', page.url());
  console.error('API calls', calls.map(({method,path}) => method + ' ' + path));
  process.exitCode = 1;
} finally {
  await writeFile(new URL('./release/smoke.json', import.meta.url), JSON.stringify({checks, errors}, null, 2));
  await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 3000))]);
  process.exit(process.exitCode || 0);
}

import { expect, test, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';

const SHOTS = 'test-results/screenshots';
mkdirSync(SHOTS, { recursive: true });

/** Read a whole IndexedDB object store from the page. */
async function readStore<T = Record<string, unknown>>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(
    (name) =>
      new Promise<T[]>((resolve, reject) => {
        const req = indexedDB.open('hostelsplit');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const tx = req.result.transaction(name, 'readonly');
          const all = tx.objectStore(name).getAll();
          all.onsuccess = () => {
            resolve(all.result as T[]);
            req.result.close();
          };
          all.onerror = () => reject(all.error);
        };
      }),
    store,
  );
}

async function go(page: Page, hash: string) {
  await page.goto(`/#${hash}`);
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page should not scroll horizontally').toBeLessThanOrEqual(1);
}

async function addUser(page: Page, name: string) {
  await page.getByLabel('Add a person').fill(name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.user-card', { hasText: name })).toBeVisible();
}

async function startExpense(page: Page, amount: string, title: string) {
  await go(page, '/add');
  await expect(page.getByRole('heading', { name: 'Add expense' })).toBeVisible();
  await page.getByLabel('Total amount').fill(amount);
  await page.getByLabel('What was it for?').fill(title);
}

const shares = (page: Page) => page.locator('.preview-col .share-row');

async function suggestion(page: Page, text: string) {
  return page.locator('.debt', { hasText: text });
}

test('complete workflow: users, splits, settlements, edits, persistence, filters, backup', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';

  /* 1. First launch creates YOU */
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await expect(page.getByText('Hi YOU')).toBeVisible();
  await expect(page.getByText('Welcome to Hisaabio')).toBeVisible();
  let users = await readStore<{ id: string; name: string; isDefault: boolean }>(page, 'users');
  expect(users).toHaveLength(1);
  expect(users[0]).toMatchObject({ id: 'you', name: 'YOU', isDefault: true });
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-01-first-launch.png`, fullPage: true });

  /* 2. Add users with stable unique IDs; duplicates are prevented */
  await go(page, '/users');
  for (const n of ['User 1', 'User 2', 'User 3']) await addUser(page, n);
  await page.getByLabel('Add a person').fill('  user 1 ');
  await expect(page.getByText('is already added')).toBeVisible();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.user-card')).toHaveCount(4);
  users = await readStore(page, 'users');
  expect(users).toHaveLength(4);
  expect(new Set(users.map((u) => u.id)).size).toBe(4);
  const idOf = (n: string) => users.find((u) => u.name === n)!.id;
  const u1 = idOf('User 1');
  await page.getByLabel('Add a person').fill('');

  /* 3a. Equal split: ₹100 among YOU, User 1, User 2 → 33.34 / 33.33 / 33.33 */
  await startExpense(page, '100', 'Dinner');
  await page.getByRole('group', { name: /Who shares it/ }).getByRole('button', { name: /User 3/ }).click();
  await expect(shares(page)).toHaveCount(3);
  await expect(shares(page).nth(0)).toContainText('YOU');
  await expect(shares(page).nth(0)).toContainText('₹33.34');
  await expect(shares(page).nth(1)).toContainText('₹33.33');
  await expect(shares(page).nth(2)).toContainText('₹33.33');
  await expect(page.locator('.alloc.ok')).toContainText('Matches total');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-02-add-expense-equal.png`, fullPage: true });
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByRole('heading', { name: 'Dinner' })).toBeVisible();
  await expect(page.locator('.share-row')).toHaveCount(3);

  /* 3b. Custom amounts with validation: 20 / 40 / 40 */
  await startExpense(page, '100', 'Groceries');
  await page.getByRole('group', { name: /Who shares it/ }).getByRole('button', { name: /User 3/ }).click();
  await page.getByRole('group', { name: 'How to split' }).getByRole('button', { name: 'By amount' }).click();
  await page.getByLabel("YOU's share in rupees").fill('20');
  await page.getByLabel("User 1's share in rupees").fill('40');
  await page.getByLabel("User 2's share in rupees").fill('30');
  await expect(page.locator('.alloc.bad')).toContainText('₹10 left');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByText('Please fix the boxes marked in red.')).toBeVisible();
  await expect(page.getByText('The parts add up to less than the total.')).toBeVisible();
  await page.getByLabel("User 2's share in rupees").fill('40');
  await expect(page.locator('.alloc.ok')).toContainText('Matches total');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByRole('heading', { name: 'Groceries' })).toBeVisible();

  /* 3c. Percentage split must total 100%; paid by User 1 */
  await startExpense(page, '300', 'Electricity bill');
  await page.getByRole('radiogroup', { name: 'Who paid?' }).getByRole('radio', { name: /User 1/ }).click();
  await page.getByRole('group', { name: 'How to split' }).getByRole('button', { name: 'By %' }).click();
  await page.getByLabel("YOU's percentage").fill('50');
  await page.getByLabel("User 1's percentage").fill('30');
  await page.getByLabel("User 2's percentage").fill('10');
  await page.getByLabel("User 3's percentage").fill('5');
  await expect(page.locator('.alloc.bad')).toContainText('5% left');
  await page.getByLabel("User 3's percentage").fill('10');
  await expect(page.locator('.alloc.ok')).toContainText('Matches total');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByRole('heading', { name: 'Electricity bill' })).toBeVisible();

  /* 4. Every stored expense's shares equal its total */
  let expenses = await readStore<{ id: string; title: string; amount: number; shares: { amount: number }[] }>(page, 'expenses');
  expect(expenses).toHaveLength(3);
  for (const e of expenses) expect(e.shares.reduce((a, s) => a + s.amount, 0)).toBe(e.amount);

  /* 5. Unsaved-changes guard */
  await startExpense(page, '55', 'Half typed');
  await page.locator('a[href="#/users"]:visible').first().click();
  await expect(page.getByText('Leave without saving?')).toBeVisible();
  await page.getByRole('button', { name: 'Stay', exact: true }).click();
  await expect(page.getByLabel('What was it for?')).toHaveValue('Half typed');
  await page.getByRole('button', { name: 'Cancel' }).last().click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByLabel('What was it for?')).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  /* 6. Settle Up: fewest payments, "Everyone" selected by default */
  // Nets: YOU −3.34, User 1 +136.67, User 2 −103.33, User 3 −30
  await go(page, '/settlements');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#settle-user')).toHaveValue('all');
  await expect(page.getByText('Person by person')).toHaveCount(0);
  await expect(page.locator('.debt')).toHaveCount(3);
  await expect(await suggestion(page, 'User 2 → User 1')).toContainText('₹103.33');
  await expect(await suggestion(page, 'User 3 → User 1')).toContainText('₹30');
  await expect(await suggestion(page, 'YOU → User 1')).toContainText('₹3.34');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-03-settlements.png`, fullPage: true });
  // Viewing suggestions changes nothing.
  await page.reload();
  await expect(await suggestion(page, 'YOU → User 1')).toContainText('₹3.34');
  expect(await readStore(page, 'settlements')).toHaveLength(0);
  // One person's view.
  await page.locator('#settle-user').selectOption('you');
  await expect(await suggestion(page, 'YOU → User 1')).toContainText('₹3.34');
  await expect(page.getByText('Nobody needs to pay you.')).toBeVisible();

  // Part payment with a rapid double click → saved exactly once.
  await (await suggestion(page, 'YOU → User 1')).getByRole('button', { name: 'Mark as paid' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByLabel('Amount paid')).toHaveValue('3.34');
  await page.getByLabel('Amount paid').fill('2');
  await expect(page.getByText('Part payment')).toContainText('₹1.34');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-04-mark-paid.png` });
  await page.getByRole('button', { name: 'Save payment' }).dblclick();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(await suggestion(page, 'YOU → User 1')).toContainText('₹1.34');
  let settlements = await readStore<{ fromId: string; toId: string; amount: number; status: string }>(page, 'settlements');
  expect(settlements).toHaveLength(1);
  expect(settlements[0]).toMatchObject({ fromId: 'you', toId: u1, amount: 200, status: 'recorded' });
  await expect(page.locator('.list-item', { hasText: 'YOU paid User 1' })).toContainText('Paid');

  // Near-duplicate warning for an identical payment.
  await (await suggestion(page, 'YOU → User 1')).getByRole('button', { name: 'Mark as paid' }).click();
  await page.getByLabel('Amount paid').fill('2');
  await page.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText('Added this already?')).toBeVisible();
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel' }).first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await readStore(page, 'settlements')).toHaveLength(1);

  // A part payment reduces only its own line; the other lines stay the same.
  await page.locator('#settle-user').selectOption('all');
  await (await suggestion(page, 'User 3 → User 1')).getByRole('button', { name: 'Mark as paid' }).click();
  await page.getByLabel('Amount paid').fill('10.50');
  await expect(page.getByText('Part payment')).toContainText('₹19.50');
  await page.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(await suggestion(page, 'User 3 → User 1')).toContainText('₹19.50');
  await expect(await suggestion(page, 'User 2 → User 1')).toContainText('₹103.33');
  await expect(await suggestion(page, 'YOU → User 1')).toContainText('₹1.34');
  expect(await readStore(page, 'settlements')).toHaveLength(2);

  // Home reflects the payments immediately.
  await go(page, '/');
  await expect(page.locator('.hero')).toContainText('−₹1.34');
  await expect(page.locator('.hero .cell').nth(0)).toContainText('₹1.34');
  await page.waitForTimeout(1000); // let count-up animations settle for the screenshot
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-05-dashboard.png`, fullPage: true });

  /* 7. Editing and deleting expenses recalculates balances; payments are kept */
  await go(page, '/expenses');
  await page.getByRole('searchbox').fill('dinner');
  await expect(page.locator('.result-bar')).toContainText('1 bill ·');
  await expect(page.locator('.result-bar')).toContainText('0 paybacks');
  await page.locator(mobile ? '.only-mobile .list-item' : '.only-desktop tbody tr').first().click();
  await page.getByRole('link', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible();
  await page.getByLabel('Total amount').fill('160');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Dinner' })).toBeVisible();
  await expect(page.locator('.share-row').first()).toContainText('₹53.34');
  // Nets now: YOU +38.66, User 1 +104.17, User 2 −123.33, User 3 −19.50
  await go(page, '/settlements');
  await expect(page.locator('.debt')).toHaveCount(3);
  await expect(await suggestion(page, 'User 2 → User 1')).toContainText('₹104.17');
  await expect(await suggestion(page, 'User 3 → YOU')).toContainText('₹19.50');
  await expect(await suggestion(page, 'User 2 → YOU')).toContainText('₹19.16');

  await go(page, '/expenses');
  await page.getByRole('searchbox').fill('electricity');
  await page.locator(mobile ? '.only-mobile .list-item' : '.only-desktop tbody tr').first().click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  // Nets now: YOU +188.66, User 1 −105.83, User 2 −93.33, User 3 +10.50 (the ₹10.50 they paid stays)
  await go(page, '/settlements');
  await expect(await suggestion(page, 'User 1 → YOU')).toContainText('₹105.83');
  await expect(await suggestion(page, 'User 2 → YOU')).toContainText('₹82.83');
  await expect(await suggestion(page, 'User 2 → User 3')).toContainText('₹10.50');
  expect(await readStore(page, 'settlements')).toHaveLength(2);

  /* 8. Persistence across reload and a brand-new page */
  await page.reload();
  await expect(await suggestion(page, 'User 1 → YOU')).toContainText('₹105.83');
  const page2 = await page.context().newPage();
  await page2.goto('/#/expenses');
  await expect(page2.locator('.result-bar')).toContainText('2 bills');
  await page2.close();

  /* 9. History page: All / Bills / Paybacks, filters and search */
  await go(page, '/expenses');
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  await expect(page.locator('.result-bar')).toContainText('2 bills');
  await expect(page.locator('.result-bar')).toContainText('2 paybacks');
  const show = page.getByRole('group', { name: 'Show' });
  await page.getByRole('searchbox').fill('user 2');
  await expect(page.locator('.result-bar')).toContainText('2 bills');
  await expect(page.locator('.result-bar')).toContainText('0 paybacks');
  await page.getByRole('searchbox').fill('user 3');
  await expect(page.locator('.result-bar')).toContainText('0 bills');
  await expect(page.locator('.result-bar')).toContainText('1 payback');
  await page.getByRole('searchbox').fill('nothing like this');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.getByRole('button', { name: 'Show everything' }).click();
  // Split type is only for bills, so it appears in the Bills view.
  await page.getByRole('button', { name: /Filters/ }).click();
  await expect(page.getByLabel('Split type')).toHaveCount(0);
  await show.getByRole('button', { name: 'Bills' }).click();
  await expect(page.locator('.result-bar')).not.toContainText('payback');
  await page.getByLabel('Split type').selectOption('custom');
  await expect(page.locator('.result-bar')).toContainText('1 bill ·');
  await page.getByLabel('Split type').selectOption('');
  await page.getByLabel('Order').selectOption('highest');
  await expect(page.locator('.result-bar')).toContainText('2 bills');
  await page.locator('#exp-period').selectOption('today');
  await expect(page.locator('.result-bar')).toContainText('2 bills');
  await page.locator('#exp-period').selectOption('lastMonth');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-06-history-empty-filter.png`, fullPage: true });
  await page.getByRole('button', { name: 'Show everything' }).click();
  await show.getByRole('button', { name: 'Paybacks' }).click();
  await expect(page.locator('.result-bar')).toContainText('2 paybacks');
  await expect(page.locator('.result-bar')).not.toContainText('bill');
  await show.getByRole('button', { name: 'All' }).click();
  await expect(page.locator('.result-bar')).toContainText('2 bills');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-07-history.png`, fullPage: true });

  /* 10. Personal page */
  await go(page, '/users/you');
  await expect(page.getByRole('heading', { name: 'YOU', exact: true })).toBeVisible();
  await expect(page.locator('.stat', { hasText: 'Will get' })).toContainText('₹188.66');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-08-user.png`, fullPage: true });

  /* 11. Export → clear → import restores everything exactly */
  const before = {
    users: await readStore(page, 'users'),
    expenses: await readStore(page, 'expenses'),
    settlements: await readStore(page, 'settlements'),
  };
  await go(page, '/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save backup file' }).click()]);
  const file = await download.path();
  expect(download.suggestedFilename()).toMatch(/^hisaabio-backup-.*\.json$/);
  const json = JSON.parse(readFileSync(file!, 'utf8'));
  expect(json.format).toBe('hostelsplit-backup');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-09-settings.png`, fullPage: true });

  await page.getByRole('button', { name: 'Delete all data' }).click();
  const del = page.getByRole('button', { name: 'Delete everything' });
  await expect(del).toBeDisabled();
  await page.getByLabel(/Type DELETE/).fill('DELETE');
  await del.click();
  await expect(page.getByText('All data deleted')).toBeVisible();
  expect(await readStore(page, 'expenses')).toHaveLength(0);
  expect(await readStore(page, 'users')).toHaveLength(1);

  await page.getByLabel('Choose backup file').setInputFiles(file!);
  await expect(page.getByRole('heading', { name: 'Load this backup?' })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, load it' }).click();
  await expect(page.getByText(/Loaded 4 people, 2 expenses and 2 payments/)).toBeVisible();
  const byId = (a: { id: string }[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
  expect(byId((await readStore(page, 'users')) as { id: string }[])).toEqual(byId(before.users as { id: string }[]));
  expect(byId((await readStore(page, 'expenses')) as { id: string }[])).toEqual(byId(before.expenses as { id: string }[]));
  expect(byId((await readStore(page, 'settlements')) as { id: string }[])).toEqual(byId(before.settlements as { id: string }[]));

  // Invalid backup is rejected without changes.
  await page.getByLabel('Choose backup file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"nope"}') });
  await expect(page.getByText('Cannot load this backup')).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  expect(await readStore(page, 'expenses')).toHaveLength(2);

  /* 12. Responsive layout */
  for (const h of ['/', '/expenses', '/add', '/settlements', '/users', '/settings']) {
    await go(page, h);
    await page.waitForTimeout(150);
    await noHorizontalScroll(page);
  }
  if (mobile) {
    await expect(page.locator('.bottom-nav')).toBeVisible();
    await expect(page.locator('.sidebar')).toBeHidden();
  } else {
    await expect(page.locator('.sidebar')).toBeVisible();
    await expect(page.locator('.bottom-nav')).toBeHidden();
  }

  // Dark theme screenshot.
  await go(page, '/');
  await page.getByRole('button', { name: /Switch to dark theme/ }).first().click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-10-dashboard-dark.png`, fullPage: true });
  await go(page, '/settlements');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-11-settlements-dark.png`, fullPage: true });
  await go(page, '/add');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-12-add-dark.png`, fullPage: true });
});

test('offline: app shell loads after the first visit', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return reg.active?.state;
  });
  // Give Workbox a moment to finish precaching.
  await page.waitForFunction(async () => (await caches.keys()).some((k) => k.includes('workbox-precache')), null, { timeout: 20_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await go(page, '/users');
  await expect(page.locator('.user-card', { hasText: 'YOU' })).toBeVisible();
  await go(page, '/add');
  await page.getByLabel('Total amount').fill('42');
  await page.getByLabel('What was it for?').fill('Offline chai');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByRole('heading', { name: 'Offline chai' })).toBeVisible();
  await context.setOffline(false);
});

test('PWA manifest and icons are valid', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('rel="manifest"');
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: expect.stringContaining('Hisaabio'), short_name: 'Hisaabio', display: 'standalone', start_url: './' });
  const sizes = new Set<string>();
  for (const icon of m.icons as { src: string; sizes: string; type: string; purpose?: string }[]) {
    const r = await request.get(`/${icon.src}`);
    expect(r.ok(), icon.src).toBe(true);
    const buf = await r.body();
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    expect(`${w}x${h}`).toBe(icon.sizes);
    sizes.add(`${icon.sizes}:${icon.purpose ?? 'any'}`);
  }
  expect(sizes.has('192x192:any')).toBe(true);
  expect(sizes.has('512x512:any')).toBe(true);
  expect(sizes.has('512x512:maskable')).toBe(true);
  expect((await request.get('/sw.js')).ok()).toBe(true);
  expect((await request.get('/apple-touch-icon.png')).ok()).toBe(true);
});

test('history page: pagination and 2-sheet Excel download that follows the filters', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile';
  const { makeBackup } = await import('../src/lib/backup');
  const { splitEqual } = await import('../src/lib/split');
  const { unzipSync, strFromU8 } = await import('fflate');
  const now = Date.now();
  const user = (id: string, name: string, isDefault = false) => ({ id, name, nameKey: name.toLowerCase(), isDefault, createdAt: now, updatedAt: now });
  const users = [user('you', 'YOU', true), user('u-asha', 'Asha')];
  const expenses = Array.from({ length: 25 }, (_, i) => {
    const amount = 10000 + i * 100;
    const shares = splitEqual(amount, ['you', 'u-asha']);
    const day = String((i % 28) + 1).padStart(2, '0');
    return { id: `e-${i}`, title: `Item ${i + 1}`, notes: '', amount, date: `2026-09-${day}`, time: '', payerId: i % 2 ? 'u-asha' : 'you', splitMethod: 'equal', shares, participantIds: shares.map((s) => s.userId), createdAt: now + i, updatedAt: now + i };
  });
  const settlements = Array.from({ length: 3 }, (_, i) => ({ id: `s-${i}`, fromId: 'u-asha', toId: 'you', amount: 1000 * (i + 1), date: '2026-09-30', time: '', note: '', status: 'recorded', createdAt: now + 100 + i, updatedAt: now + 100 + i }));
  const backup = makeBackup({ users, expenses, settlements, activity: [] } as never);

  await page.goto('/#/settings');
  await page.getByLabel('Choose backup file').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Yes, load it' }).click();
  await expect(page.getByText(/Loaded 2 people, 25 expenses and 3 payments/)).toBeVisible();

  // All view: 25 bills + 3 paybacks = 28 items, 20 per page.
  await page.goto('/#/expenses');
  const rows = page.locator(mobile ? '.only-mobile .list-item' : '.only-desktop tbody tr');
  const pager = page.locator(mobile ? '.only-mobile .pager' : '.only-desktop .pager');
  await expect(page.locator('.result-bar')).toContainText('25 bills');
  await expect(page.locator('.result-bar')).toContainText('3 paybacks');
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toContainText(mobile ? 'Asha gave money to YOU' : 'Payback');
  await expect(pager).toContainText('Page 1 of 2');
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-13-history-page.png`, fullPage: true });
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(pager).toContainText('Page 2 of 2');
  await expect(rows).toHaveCount(8);

  // Excel with no filters: Bills sheet has 25 rows, Paybacks sheet 3 (plus header and total).
  const download = async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Excel' }).click()]);
    expect(d.suggestedFilename()).toMatch(/^hisaabio-history-.*\.xlsx$/);
    const files = unzipSync(new Uint8Array((await import('node:fs')).readFileSync((await d.path())!)));
    const sheet = (n: number) => strFromU8(files[`xl/worksheets/sheet${n}.xml`]);
    return { wb: strFromU8(files['xl/workbook.xml']), bills: sheet(1), paybacks: sheet(2), rows: (x: string) => (x.match(/<row /g) ?? []).length };
  };
  let x = await download();
  expect(x.wb).toContain('<sheet name="Bills"');
  expect(x.wb).toContain('<sheet name="Paybacks"');
  expect(x.rows(x.bills)).toBe(1 + 25 + 1);
  expect(x.rows(x.paybacks)).toBe(1 + 3 + 1);

  // A search goes back to page 1 and the download follows it.
  await page.getByRole('searchbox').fill('Item 1');
  await expect(page.locator('.result-bar')).toContainText('11 bills'); // Item 1, 10–19
  await expect(page.locator('.result-bar')).toContainText('0 paybacks');
  await expect(rows).toHaveCount(11);
  await expect(page.locator('.pager:visible')).toHaveCount(0);
  x = await download();
  expect(x.rows(x.bills)).toBe(1 + 11 + 1);
  expect(x.paybacks).toContain('No paybacks for the chosen filters.');
  expect(x.bills).toContain('Item 19');
  expect(x.bills).not.toContain('Item 2<');

  // Paybacks view: only paybacks, and a payback opens its details.
  await page.getByRole('searchbox').fill('');
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Paybacks' }).click();
  await expect(rows).toHaveCount(3);
  x = await download();
  expect(x.bills).toContain('No bills for the chosen filters.');
  expect(x.rows(x.paybacks)).toBe(1 + 3 + 1);
  await rows.first().click();
  await expect(page.getByRole('dialog')).toContainText('Payment details');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

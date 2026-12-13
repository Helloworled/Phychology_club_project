import { expect, test } from '@playwright/test'

const regularUser = {
  id: 'user-1',
  username: 'tester',
  email: 'tester@example.com',
  emailVerified: true,
  accountType: 'regular',
  createdAt: '2026-01-01T00:00:00Z',
}

const adminUser = { ...regularUser, id: 'admin-1', username: 'admin', accountType: 'admin' }

test.beforeEach(async ({ page }) => {
  await page.route('**/v1/users/me', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'No session.' } }),
    }),
  )
  await page.route('**/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' } }),
    }),
  )
  await page.route('**/v1/notifications/unread-count', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ count: 0 }),
    }),
  )
  await page.route('**/v1/users/me/tree-hollow/feed**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], nextCursor: null }),
    }),
  )
})

test('login redirects to the validated relative target', async ({ page }) => {
  await page.route('**/v1/auth/login', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: regularUser }),
    }),
  )
  await page.route('**/v1/tree-hollow/posts**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], nextCursor: null }),
    }),
  )

  await page.goto('/login?redirect=/tree-hollow')
  await page.getByLabel('Email or username').fill('tester')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page).toHaveURL(/\/tree-hollow$/)
  await expect(page.getByRole('heading', { name: 'Tree Hollow' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('tester')
})

test('account selection completes login with the chosen account type', async ({ page }) => {
  await page.route('**/v1/auth/login', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({
        error: {
          code: 'ACCOUNT_SELECTION_REQUIRED',
          message: 'Multiple accounts match.',
          details: {
            selectionToken: 'token-1',
            accounts: [{ accountType: 'regular' }, { accountType: 'admin' }],
          },
        },
      }),
    }),
  )
  await page.route('**/v1/auth/login/select', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: adminUser }),
    }),
  )

  await page.goto('/login')
  await page.getByLabel('Email or username').fill('tester')
  await page.getByLabel('Password').fill('password1234')
  await page.getByRole('button', { name: 'Sign in' }).click()

  await expect(page.getByText('More than one account matches these credentials.')).toBeVisible()
  await page.getByRole('radio', { name: 'Admin' }).check()
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('admin')
})

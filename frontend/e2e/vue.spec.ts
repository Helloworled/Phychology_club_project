import { expect, test } from '@playwright/test'

test('landing page renders the content-first hero', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Share what weighs on you',
  )
  await expect(page.getByRole('link', { name: /Explore Tree Hollow/i })).toBeVisible()
})

test('protected routes redirect anonymous visitors to login', async ({ page }) => {
  await page.goto('/tree-hollow/new')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
})

test('login page exposes account and password fields', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByLabel('Email or username')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})

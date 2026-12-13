import { expect, test } from '@playwright/test'

const user = {
  id: 'user-1',
  username: 'tester',
  email: 'tester@example.com',
  emailVerified: true,
  accountType: 'regular',
  createdAt: '2026-01-01T00:00:00Z',
}

test('Milkdown serializes typed Markdown into the create payload', async ({ page }) => {
  await page.route('**/v1/users/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(user),
    }),
  )
  await page.route('**/v1/notifications/unread-count', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ count: 0 }),
    }),
  )

  let payload: Record<string, unknown> | null = null
  await page.route('**/v1/tree-hollow/posts', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    payload = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'post-1',
        title: payload.title,
        body: payload.body,
        visibility: 'public',
        tags: [],
        authorNickname: 'tester',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      }),
    })
  })

  await page.goto('/tree-hollow/new')
  await expect(page.locator('.ProseMirror')).toBeVisible()

  await page.getByLabel('Title').fill('A Milkdown post')

  const editor = page.locator('.ProseMirror')
  await editor.click()
  await page.keyboard.type('Hello from the rich editor')
  await page.keyboard.press('Control+a')
  await page.getByRole('button', { name: 'Bold', exact: true }).click()
  await expect(editor.locator('strong')).toContainText('Hello from the rich editor')

  await page.getByRole('button', { name: 'Create post' }).click()

  await expect.poll(() => payload).not.toBeNull()
  expect(payload).not.toBeNull()
  const body = String(payload!.body)
  expect(body).toContain('**Hello from the rich editor**')
  expect(payload!.title).toBe('A Milkdown post')
})

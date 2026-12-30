import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1040 }, offline: true })
  page.on('pageerror', (e) => console.error(e.message))
  page.setDefaultTimeout(5000)
  await page.setContent(readFileSync('dist/index.html', 'utf8'))
  await page.getByText('Release blocked').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'docs/dashboard.png' })
  await page.getByRole('button', { name: 'Failed 3' }).click()
  assert.equal(await page.locator('.item').count(), 3)
  await page.locator('.item').nth(1).click()
  await page.getByText('False success after revocation').waitFor()
  await page.locator('.trace button').first().click()
  await page.getByText('Step 1', { exact: true }).waitFor()
  await page.locator('nav button').nth(1).click()
  await page.getByText('minio.enabled • override').waitFor()
  await page.locator('nav button').nth(2).click()
  await page.getByText('Rollback verified').waitFor()
  await page.locator('nav button').first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: 'docs/mobile.png' })
  await page.locator('.export').click()
  const download = page.waitForEvent('download')
  await page.getByText('Interactive HTML').click()
  await (await download).saveAs('.cache/export.html')
  await page.reload()
  await page.setContent(readFileSync('.cache/export.html', 'utf8'))
  await page.getByText('Release blocked').waitFor()
} finally {
  await browser.close()
}

import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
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
  await page.getByText('Interactive HTML', { exact: false }).click()
  await (await download).saveAs('.cache/export.html')
  await page.reload()
  await page.setContent(readFileSync('.cache/export.html', 'utf8'))
  await page.getByText('Release blocked').waitFor()

  await page.setViewportSize({ width: 1440, height: 1040 })
  await page.locator('.runs a[href="#sharelocal"]').click()
  await page.getByText('Release approved').waitFor()
  await page.getByText('File integrity verified').waitFor()
  assert.equal(await page.locator('.matrixRow button').count(), 9)
  assert.equal(await page.locator('.runs a[aria-current]').getAttribute('href'), '#sharelocal')
  await page.screenshot({ path: 'docs/sharelocal.png', animations: 'disabled' })
  await page.getByRole('button', { name: 'candidate Origin stopped HTTP 502' }).click()
  await page.getByText('Error response').waitFor()
  await page.getByRole('button', { name: 'View raw evidence' }).click()
  assert.match(await page.locator('pre').innerText(), /"Status": 502/)
  await page.locator('.bars button').last().click()
  await page.getByText('Baseline recheck evidence').waitFor()
  await page.getByRole('button', { name: 'candidate Origin restarted HTTP 200' }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.cache/sharelocal-mobile.png', fullPage: true })
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Overflow ' + width,
    )
  }
  for (const [label, ext] of [
    ['sharelocal.json', 'json'],
    ['sharelocal.xml', 'xml'],
    ['sharelocal.md', 'md'],
    ['Interactive HTML', 'html'],
  ]) {
    await page.locator('.export').click()
    const requested = page.waitForEvent('download')
    await page.getByText(label, { exact: false }).click()
    const file = '.cache/sharelocal-export.' + ext
    await (await requested).saveAs(file)
    const data = readFileSync(file, 'utf8')
    if (ext === 'json') {
      const disk = readFileSync(
        existsSync('reports/sharelocal.json')
          ? 'reports/sharelocal.json'
          : 'docs/evidence/sharelocal.json',
        'utf8',
      )
      assert.deepEqual(JSON.parse(data), JSON.parse(disk))
    }
    if (ext === 'xml') assert.match(data, /tests="9" failures="0"/)
    if (ext === 'md') assert.match(data, /HTTP 502/)
    if (ext === 'html') {
      const exported = await browser.newPage({ offline: true })
      await exported.setContent(data)
      await exported.getByText('Release approved').waitFor({ timeout: 5000 })
      await exported.close()
    }
  }

  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.locator('.runs a[href="#ecoroute"]').click()
  await page.getByRole('heading', { name: 'EcoRouteAI' }).waitFor()
  assert.equal(await page.locator('.eco .matrixRow button').count(), 21)
  await page.getByText('The scheduler ETA replaced', { exact: false }).waitFor()
  await page.screenshot({ path: 'docs/ecoroute.png', animations: 'disabled' })
  await page.getByRole('button', { name: 'candidate Compile status preserved passed' }).click()
  await page.getByText('The planning message survived', { exact: false }).waitFor()
  await page.getByRole('button', { name: 'recheck Stored routes retained passed' }).click()
  await page.getByText('3 saved jobs', { exact: false }).waitFor()
  for (const width of [320, 390, 480, 720, 970, 1280]) {
    await page.setViewportSize({ width, height: 860 })
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'EcoRouteAI overflow at ' + width,
    )
    if (width === 390) await page.screenshot({ path: '.cache/eco-mobile.png', fullPage: true })
  }
  await page.locator('.export').click()
  const evidence = page.waitForEvent('download')
  await page.getByText('ecoroute.json').click()
  await (await evidence).saveAs('.cache/eco-export.json')
  assert.deepEqual(
    JSON.parse(readFileSync('.cache/eco-export.json', 'utf8')),
    JSON.parse(
      readFileSync(
        existsSync('reports/ecoroute.json')
          ? 'reports/ecoroute.json'
          : 'docs/evidence/ecoroute.json',
        'utf8',
      ),
    ),
  )
  await page.locator('.runs a[href="#simulation"]').click()
  await page.getByText('Release blocked').waitFor()
} finally {
  await browser.close()
}

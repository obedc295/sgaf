import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { iniciarSesion } from './ayudas'

/**
 * Auditoría automática de accesibilidad con axe-core sobre WCAG 2.1 A/AA.
 * Solo se bloquean violaciones de impacto grave o crítico (contraste,
 * ARIA inválido, nombres accesibles); las menores no frenan la suite y se
 * corrigen por fase según docs/UI_UX_GUIDELINES.md.
 */
async function violacionesGraves(page: import('@playwright/test').Page) {
  // Las transiciones de color (200 ms) dejan colores a mitad de camino si
  // axe mide durante la animación: se espera a que se asienten.
  await page.waitForTimeout(400)
  const resultados = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  return resultados.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
}

test.describe('accesibilidad (Fase 12, axe-core)', () => {
  test('landing pública sin violaciones graves o críticas', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await violacionesGraves(page)).toEqual([])
  })

  test('login sin violaciones graves o críticas', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByLabel('Usuario')).toBeVisible()
    expect(await violacionesGraves(page)).toEqual([])
  })

  test('inicio e informes sin violaciones graves o críticas', async ({ page }) => {
    await iniciarSesion(page)

    await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible()
    expect(await violacionesGraves(page)).toEqual([])

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Informes y exportaciones' })
      .click()
    await expect(page.getByRole('heading', { name: 'Informes y exportaciones' })).toBeVisible()
    expect(await violacionesGraves(page)).toEqual([])
  })
})

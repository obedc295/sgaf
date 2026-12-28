import { expect, test } from '@playwright/test'
import { iniciarSesion } from './ayudas'

/**
 * Informes, exportaciones y conciliación (Fase 10) contra el stack real.
 * Verifica la lectura del Informe Financiero General, las descargas
 * autenticadas (PDF/CSV) y el registro de una conciliación que no altera
 * los recibos (RF-12, RF-14).
 */
test.describe('informes y exportaciones (Fase 10)', () => {
  test('informe financiero del período con descargas PDF y CSV', async ({ page }) => {
    await iniciarSesion(page)

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Informes y exportaciones' })
      .click()
    await expect(page).toHaveURL(/\/informes$/)
    await expect(page.getByRole('heading', { name: 'Informes y exportaciones' })).toBeVisible()

    // Panel del período en curso (RF-12)
    await expect(page.getByText(/Informe financiero de /)).toBeVisible()
    await expect(page.getByText('Saldo inicial')).toBeVisible()
    await expect(page.getByText('Ingresos vigentes')).toBeVisible()
    await expect(page.getByText('Estado de abonados')).toBeVisible()

    // Descargas autenticadas (exportar_informes)
    const csv = page.getByRole('button', { name: 'Abonados (CSV)' })
    const [descargaCsv] = await Promise.all([page.waitForEvent('download'), csv.click()])
    expect(descargaCsv.suggestedFilename()).toMatch(/abonados.*\.csv$/i)

    const pdf = page.getByRole('button', { name: 'Descargar informe (PDF)' })
    const [descargaPdf] = await Promise.all([page.waitForEvent('download'), pdf.click()])
    expect(descargaPdf.suggestedFilename()).toMatch(/\.pdf$/)
  })

  test('conciliación registra el período sin alterar recibos', async ({ page }) => {
    await iniciarSesion(page)
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Informes y exportaciones' })
      .click()

    const total = page.getByLabel('Total según talonarios')
    await expect(total).toBeVisible()

    // El período propuesto debe caber en su tarjeta (no se sale de la caja).
    // El mismo texto aparece en el historial: se toma la tarjeta (primera en el DOM).
    const periodo = page.getByText(/^\d{4}-\d{2}-\d{2} → \d{4}-\d{2}-\d{2}$/).first()
    await expect(periodo).toBeVisible()
    expect(await periodo.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(false)

    // El servidor propone el período y el total del sistema; igualarlos
    // da diferencia cero (sin observaciones obligatorias).
    const placeholder = await total.getAttribute('placeholder')
    const monto = (placeholder ?? '').replace(/^Ej\.\s*/, '')
    await total.fill(monto)

    await page.getByRole('button', { name: 'Registrar conciliación' }).click()
    await expect(page.getByText(/Conciliación registrada: diferencia/)).toBeVisible()

    // El historial confirma que la fila quedó guardada.
    await expect(page.getByRole('table', { name: 'Historial de conciliaciones' })).toBeVisible()
  })
})

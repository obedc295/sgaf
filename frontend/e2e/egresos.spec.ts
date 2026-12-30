import { expect, test, type Page } from '@playwright/test'
import { iniciarSesion } from './ayudas'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

async function irA(page: Page, seccion: string, ruta: RegExp) {
  await page
    .getByRole('navigation', { name: 'Menú principal' })
    .getByRole('link', { name: seccion })
    .click()
  await expect(page).toHaveURL(ruta)
}

async function abrirNuevoEgreso(page: Page) {
  await page.getByRole('button', { name: 'Nuevo egreso' }).click()
  return page.getByRole('dialog', { name: 'Nuevo egreso' })
}

/**
 * Fase 09 (CU-05): el egreso exige comprobante (nuevo o existente), se
 * lista con totales por tipo de gasto y se anula sin borrarse.
 */
test.describe('egresos y comprobantes (Fase 09)', () => {
  test('registra un egreso con comprobante y adjunto, y lo anula con motivo', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const proveedor = `Proveedor E2E ${marca}`
    const monto = '1500.25'

    await irA(page, 'Egresos', /\/egresos$/)
    await expect(page.getByRole('heading', { name: 'Egresos' })).toBeVisible()

    // --- Registro con comprobante nuevo + adjunto ------------------------
    const dialogo = await abrirNuevoEgreso(page)
    await dialogo.getByLabel('Tipo de gasto *', { exact: true }).selectOption({
      label: 'Materiales',
    })
    await dialogo.getByLabel('Monto en lempiras *', { exact: true }).fill(monto)
    await dialogo
      .getByLabel('Descripción *', { exact: true })
      .fill(`Compra de material E2E ${marca}`)
    await dialogo
      .getByLabel('Tipo de comprobante *', { exact: true })
      .selectOption({ label: 'FACTURA' })
    await dialogo.getByLabel('Número', { exact: true }).fill(`FC-${marca}`)
    await dialogo.getByLabel('Proveedor o emisor', { exact: true }).fill(proveedor)
    await dialogo.getByLabel('Archivo adjunto del comprobante (opcional)').setInputFiles({
      name: `comprobante-${marca}.png`,
      mimeType: 'image/png',
      buffer: PNG,
    })
    await dialogo.getByRole('button', { name: 'Registrar egreso' }).click()

    await expect(dialogo).toHaveCount(0)
    await expect(page.getByText(`Egreso de L 1,500.25 registrado con su comprobante.`)).toBeVisible()

    // --- El listado lo muestra con sus totales ---------------------------
    await page.getByLabel('Buscar por proveedor').fill(proveedor)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    const tabla = page.getByRole('table')
    await expect(tabla.getByText(proveedor)).toBeVisible()
    await expect(tabla.getByRole('cell', { name: 'Materiales', exact: true })).toBeVisible()
    await expect(tabla.getByText('Vigente', { exact: true })).toBeVisible()
    await expect(page.getByText('L 1,500.25').first()).toBeVisible()

    // --- Anulación con motivo (no borra el movimiento) -------------------
    await tabla.getByRole('button', { name: 'Anular' }).click()
    const anulacion = page.getByRole('dialog', { name: 'Anular egreso' })
    await anulacion.getByRole('button', { name: 'Confirmar anulación' }).click()
    await expect(anulacion.getByText(/al menos 3 caracteres/)).toBeVisible()

    await anulacion
      .getByLabel('Motivo de la anulación *', { exact: true })
      .fill('Registro equivocado: el gasto se pagó en otro período')
    await anulacion.getByRole('button', { name: 'Confirmar anulación' }).click()

    await expect(anulacion).toHaveCount(0)
    await expect(page.getByText(/Egreso anulado \(L 1,500\.25\)/)).toBeVisible()
    await expect(tabla.getByText('Anulado', { exact: true })).toBeVisible()
    await expect(tabla.getByText('Registro equivocado: el gasto se pagó en otro período')).toBeVisible()
  })
})

/**
 * Fase 09 (CU-05 2d–2e): la junta digita el saldo inicial, el cierre
 * congela el mes (R5) y traslada el saldo; un mes cerrado rechaza egresos.
 * Se usa enero del año anterior para no congelar el mes en curso.
 */
test.describe('contabilidad y cierres (Fase 09)', () => {
  test('saldo inicial, cierre del mes y bloqueo R5 de operaciones', async ({ page }) => {
    await iniciarSesion(page)

    const anio = '2026'
    const mes = 'diciembre'
    const mesNumero = '12'
    const saldo = '1234.56'

    await irA(page, 'Contabilidad y cierres', /\/contabilidad$/)
    await expect(page.getByRole('heading', { name: 'Contabilidad y cierres' })).toBeVisible()

    await page.getByLabel('Año').selectOption(anio)
    await page.getByRole('button', { name: new RegExp(`^${mes}`, 'i') }).click()
    await expect(page.getByRole('heading', { name: `Control de ${mes} de ${anio}` })).toBeVisible()

    await page.getByLabel('Año').selectOption(anio)
    await page.getByRole('button', { name: new RegExp(`^${mes}`, 'i') }).click()
    await expect(page.getByRole('heading', { name: `Control de ${mes} de ${anio}` })).toBeVisible()

    const cerradoYa = await page.getByText('Mes cerrado').isVisible().catch(() => false)
    const mesSinFinalizar = await page
      .getByText(/el mes aún no ha finalizado/i)
      .isVisible()
      .catch(() => false)

    if (mesSinFinalizar) {
      await expect(page.getByRole('button', { name: 'Cerrar mes' })).toBeDisabled()
      return
    }

    if (!cerradoYa) {
      // --- Saldo inicial digitado por la junta (D-053) -------------------
      const saldoInicial = page.getByLabel('Saldo inicial del período (lo digita la junta)')
      if (await saldoInicial.isVisible().catch(() => false)) {
        await saldoInicial.fill(saldo)
        await page
          .getByRole('button', { name: /Iniciar aquí y guardar saldo|Guardar saldo inicial/i })
          .click()
        await expect(page.getByText(`Saldo inicial de ${mes} de ${anio} guardado.`)).toBeVisible()
      }

      // --- Cierre con confirmación explícita -----------------------------
      await page.getByRole('button', { name: 'Cerrar mes' }).click()
      const confirmacion = page.getByRole('dialog', { name: `Cerrar ${mes} de ${anio}` })
      await expect(confirmacion).toBeVisible()
      await confirmacion.getByRole('button', { name: 'Confirmar cierre' }).click()

      await expect(
        page.getByText(new RegExp(`${mes} de ${anio} cerrado con saldo final`)),
      ).toBeVisible()
      await expect(page.getByText('Mes cerrado')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Cerrar mes' })).toHaveCount(0)
    }

    

    // --- R5: el mes cerrado rechaza un egreso con su fecha ---------------
    await irA(page, 'Egresos', /\/egresos$/)
    const dialogo = await abrirNuevoEgreso(page)
    await dialogo.getByLabel('Tipo de gasto *', { exact: true }).selectOption({
      label: 'Materiales',
    })
    await dialogo.getByLabel('Monto en lempiras *', { exact: true }).fill('99.00')
    await dialogo.getByLabel('Fecha del egreso *', { exact: true }).fill(`${anio}-${mesNumero}-15`)
    await dialogo
      .getByLabel('Descripción *', { exact: true })
      .fill('Intento de egreso en mes cerrado')
    await dialogo
      .getByLabel('Tipo de comprobante *', { exact: true })
      .selectOption({ label: 'FACTURA' })
    await dialogo.getByRole('button', { name: 'Registrar egreso' }).click()

    await expect(dialogo.getByText(`El mes de ${mes} de ${anio} está cerrado.`)).toBeVisible()
  })
})
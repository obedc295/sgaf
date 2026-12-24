import { expect, test, type Page } from '@playwright/test'
import { iniciarSesion } from './ayudas'

/** Fecha del período anterior al mes en curso (para volver moroso). */
function periodoAnterior(pasos: number) {
  const hoy = new Date()
  const total = hoy.getMonth() + 1 - pasos
  const anio = total <= 0 ? hoy.getFullYear() - 1 : hoy.getFullYear()
  const mes = total <= 0 ? 12 + total : total
  return { anio: String(anio), mes: String(mes) }
}

async function crearAbonado(page: Page, nombre: string, lugar: string) {
  await page
    .getByRole('navigation', { name: 'Menú principal' })
    .getByRole('link', { name: 'Abonados y conexiones' })
    .click()
  await page.getByRole('button', { name: 'Nuevo abonado' }).click()
  const alta = page.getByRole('dialog')
  await alta.getByLabel(/Nombre completo/).fill(nombre)
  await alta.getByLabel('Lugar de la conexión').selectOption('__nuevo__')
  await alta.getByLabel(/Ubicación del lugar nuevo/).fill(lugar)
  await alta.getByLabel('Personas').fill('4')
  // Instalación 4 meses atrás: la generación no acepta meses anteriores a la
  // fecha de la conexión, y la prueba necesita períodos vencidos.
  const instalacion = periodoAnterior(4)
  await alta
    .getByLabel('Fecha de instalación')
    .fill(`${instalacion.anio}-${instalacion.mes.padStart(2, '0')}-15`)
  await alta.getByRole('button', { name: 'Registrar abonado' }).click()
  await expect(alta).toHaveCount(0)
}

async function generarPeriodo(page: Page, anio: string, mes: string) {
  await page.getByRole('button', { name: 'Generar mensualidades', exact: true }).click()
  await page.getByLabel('Año *').fill(anio)
  await page.getByLabel('Mes *').fill(mes)
  await page.getByRole('button', { name: 'Calcular' }).click()
  await expect(page.getByText(/Se crearían/)).toBeVisible()
  await page.getByRole('button', { name: 'Generar período' }).click()
  await expect(page.getByText(/Se crearon \d+ mensualidades/)).toBeVisible()
}

/**
 * Fase 08 (CU-04): el listado calcula la mora desde las mensualidades
 * pendientes y el estado de cuenta muestra la cuadrícula del año.
 */
test.describe('mora y estado de cuenta (Fase 08)', () => {
  test('dos meses vencidos → moroso → estado de cuenta con cuadrícula', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const nombre = `E2E Mora ${marca}`
    const lugar = `Sector Mora ${marca}`

    await crearAbonado(page, nombre, lugar)

    // Dos meses anteriores al actual: con el umbral de 2 queda moroso.
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Cobros y recibos' })
      .click()
    await expect(page).toHaveURL(/\/cobros$/)
    const p1 = periodoAnterior(1)
    const p2 = periodoAnterior(2)
    await generarPeriodo(page, p1.anio, p1.mes)
    if (p2.anio !== p1.anio || p2.mes !== p1.mes) await generarPeriodo(page, p2.anio, p2.mes)

    // --- Listado de mora -------------------------------------------------
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Mora y estado de cuenta' })
      .click()
    await expect(page).toHaveURL(/\/mora$/)
    await expect(page.getByRole('heading', { name: 'Mora y estado de cuenta' })).toBeVisible()

    // Se filtra por el lugar propio: el listado de la junta tiene muchas filas.
    await page.getByLabel('Lugar').selectOption({ label: lugar })
    const tabla = page.getByRole('table')
    await expect(tabla.getByText(nombre)).toBeVisible()
    await expect(tabla.getByText('Moroso', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/Moroso desde 2 meses vencidos/)).toBeVisible()

    // --- Estado de cuenta ------------------------------------------------
    await tabla.getByRole('link', { name: 'Estado de cuenta', exact: true }).click()
    await expect(page).toHaveURL(/\/mora\/estado\/\d+$/)
    await expect(page.getByRole('heading', { name: new RegExp(lugar) })).toBeVisible()
    await expect(page.getByText(nombre)).toBeVisible()
    await expect(page.getByText('Pagos del año')).toBeVisible()
    await expect(page.getByText('Pendiente', { exact: true }).first()).toBeVisible()
    await expect(page.getByText(/Deuda total \(todos los años\)/)).toBeVisible()
    await expect(page.getByText(/Titulares \(RF-04\)/)).toBeVisible()
  })

  test('anular un ingreso conserva el recibo y lo marca como anulado', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const nombre = `E2E Anulacion ${marca}`
    const lugar = `Sector Anulacion ${marca}`
    const hoy = new Date()
    const anio = String(hoy.getFullYear())
    const mes = String(hoy.getMonth() + 1)

    await crearAbonado(page, nombre, lugar)

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Cobros y recibos' })
      .click()
    await expect(page).toHaveURL(/\/cobros$/)
    await generarPeriodo(page, anio, mes)

    // Cobro del mes en curso.
    await page.getByRole('button', { name: 'Cobrar', exact: true }).click()
    await page.getByLabel(/Buscar conexión por nombre/).fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.getByRole('table').getByRole('link', { name: 'Cobrar' }).click()
    await expect(page).toHaveURL(/\/cobros\/\d+$/)
    await page.getByRole('checkbox', { name: new RegExp(anio) }).check()
    await page.getByLabel('Quién paga *').fill(nombre)
    await page.getByRole('button', { name: 'Calcular total' }).click()
    await page.getByRole('button', { name: /Confirmar cobro de L/ }).click()
    await expect(page.getByText(/Cobro registrado · Recibo No\./)).toBeVisible()

    // --- Anulación desde la lista de recibos ----------------------------
    await page.getByRole('button', { name: 'Volver' }).click()
    await page.getByRole('button', { name: 'Recibos' }).click()
    await page.getByLabel('Buscar recibo').fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()

    await page.getByRole('table').getByRole('button', { name: 'Anular' }).click()
    const dialogo = page.getByRole('dialog', { name: 'Anular ingreso' })
    await expect(dialogo).toBeVisible()
    await dialogo.getByRole('button', { name: 'Confirmar anulación' }).click()
    await expect(dialogo.getByText(/mínimo 3 caracteres/)).toBeVisible()

    await dialogo.getByLabel(/Motivo de la anulación/).fill('Registro equivocado en el cobro')
    await dialogo.getByRole('button', { name: 'Confirmar anulación' }).click()

    await expect(page.getByText(/Ingreso anulado/)).toBeVisible()
    await expect(
      page.getByText('Anulado', { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible()
  })
})

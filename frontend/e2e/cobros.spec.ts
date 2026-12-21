import { expect, test } from '@playwright/test'
import { iniciarSesion } from './ayudas'

/**
 * Flujo completo del CU-03 contra el stack real: alta de un abonado,
 * generación del período, cobro con total del servidor, recibo con PDF y
 * búsqueda de recibos. Crea sus propios datos para no depender de fases
 * anteriores.
 */
test.describe('cobros y recibos (Fase 07)', () => {
  test('generar → cobrar → recibo PDF → buscar recibo', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const nombre = `E2E Cobro ${marca}`
    const lugar = `Sector Cobro ${marca}`
    const anio = String(new Date().getFullYear())
    const mes = String(new Date().getMonth() + 1)

    // --- Abonado de prueba (alta en un paso) -----------------------------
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
    await alta.getByRole('button', { name: 'Registrar abonado' }).click()
    await expect(alta).toHaveCount(0)

    // --- Generación del período -----------------------------------------
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Cobros y recibos' })
      .click()
    await expect(page).toHaveURL(/\/cobros$/)
    await expect(page.getByRole('heading', { name: 'Cobros y recibos' })).toBeVisible()

    await page.getByRole('button', { name: 'Generar mensualidades', exact: true }).click()
    await page.getByLabel('Año *').fill(anio)
    await page.getByLabel('Mes *').fill(mes)
    await page.getByRole('button', { name: 'Calcular' }).click()
    await expect(page.getByText(/Se crearían/)).toBeVisible()
    await page.getByRole('button', { name: 'Generar período' }).click()
    await expect(page.getByText(/Se crearon \d+ mensualidades/)).toBeVisible()

    // --- Cobro de la conexión -------------------------------------------
    await page.getByRole('button', { name: 'Cobrar', exact: true }).click()
    await page.getByLabel(/Buscar conexión por nombre/).fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.getByRole('table').getByRole('link', { name: 'Cobrar' }).click()
    await expect(page).toHaveURL(/\/cobros\/\d+$/)
    await expect(page.getByText('Total pendiente')).toBeVisible()

    const mesGenerado = page.getByRole('checkbox', { name: new RegExp(`${anio}`) })
    await expect(mesGenerado).toBeVisible()
    await mesGenerado.check()
    await page.getByLabel('Quién paga *').fill('María López')
    await page.getByRole('button', { name: 'Calcular total' }).click()
    await expect(page.getByText('Total calculado por el servidor')).toBeVisible()

    const confirmar = page.getByRole('button', { name: /Confirmar cobro de L/ })
    await expect(confirmar).toBeVisible()
    await confirmar.click()

    await expect(page.getByText(/Cobro registrado · Recibo No\./)).toBeVisible()
    const descargar = page.getByRole('button', { name: 'Descargar recibo (PDF)' })
    await expect(descargar).toBeVisible()

    const [descarga] = await Promise.all([page.waitForEvent('download'), descargar.click()])
    expect(descarga.suggestedFilename()).toMatch(/^recibo_\d{6}\.pdf$/)

    // --- Recibos: búsqueda por pagador ----------------------------------
    await page.getByRole('button', { name: 'Volver' }).click()
    await expect(page).toHaveURL(/\/cobros$/)
    await page.getByRole('button', { name: 'Recibos' }).click()
    await page.getByLabel('Buscar recibo').fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Descargar PDF' }).first()).toBeVisible()
  })

  test('la sección de cobro empieza con una búsqueda clara', async ({ page }) => {
    await iniciarSesion(page)
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Cobros y recibos' })
      .click()

    await page.getByRole('button', { name: 'Recibos' }).click()
    await expect(page.getByLabel('Buscar recibo')).toBeVisible()

    await page.getByRole('button', { name: 'Cobrar', exact: true }).click()
    await page.getByLabel(/Buscar conexión por nombre/).fill(`Inexistente ${Date.now()}`)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page.getByText('Sin resultados')).toBeVisible()
  })

  test('la tabla de conexiones pagina cuando hay más de 10', async ({ page }) => {
    await iniciarSesion(page)
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Cobros y recibos' })
      .click()

    // La pestaña «Cobrar» lista las conexiones con su propio paginador.
    const nav = page.getByRole('navigation', { name: 'Paginación' })
    await expect(nav).toBeVisible()
    await expect(nav.getByText(/Página 1 de \d+ \(\d+ conexiones\)/)).toBeVisible()

    await nav.getByRole('button', { name: 'Siguiente' }).click()
    await expect(nav.getByText(/Página 2 de \d+ \(\d+ conexiones\)/)).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
  })
})

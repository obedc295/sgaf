import { expect, test } from '@playwright/test'
import { iniciarSesion } from './ayudas'

/**
 * Flujo completo del CU-02 contra el stack real: alta en un paso (persona +
 * conexión + titular), búsqueda en el listado, ficha del abonado y ficha de
 * la conexión. Crea su propio lugar para no depender de datos previos.
 */
test.describe('abonados y conexiones (Fase 06)', () => {
  test('alta en un paso → listado → ficha → conexión', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const nombre = `E2E Abonado ${marca}`
    const lugar = `Sector E2E ${marca}`

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Abonados y conexiones' })
      .click()
    await expect(page).toHaveURL(/\/abonados$/)
    await expect(page.getByRole('heading', { name: 'Abonados y conexiones' })).toBeVisible()

    // --- Alta en un paso -------------------------------------------------
    await page.getByRole('button', { name: 'Nuevo abonado' }).click()
    const dialogo = page.getByRole('dialog')
    await expect(dialogo).toBeVisible()

    await dialogo.getByLabel(/Nombre completo/).fill(nombre)
    await dialogo.getByLabel('Lugar de la conexión').selectOption('__nuevo__')
    await dialogo.getByLabel(/Ubicación del lugar nuevo/).fill(lugar)
    await dialogo.getByLabel(/Personas/).fill('4')
    await dialogo.getByRole('button', { name: 'Registrar abonado' }).click()

    await expect(dialogo).toHaveCount(0)

    // --- Búsqueda en el listado -----------------------------------------
    await page.getByLabel(/Buscar por nombre/).fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    const tabla = page.getByRole('table')
    await expect(tabla.getByText(nombre)).toBeVisible()

    // --- Ficha del abonado ----------------------------------------------
    await tabla.getByRole('link', { name: 'Ver ficha' }).click()
    await expect(page).toHaveURL(/\/abonados\/\d+$/)
    await expect(page.getByRole('heading', { name: nombre })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Datos personales' })).toBeVisible()
    await expect(page.getByText(lugar)).toBeVisible()

    // --- Ficha de la conexión -------------------------------------------
    await page.getByRole('link', { name: /Ver conexión/ }).click()
    await expect(page).toHaveURL(/\/conexiones\/\d+$/)
    await expect(page.getByText('Saldo de conexión')).toBeVisible()
    await expect(page.getByText('Titular vigente')).toBeVisible()
    await expect(page.getByRole('link', { name: nombre })).toBeVisible()
    await expect(page.getByText('Historial de titularidad')).toBeVisible()
    await expect(page.getByText('Sin cortes registrados.')).toBeVisible()
  })

  test('el alta valida los campos obligatorios en el formulario', async ({ page }) => {
    await iniciarSesion(page)
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Abonados y conexiones' })
      .click()

    await page.getByRole('button', { name: 'Nuevo abonado' }).click()
    const dialogo = page.getByRole('dialog')
    await dialogo.getByRole('button', { name: 'Registrar abonado' }).click()

    // Nombre vacío y sin lugar: el servidor no debe recibir nada.
    await expect(dialogo.getByText('Ingrese el nombre completo')).toBeVisible()
    await expect(dialogo.getByText('Seleccione un lugar', { exact: true })).toBeVisible()
  })

  test('la búsqueda sin resultados muestra estado vacío', async ({ page }) => {
    await iniciarSesion(page)
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Abonados y conexiones' })
      .click()

    const inexistente = `No Existe ${Date.now()}`
    await page.getByLabel(/Buscar por nombre/).fill(inexistente)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()

    await expect(page.getByText('Sin resultados')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible()
  })
})

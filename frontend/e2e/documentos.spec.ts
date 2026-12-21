import { expect, test } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { escribirArchivoPrueba, iniciarSesion } from './ayudas'

const CARPETA_E2E = path.dirname(fileURLToPath(import.meta.url))

/**
 * Archivo documental e importación de padrón (Fase 11) contra el stack
 * real: alta con adjunto privado, descarga autenticada y el flujo de
 * importación en cuatro pasos (RF-15).
 */
test.describe('documentos e importación (Fase 11)', () => {
  test('alta de documento con archivo y descarga privada', async ({ page }) => {
    await iniciarSesion(page)

    const marca = Date.now()
    const titulo = `Acta E2E ${marca}`

    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Documentos' })
      .click()
    await expect(page).toHaveURL(/\/documentos$/)
    await expect(page.getByRole('heading', { name: 'Documentos' })).toBeVisible()

    await page.getByRole('button', { name: 'Nuevo documento' }).click()
    const dialogo = page.getByRole('dialog')
    await dialogo.getByLabel(/Tipo de documento/).selectOption({ label: 'ACTA' })
    await dialogo.getByLabel(/^Título/).fill(titulo)
    await dialogo.getByLabel(/^Número o folio/).fill(`E2E-${marca}`)
    await dialogo
      .locator('#doc-archivo')
      .setInputFiles(path.join(CARPETA_E2E, '..', 'public', 'icono-192.png'))
    await dialogo.getByRole('button', { name: 'Guardar' }).click()
    await expect(dialogo).toHaveCount(0)

    // Aparece en el listado y se descarga de forma privada (sin URL pública)
    const tabla = page.getByRole('table')
    await expect(tabla.getByText(titulo)).toBeVisible()
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      tabla.getByRole('button', { name: 'Descargar' }).first().click(),
    ])
    expect(descarga.suggestedFilename()).toMatch(/\.(png|jpg|jpeg|webp|pdf)$/)
  })

  test('importación de padrón en cuatro pasos', async ({ page }) => {
    // La importación exige `importar_datos`, sembrado solo para ADMIN_JUNTA
    // (D-061): se entra como administrador, no como tesorería.
    await iniciarSesion(page, 'admin', process.env.SGAF_E2E_PASSWORD ?? 'sgaf_dev_2026')

    const marca = Date.now()
    const nombre = `E2E Importado ${marca}`
    const lugar = `Sector Imp ${marca}`

    // El lugar debe existir antes de importar: se crea en el alta de un abonado.
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Abonados y conexiones' })
      .click()
    await page.getByRole('button', { name: 'Nuevo abonado' }).click()
    const alta = page.getByRole('dialog')
    await alta.getByLabel(/Nombre completo/).fill(`E2E Creador ${marca}`)
    await alta.getByLabel('Lugar de la conexión').selectOption('__nuevo__')
    await alta.getByLabel(/Ubicación del lugar nuevo/).fill(lugar)
    await alta.getByLabel('Personas').fill('2')
    await alta.getByRole('button', { name: 'Registrar abonado' }).click()
    await expect(alta).toHaveCount(0)

    // --- Paso 1: archivo ------------------------------------------------
    const csv = await escribirArchivoPrueba(
      'padron-e2e',
      'csv',
      `nombre_completo,lugar\n${nombre},${lugar}\n`,
    )
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Documentos' })
      .click()
    await page.getByRole('tab', { name: 'Importación de padrón' }).click()

    await page.locator('#import-archivo').setInputFiles(csv)

    // --- Paso 2: mapeo (los encabezados ya coinciden con los campos) ----
    await expect(page.getByRole('heading', { name: 'Asignar columnas del archivo' })).toBeVisible()
    await page.getByRole('button', { name: 'Ver vista previa' }).click()

    // --- Paso 3: vista previa sin escribir ------------------------------
    await expect(page.getByRole('heading', { name: 'Vista previa' })).toBeVisible()
    await expect(page.getByText('Listas para importar')).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar importación' }).click()

    // --- Paso 4: confirmación explícita ---------------------------------
    const confirmacion = page.getByRole('dialog')
    await expect(confirmacion).toContainText('Se insertarán')
    await confirmacion.getByRole('button', { name: 'Sí, importar' }).click()

    await expect(page.getByRole('heading', { name: 'Importación finalizada' })).toBeVisible()
    await expect(page.getByText('Insertadas')).toBeVisible()

    // El abonado importado aparece en el padrón.
    await page
      .getByRole('navigation', { name: 'Menú principal' })
      .getByRole('link', { name: 'Abonados y conexiones' })
      .click()
    await page.getByLabel(/Buscar/).first().fill(nombre)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(page.getByText(nombre).filter({ visible: true }).first()).toBeVisible()
  })
})

import { expect, test } from '@playwright/test'
import { iniciarSesion } from './ayudas'

test.describe('login, navegación y logout', () => {
  test('landing pública en / lleva al inicio de sesión', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByRole('link', { name: 'Iniciar sesión' }).first().click()
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'SGAF' })).toBeVisible()
  })

  test('credenciales inválidas muestran error en español', async ({ page }) => {
    await iniciarSesion(page, 'tesoreria', 'clave_incorrecta')
    await expect(page.getByRole('alert')).toContainText(
      /usuario o contraseña incorrectos|intentos/i,
    )
    await expect(page).toHaveURL(/\/login/)
  })

  test('login → shell con menú filtrado → navega por secciones → logout', async ({
    page,
  }) => {
    await iniciarSesion(page)

    // Encabezado con contexto de junta (D-030)
    const banner = page.getByRole('banner')
    await expect(
      banner.getByText('Junta Administradora de Agua Potable Aldea Guadalajara'),
    ).toBeVisible()
    await expect(banner.getByText('tesoreria', { exact: true })).toBeVisible()

    const nav = page.getByRole('navigation', { name: 'Menú principal' })
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible()

    // Tesorería: no debe ver Administración ni Contabilidad (permisos)
    await expect(nav.getByRole('link', { name: 'Administración' })).toHaveCount(0)

    // Navegación al listado real de abonados (Fase 06)
    await nav.getByRole('link', { name: 'Abonados y conexiones' }).click()
    await expect(page.getByRole('heading', { name: 'Abonados y conexiones' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Nuevo abonado' })).toBeVisible()
    await expect(page).toHaveURL(/\/abonados$/)

    await nav.getByRole('link', { name: 'Cobros y recibos' }).click()
    await expect(page.getByRole('heading', { name: 'Cobros y recibos' })).toBeVisible()

    // Volver al inicio
    await nav.getByRole('link', { name: 'Inicio' }).click()
    await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible()

    // Logout
    await page.getByRole('button', { name: /cerrar sesión/i }).click()
    await expect(page).toHaveURL(/\/login/)
    await page.reload()
    await expect(page).toHaveURL(/\/login/)
  })

  test('sin sesión, /abonados redirige a login', async ({ page }) => {
    await page.goto('/abonados')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { name: 'SGAF' })).toBeVisible()
  })

  test('ruta desconocida redirige al inicio (y al login si no hay sesión)', async ({
    page,
  }) => {
    await page.goto('/ruta-que-no-existe')
    await expect(page).toHaveURL(/\/login/)
  })
})

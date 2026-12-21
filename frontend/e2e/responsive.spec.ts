import { expect, test } from '@playwright/test'
import { iniciarSesion } from './ayudas'

test.describe('responsive (guía UI/UX: móvil primero)', () => {
  test('en móvil (375px) el menú es un cajón accesible', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 664 })
    await iniciarSesion(page)

    const nav = page.getByRole('navigation', { name: 'Menú principal' })
    const botonMenu = page.getByRole('button', { name: 'Abrir menú' })

    // El cajón está fuera de pantalla hasta abrirlo
    await expect(botonMenu).toBeVisible()
    await expect(botonMenu).toHaveAttribute('aria-expanded', 'false')
    await expect(nav).not.toBeInViewport()

    await botonMenu.click()
    await expect(botonMenu).toHaveAttribute('aria-expanded', 'true')
    await expect(nav).toBeInViewport()
    await expect(nav.getByRole('link', { name: 'Abonados y conexiones' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cerrar menú' })).toBeVisible()

    // Navegar cierra el cajón
    await nav.getByRole('link', { name: 'Mora y estado de cuenta' }).click()
    await expect(page.getByRole('heading', { name: 'Mora y estado de cuenta' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    // Saltar al contenido (accesibilidad)
    await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toHaveCount(1)
  })

  test('en escritorio el menú lateral está siempre visible sin botón hamburguesa', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await iniciarSesion(page)

    await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveCount(0)
    const nav = page.getByRole('navigation', { name: 'Menú principal' })
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible()
    await expect(nav).toBeInViewport()
  })

  test('el formulario de login es usable en pantalla pequeña', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 664 })
    await page.goto('/login')
    const usuario = page.getByLabel('Usuario')
    await expect(usuario).toBeVisible()
    await usuario.focus()
    await expect(usuario).toBeFocused()
    await page.getByRole('button', { name: /iniciar sesión/i }).click()
    await expect(page.getByText('Ingrese su usuario')).toBeVisible()
  })
})

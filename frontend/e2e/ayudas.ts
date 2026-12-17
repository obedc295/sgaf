import { type Page } from '@playwright/test'

export const USUARIO = process.env.SGAF_E2E_USUARIO ?? 'tesoreria'
export const PASSWORD = process.env.SGAF_E2E_PASSWORD ?? 'sgaf_dev_2026'

export async function iniciarSesion(page: Page, usuario = USUARIO, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Usuario').fill(usuario)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: /iniciar sesión/i }).click()
}

import { type Page } from '@playwright/test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const USUARIO = process.env.SGAF_E2E_USUARIO ?? 'tesoreria'
export const PASSWORD = process.env.SGAF_E2E_PASSWORD ?? 'sgaf_dev_2026'

export async function iniciarSesion(page: Page, usuario = USUARIO, password = PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Usuario').fill(usuario)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: /iniciar sesión/i }).click()
}

/** Archivo temporal para subir en pruebas (devuelve la ruta absoluta). */
export async function escribirArchivoPrueba(
  nombre: string,
  extension: string,
  contenido: string,
): Promise<string> {
  const carpeta = await mkdtemp(path.join(tmpdir(), 'sgaf-e2e-'))
  const ruta = path.join(carpeta, `${nombre}.${extension}`)
  await writeFile(ruta, contenido, 'utf8')
  return ruta
}

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DocumentosPage } from '../src/features/documentos/paginas/DocumentosPage'
import { AuthProvider } from '../src/features/auth/AuthContext'
import { guardarSesion, borrarSesion } from '../src/lib/sesion'
import type { Documento } from '../src/features/documentos/tipos'

const sesion = {
  token: 'tok',
  expira_en: '2026-12-19T22:00:00Z',
  usuario: { id_usuario: 1, nombre_usuario: 'admin' },
  membresias: [
    { junta_id: 1, codigo: 'JG-001', nombre: 'Junta Guadalajara', rol: 'ADMIN_JUNTA', estado: 'ACTIVA' },
  ],
}

const documento: Documento = {
  id_documento: 3,
  id_tipo_documento: 1,
  tipo: 'Acta',
  numero: '012',
  titulo: 'Acta de asamblea ordinaria',
  fecha_documento: '2026-11-05',
  descripcion: 'Aprobación del presupuesto anual',
  archivo: true,
  nombre_archivo: 'acta_012.pdf',
  creado_en: '2026-11-05T10:00:00Z',
  creado_por: 1,
}

const columnasRespuesta = {
  archivo_nombre: 'padron.csv',
  columnas: ['Nombre', 'Sector', 'Teléfono'],
  mapeo: { nombre_completo: 'Nombre' },
}

const previaRespuesta = {
  archivo_nombre: 'padron.csv',
  columnas: ['Nombre', 'Sector', 'Teléfono'],
  mapeo: { nombre_completo: 'Nombre', lugar: 'Sector' },
  filas_total: 3,
  listas: 1,
  duplicadas: 1,
  con_error: 1,
  filas: [
    { fila: 2, estado: 'lista', datos: { nombre_completo: 'María López', lugar: 'Barrio Alto' }, mensajes: [] },
    { fila: 3, estado: 'duplicada', datos: { nombre_completo: 'José Cruz', lugar: 'Centro' }, mensajes: ['Identidad ya registrada'] },
    { fila: 4, estado: 'error', datos: { nombre_completo: '', lugar: 'Centro' }, mensajes: ['Nombre vacío'] },
  ],
}

const resultadoRespuesta = {
  archivo_nombre: 'padron.csv',
  archivo_origen: 'padron.csv',
  filas_total: 3,
  insertadas: 1,
  duplicadas: 1,
  con_error: 1,
  filas: previaRespuesta.filas,
}

interface Llamada {
  url: string
  metodo: string
  form: Record<string, string> | undefined
}

/**
 * Monta DocumentosPage con sesión y fetch simulado por endpoint.
 * Los POST multipart se registran con sus campos de FormData.
 */
function montar(permisos: string[]): { llamadas: Llamada[] } {
  guardarSesion(sesion)
  const llamadas: Llamada[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((entrada: unknown, init?: RequestInit) => {
      const url = String(entrada)
      const metodo = init?.method ?? 'GET'
      const form =
        init?.body instanceof FormData
          ? (Object.fromEntries(init.body.entries()) as Record<string, string>)
          : undefined
      llamadas.push({ url, metodo, form })

      if (url.includes('/api/v1/auth/sesion')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              usuario: { id_usuario: 1, nombre_usuario: 'admin' },
              junta: {
                junta_id: 1,
                codigo: 'JG-001',
                nombre: 'Junta Guadalajara',
                rol: 'ADMIN_JUNTA',
                permisos,
              },
              expira_en: '2026-12-19T22:00:00Z',
            }),
            { status: 200 },
          ),
        )
      }
      if (url.includes('/documentos/tipos')) {
        return Promise.resolve(
          new Response(JSON.stringify([{ id_tipo_documento: 1, nombre: 'Acta' }]), { status: 200 }),
        )
      }
      if (url.includes('/api/v1/documentos') && metodo === 'GET') {
        return Promise.resolve(
          new Response(JSON.stringify({ items: [documento], total: 1 }), { status: 200 }),
        )
      }
      if (url.includes('/importaciones/padron/columnas')) {
        return Promise.resolve(new Response(JSON.stringify(columnasRespuesta), { status: 200 }))
      }
      if (url.includes('/importaciones/padron/vista-previa')) {
        return Promise.resolve(new Response(JSON.stringify(previaRespuesta), { status: 200 }))
      }
      if (url.includes('/importaciones/padron')) {
        return Promise.resolve(new Response(JSON.stringify(resultadoRespuesta), { status: 201 }))
      }
      return Promise.resolve(new Response(JSON.stringify({}), { status: 404 }))
    }),
  )

  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter initialEntries={['/documentos']}>
      <QueryClientProvider client={cliente}>
        <AuthProvider>
          <Routes>
            <Route path="/documentos" element={<DocumentosPage />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { llamadas }
}

/** Archivo de prueba para el input[type=file] (jsdom no permite elegirlo). */
function archivoCsv(nombre: string): File {
  return new File(['nombre,lugar\nMaría López,Barrio Alto\n'], nombre, {
    type: 'text/csv',
  })
}

describe('DocumentosPage (RF-15)', () => {
  it('lista los documentos y oculta la importación a quien no tiene importar_datos', async () => {
    montar(['gestionar_documentos'])

    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Acta de asamblea ordinaria')).toBeInTheDocument()
    expect(within(tabla).getByText('acta_012.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Importación de padrón' })).not.toBeInTheDocument()
    borrarSesion()
  })

  it('exige el archivo en el alta de un documento', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar(['gestionar_documentos', 'importar_datos'])

    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Acta de asamblea ordinaria')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Importación de padrón' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Nuevo documento' }))
    await user.selectOptions(await screen.findByLabelText(/Tipo de documento/), '1')
    await user.type(screen.getByLabelText(/Título/), 'Acta de prueba')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(
      await screen.findByText('Adjunte el archivo del documento (JPG, PNG, WEBP o PDF).'),
    ).toBeInTheDocument()
    expect(
      llamadas.filter((l) => l.metodo === 'POST' && l.url.includes('/api/v1/documentos')),
    ).toHaveLength(0)
    borrarSesion()
  })

  it('importa el padrón: mapeo obligatorio, vista previa y confirmación', async () => {
    const user = userEvent.setup()
    const { llamadas } = montar(['gestionar_documentos', 'importar_datos'])

    const tabla = await screen.findByRole('table')
    expect(within(tabla).getByText('Acta de asamblea ordinaria')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Importación de padrón' }))

    fireEvent.change(document.getElementById('import-archivo') as HTMLInputElement, {
      target: { files: [archivoCsv('padron.csv')] },
    })

    expect(await screen.findByText('Asignar columnas del archivo')).toBeInTheDocument()
    expect(screen.getByText(/3 columnas detectadas/)).toBeInTheDocument()

    // Sin "Lugar" mapeado no se puede ver la vista previa.
    await user.click(screen.getByRole('button', { name: 'Ver vista previa' }))
    expect(
      await screen.findByText('Asigne las columnas obligatorias: Lugar o sector.'),
    ).toBeInTheDocument()
    expect(
      llamadas.filter((l) => l.url.includes('/vista-previa')),
    ).toHaveLength(0)

    await user.selectOptions(screen.getByLabelText(/Lugar o sector/), 'Sector')
    await user.click(screen.getByRole('button', { name: 'Ver vista previa' }))

    expect(await screen.findByText('Vista previa')).toBeInTheDocument()
    expect(screen.getByText('Listas para importar')).toBeInTheDocument()
    expect(screen.getByText('Identidad ya registrada')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirmar importación' }))
    await user.click(await screen.findByRole('button', { name: 'Sí, importar' }))

    expect(await screen.findByText('Importación finalizada')).toBeInTheDocument()
    const post = await waitFor(() =>
      llamadas.find((l) => l.url.endsWith('/api/v1/importaciones/padron')),
    )
    expect(post?.form?.confirmar).toBe('true')
    expect(JSON.parse(post?.form?.mapeo ?? '{}')).toEqual({
      mapeo: { nombre_completo: 'Nombre', lugar: 'Sector' },
    })
    expect(screen.getByText('Duplicadas omitidas')).toBeInTheDocument()
    borrarSesion()
  })
})

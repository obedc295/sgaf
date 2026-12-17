import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EstadoCarga, EstadoError, EstadoVacio, SeccionEnConstruccion } from '../src/features/comun/estados'

describe('estados de interfaz', () => {
  it('EstadoCarga expone role=status con el texto', () => {
    render(<EstadoCarga texto="Cargando sesión…" />)
    const estado = screen.getByRole('status')
    expect(estado).toHaveTextContent('Cargando sesión…')
  })

  it('EstadoVacio muestra título y mensaje', () => {
    render(<EstadoVacio titulo="Sin registros" mensaje="Aún no hay abonados." />)
    expect(screen.getByText('Sin registros')).toBeInTheDocument()
    expect(screen.getByText('Aún no hay abonados.')).toBeInTheDocument()
  })

  it('EstadoError expone role=alert y ejecuta reintentar', async () => {
    const user = userEvent.setup()
    const reintentar = vi.fn()
    render(<EstadoError mensaje="Falló la conexión" onReintentar={reintentar} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Falló la conexión')
    await user.click(screen.getByRole('button', { name: /reintentar/i }))
    expect(reintentar).toHaveBeenCalledTimes(1)
  })

  it('SeccionEnConstruccion indica la fase', () => {
    render(<SeccionEnConstruccion titulo="Cobros y recibos" fase="07" />)
    expect(screen.getByRole('heading', { name: 'Cobros y recibos' })).toBeInTheDocument()
    expect(screen.getByText(/Fase 07/)).toBeInTheDocument()
  })
})

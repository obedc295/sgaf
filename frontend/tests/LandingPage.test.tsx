import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LandingPage } from '../src/features/landing/LandingPage'

describe('LandingPage (página pública)', () => {
  it('presenta el sistema y enlaza al inicio de sesión', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('libro de tu junta')

    const enlaces = screen.getAllByRole('link', { name: 'Iniciar sesión' })
    expect(enlaces.length).toBeGreaterThan(0)
    expect(enlaces[0]).toHaveAttribute('href', '/login')

    expect(screen.getByRole('link', { name: 'Ver módulos' })).toHaveAttribute('href', '#modulos')
    expect(screen.getByRole('heading', { name: 'Padrón y conexiones' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Del libro al sistema en tres pasos' })).toBeInTheDocument()
  })

  it('no enlaza a rutas internas del panel sin sesión', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    )

    const rutas = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(rutas).not.toContain('/inicio')
    expect(rutas).not.toContain('/abonados')
  })
})

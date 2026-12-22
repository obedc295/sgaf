import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CampoPassword } from '../src/features/comun/CampoPassword'

describe('CampoPassword (Fase 14)', () => {
  it('el ojito alterna entre mostrar y ocultar la contraseña', async () => {
    const user = userEvent.setup()
    render(<CampoPassword id="clave" etiqueta="Contraseña" />)

    const input = screen.getByLabelText('Contraseña')
    expect(input).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(input).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('anuncia el error junto al campo', () => {
    render(<CampoPassword id="clave" etiqueta="Contraseña" error="Ingrese su contraseña" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Ingrese su contraseña')
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('aria-invalid', 'true')
  })
})

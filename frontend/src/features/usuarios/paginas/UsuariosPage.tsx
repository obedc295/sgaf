import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { EstadoCarga, EstadoError, EstadoVacio } from '../../comun/estados'
import { Modal } from '../../abonados/componentes/Modal'
import { AlertaError } from '../../abonados/componentes/AlertaError'
import {
  CLASE_BOTON_ACCION_TARJETA,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_INPUT,
} from '../../abonados/componentes/campos'
import { FormCrearUsuario, FormEditarUsuario } from '../componentes/FormUsuario'
import { useRestablecerPassword, useUsuarios } from '../hooks'
import type { UsuarioCreado } from '../api'
import type { UsuarioJunta } from '../../../lib/tipos'

type EstadoModal =
  | { tipo: 'crear' }
  | { tipo: 'editar'; usuario: UsuarioJunta }
  | { tipo: 'password'; usuario: UsuarioJunta }
  | { tipo: 'creado'; r: UsuarioCreado }
  | null

/**
 * Usuarios y roles (Fase 14): alta, cambio de rol, activar/desactivar la
 * membresía y restablecer contraseña. Solo ADMIN_JUNTA (permiso
 * `gestionar_usuarios`); no hay borrado físico para conservar auditoría.
 */
export function UsuariosPage() {
  const { sesion } = useAuth()
  const { data, isLoading, error, refetch } = useUsuarios()
  const [modal, setModal] = useState<EstadoModal>(null)
  const miId = sesion?.usuario.id_usuario

  if (isLoading) return <EstadoCarga texto="Cargando usuarios…" />
  if (error) {
    return (
      <EstadoError
        mensaje="No se pudo cargar la lista de usuarios."
        onReintentar={() => void refetch()}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Usuarios y roles</h1>
          <p className="text-sm text-slate-500">
            Cuentas con acceso a {sesion ? 'esta junta' : 'la junta'}: rol, estado y contraseñas.
          </p>
        </div>
        <button type="button" onClick={() => setModal({ tipo: 'crear' })} className={CLASE_BOTON_PRIMARIO}>
          Nuevo usuario
        </button>
      </div>

      {!data || data.length === 0 ? (
        <EstadoVacio titulo="Sin usuarios" mensaje="Aún no hay cuentas en esta junta.">
          <button
            type="button"
            onClick={() => setModal({ tipo: 'crear' })}
            className="mt-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Crear el primer usuario
          </button>
        </EstadoVacio>
      ) : (
        <>
          <ul className="flex flex-col gap-3 md:hidden">
            {data.map((u) => (
              <TarjetaUsuario
                key={u.id_usuario}
                usuario={u}
                esYo={u.id_usuario === miId}
                onEditar={() => setModal({ tipo: 'editar', usuario: u })}
                onRestablecer={() => setModal({ tipo: 'password', usuario: u })}
              />
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Usuario</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((u) => (
                  <tr key={u.id_usuario} className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-slate-900">
                      {u.nombre_usuario}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{u.nombre_persona ?? '—'}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{u.rol}</td>
                    <td className="px-4 py-3">
                      <ChipsEstado usuario={u} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setModal({ tipo: 'editar', usuario: u })}
                        disabled={u.id_usuario === miId}
                        title={
                          u.id_usuario === miId
                            ? 'No puede modificar su propia membresía'
                            : undefined
                        }
                        className="whitespace-nowrap font-medium text-teal-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setModal({ tipo: 'password', usuario: u })}
                        disabled={u.id_usuario === miId}
                        title={
                          u.id_usuario === miId
                            ? 'Use «Mi perfil» para cambiar su contraseña'
                            : undefined
                        }
                        className="ml-3 whitespace-nowrap font-medium text-teal-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                      >
                        Restablecer contraseña
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {modal?.tipo === 'crear' && (
        <Modal titulo="Nuevo usuario" onCerrar={() => setModal(null)}>
          <FormCrearUsuario onExito={(r) => setModal({ tipo: 'creado', r })} />
        </Modal>
      )}

      {modal?.tipo === 'creado' && (
        <Modal titulo="Usuario creado" onCerrar={() => setModal(null)}>
          <PasswordCreada r={modal.r} onListo={() => setModal(null)} />
        </Modal>
      )}

      {modal?.tipo === 'editar' && (
        <Modal titulo="Editar usuario" onCerrar={() => setModal(null)}>
          <FormEditarUsuario usuario={modal.usuario} onExito={() => setModal(null)} />
        </Modal>
      )}

      {modal?.tipo === 'password' && (
        <Modal titulo="Restablecer contraseña" onCerrar={() => setModal(null)}>
          <RestablecerContrasena
            usuario={modal.usuario}
            onListo={() => setModal(null)}
          />
        </Modal>
      )}
    </div>
  )
}

function ChipsEstado({ usuario }: { usuario: UsuarioJunta }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span
        className={`rounded-md px-2 py-1 text-xs font-medium ${
          usuario.estado === 'ACTIVA'
            ? 'bg-teal-50 text-teal-800'
            : 'bg-slate-100 text-slate-600'
        }`}
      >
        {usuario.estado === 'ACTIVA' ? 'Activo' : 'Inactivo'}
      </span>
      {usuario.debe_cambiar_password && (
        <span className="rounded-md bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
          Debe cambiar contraseña
        </span>
      )}
      {!usuario.activo && (
        <span className="rounded-md bg-red-100 px-2 py-1 text-xs font-medium text-red-800">
          Cuenta desactivada
        </span>
      )}
    </div>
  )
}

function TarjetaUsuario({
  usuario,
  esYo,
  onEditar,
  onRestablecer,
}: {
  usuario: UsuarioJunta
  esYo: boolean
  onEditar: () => void
  onRestablecer: () => void
}) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{usuario.nombre_usuario}</p>
          <p className="mt-0.5 truncate text-sm text-slate-500">
            {usuario.nombre_persona ?? 'Sin persona vinculada'}
          </p>
          <p className="mt-0.5 text-sm text-slate-600">Rol: {usuario.rol}</p>
        </div>
      </div>

      <ChipsEstado usuario={usuario} />

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onEditar}
          disabled={esYo}
          className={CLASE_BOTON_ACCION_TARJETA}
        >
          {esYo ? 'No puede editarse a sí mismo' : 'Editar rol o estado'}
        </button>
        <button
          type="button"
          onClick={onRestablecer}
          disabled={esYo}
          className={CLASE_BOTON_ACCION_TARJETA}
        >
          {esYo ? 'Use «Mi perfil» para su contraseña' : 'Restablecer contraseña'}
        </button>
      </div>
    </li>
  )
}

/** Confirmación y muestra (una sola vez) de la contraseña temporal. */
function RestablecerContrasena({
  usuario,
  onListo,
}: {
  usuario: UsuarioJunta
  onListo: () => void
}) {
  const restablecer = useRestablecerPassword()
  const [temporal, setTemporal] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  const generar = async () => {
    try {
      const r = await restablecer.mutateAsync(usuario.id_usuario)
      setTemporal(r.password_temporal)
    } catch {
      // El error se muestra abajo con AlertaError.
    }
  }

  const copiar = async () => {
    if (!temporal) return
    try {
      await navigator.clipboard.writeText(temporal)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        Se generará una contraseña nueva para{' '}
        <span className="font-medium text-slate-900">{usuario.nombre_usuario}</span>. Sus sesiones
        abiertas se cerrarán y deberá cambiar la contraseña al iniciar sesión.
      </p>

      {temporal ? (
        <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">
            Contraseña temporal (muéstrela una sola vez):
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={temporal}
              aria-label="Contraseña temporal generada"
              className={`${CLASE_INPUT} font-mono`}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" onClick={() => void copiar()} className={CLASE_BOTON_SECUNDARIO}>
              {copiado ? 'Copiada' : 'Copiar'}
            </button>
          </div>
        </div>
      ) : (
        <AlertaError mensaje={restablecer.error ? 'No se pudo restablecer la contraseña.' : null} />
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onListo} className={CLASE_BOTON_SECUNDARIO}>
          {temporal ? 'Cerrar' : 'Cancelar'}
        </button>
        {!temporal && (
          <button
            type="button"
            onClick={() => void generar()}
            disabled={restablecer.isPending}
            className={CLASE_BOTON_PRIMARIO}
          >
            {restablecer.isPending ? 'Generando…' : 'Generar contraseña temporal'}
          </button>
        )}
      </div>
    </div>
  )
}

/** Muestra una sola vez la contraseña del usuario recién creado. */
function PasswordCreada({ r, onListo }: { r: UsuarioCreado; onListo: () => void }) {
  const [copiado, setCopiado] = useState(false)

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(r.password_temporal)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate-600">
        Se creó <span className="font-medium text-slate-900">{r.usuario.nombre_usuario}</span> con
        el rol <span className="font-medium text-slate-900">{r.usuario.rol}</span>.
      </p>

      <div className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
        <p className="text-sm font-medium text-amber-900">Contraseña temporal:</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={r.password_temporal}
            aria-label="Contraseña temporal del usuario creado"
            className={`${CLASE_INPUT} font-mono`}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button type="button" onClick={() => void copiar()} className={CLASE_BOTON_SECUNDARIO}>
            {copiado ? 'Copiada' : 'Copiar'}
          </button>
        </div>
        <p className="text-xs text-amber-900">{r.mensaje}</p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onListo} className={CLASE_BOTON_PRIMARIO}>
          Entendido
        </button>
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { EstadoError } from '../comun/estados'
import { ErrorApi } from '../../lib/api'
import { formatoMonto } from '../cobros/utilidades'
import { useResumenInicio } from '../informes/hooks'
import { puede } from '../../lib/permisos'
import { CLASE_BOTON_PRIMARIO } from '../abonados/componentes/campos'
import {
  IconoCheque,
  IconoCobros,
  IconoContabilidad,
  IconoEgresos,
  IconoFlecha,
  IconoMora,
} from '../../components/iconos'
import type { ResumenInicio } from '../informes/tipos'

// Fecha del día calculada una vez al cargar (evita llamadas impuras en render).
const FECHA_LARGA = new Date().toLocaleDateString('es-HN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/**
 * Inicio: tablero del mes en curso (Fase 10, RF-12). Los indicadores
 * vienen de `/informes/resumen` (D-011): nada se calcula en el navegador
 * salvo proporciones de presentación. Abre directo sobre los datos (sin
 * héroe), con jerarquía sobre el saldo, avisos accionables y acceso al
 * detalle; si el rol no tiene `ver_informes` se explica en vez de fallar.
 */
export function InicioPage() {
  const { sesion, junta } = useAuth()
  const permisos = junta?.permisos ?? []
  const resumen = useResumenInicio()

  const sinPermiso =
    resumen.isError && resumen.error instanceof ErrorApi && resumen.error.status === 403

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Inicio</h1>
          <p className="mt-1 text-sm text-slate-600">
            Hola, {sesion?.usuario.nombre_usuario}. {FECHA_LARGA}.
          </p>
        </div>
        {puede(permisos, 'registrar_cobros') && (
          <Link
            to="/cobros"
            className={`${CLASE_BOTON_PRIMARIO} inline-flex w-full items-center gap-2 transition-colors duration-200 sm:w-auto`}
          >
            <IconoCobros className="size-4" aria-hidden="true" />
            Cobrar mensualidad
          </Link>
        )}
      </div>

      {resumen.isPending && <EsqueletoTablero />}
      {sinPermiso && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-base font-semibold text-slate-800">
            Su rol no incluye el permiso para ver informes
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Pida acceso a la administración para consultar los indicadores financieros del mes.
          </p>
        </div>
      )}
      {resumen.isError && !sinPermiso && (
        <EstadoError
          mensaje="No se pudo cargar el resumen del mes."
          onReintentar={() => void resumen.refetch()}
        />
      )}
      {resumen.data && <Tablero resumen={resumen.data} permisos={permisos} />}
    </div>
  )
}

function Tablero({ resumen, permisos }: { resumen: ResumenInicio; permisos: readonly string[] }) {
  const { periodo, ingresos, egresos, saldo_inicial, saldo_final, abonados } = resumen

  const montoIngresos = Number(ingresos.vigentes_monto)
  const montoEgresos = Number(egresos.vigentes_monto)
  const sumaMovimientos = montoIngresos + montoEgresos
  const pctIngresos = sumaMovimientos > 0 ? (montoIngresos / sumaMovimientos) * 100 : 0

  const sinMovimientos = ingresos.vigentes_cantidad === 0 && egresos.vigentes_cantidad === 0
  const deuda = Number(abonados.monto_adeudado)
  const hayDeuda = deuda > 0 || abonados.moroso > 0 || abonados.cortada > 0

  const pctAlDia =
    abonados.total_conexiones > 0 ? (abonados.al_dia / abonados.total_conexiones) * 100 : 0
  const pctMoroso =
    abonados.total_conexiones > 0 ? (abonados.moroso / abonados.total_conexiones) * 100 : 0
  const pctCortada =
    abonados.total_conexiones > 0 ? (abonados.cortada / abonados.total_conexiones) * 100 : 0

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* 1. Saldo del mes; si falta el inicial, un aviso breve en vez del bloque. */}
      {saldo_final !== null ? (
        <section
          aria-label={`Saldo de ${periodo}`}
          className="rounded-2xl bg-teal-800 px-5 py-4 text-white shadow-sm sm:px-6 sm:py-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-x-6">
            <div className="min-w-0">
              <p className="text-sm font-medium text-teal-100">Saldo de {periodo}</p>
              <p className="mt-1 whitespace-nowrap text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                {formatoMonto(saldo_final)}
              </p>
              {saldo_inicial !== null && (
                <p className="mt-1.5 text-sm text-teal-100">
                  Saldo inicial{' '}
                  <span className="whitespace-nowrap tabular-nums">
                    {formatoMonto(saldo_inicial)}
                  </span>
                </p>
              )}
            </div>
            {puede(permisos, 'ver_informes') && (
              <Link
                to="/informes"
                className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/40 px-3 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-white/10 sm:w-auto"
              >
                Ver informe financiero
                <IconoFlecha className="size-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      ) : (
        <AvisoSaldoInicial
          periodo={periodo}
          puedeRegistrar={puede(permisos, 'gestionar_cierres')}
          puedeVerInforme={puede(permisos, 'ver_informes')}
        />
      )}

      {/* 2. Indicadores principales del mes. */}
      <section
        aria-label="Indicadores principales"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Kpi
          etiqueta={`Ingresos de ${periodo}`}
          valor={formatoMonto(ingresos.vigentes_monto)}
          detalle={`${ingresos.vigentes_cantidad} ${
            ingresos.vigentes_cantidad === 1 ? 'movimiento' : 'movimientos'
          }`}
          tono="teal"
          icono={<IconoCobros className="size-5" aria-hidden="true" />}
        />
        <Kpi
          etiqueta={`Egresos de ${periodo}`}
          valor={formatoMonto(egresos.vigentes_monto)}
          detalle={`${egresos.vigentes_cantidad} ${
            egresos.vigentes_cantidad === 1 ? 'movimiento' : 'movimientos'
          }`}
          tono="slate"
          icono={<IconoEgresos className="size-5" aria-hidden="true" />}
        />
        <Kpi
          etiqueta="Deuda total"
          valor={formatoMonto(abonados.monto_adeudado)}
          detalle={
            abonados.moroso > 0
              ? `${abonados.moroso} ${abonados.moroso === 1 ? 'moroso' : 'morosos'}${
                  abonados.cortada > 0 ? ` · ${abonados.cortada} cortadas` : ''
                }`
              : abonados.cortada > 0
                ? `${abonados.cortada} ${abonados.cortada === 1 ? 'cortada' : 'cortadas'}`
                : 'Sin deuda de mora'
          }
          tono="ambar"
          icono={<IconoMora className="size-5" aria-hidden="true" />}
        />
        <Kpi
          etiqueta="Al día"
          valor={`${abonados.al_dia} de ${abonados.total_conexiones}`}
          detalle={`${Math.round(pctAlDia)}% de las conexiones`}
          tono="verde"
          icono={<IconoCheque className="size-5" aria-hidden="true" />}
        />
      </section>

      {/* 3. Aviso de mora, accionable. */}
      {hayDeuda && (
        <output
          aria-live="polite"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="flex items-start gap-3 sm:min-w-0 sm:flex-1 sm:items-center">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100">
              <IconoMora className="size-5 text-amber-700" aria-hidden="true" />
            </span>
            <p className="min-w-0 flex-1 text-sm text-amber-900">
              {abonados.moroso > 0 && (
                <>
                  <strong className="font-semibold">{abonados.moroso}</strong>{' '}
                  {abonados.moroso === 1 ? 'conexión debe' : 'conexiones deben'}{' '}
                  <strong className="whitespace-nowrap font-semibold tabular-nums">
                    {formatoMonto(deuda)}
                  </strong>
                  {abonados.cortada > 0 && (
                    <>
                      {' '}
                      y <strong className="font-semibold">{abonados.cortada}</strong>{' '}
                      {abonados.cortada === 1 ? 'está cortada' : 'están cortadas'}
                    </>
                  )}
                  .
                </>
              )}
              {abonados.moroso === 0 && abonados.cortada > 0 && (
                <>
                  <strong className="font-semibold">{abonados.cortada}</strong>{' '}
                  {abonados.cortada === 1 ? 'conexión está cortada' : 'conexiones están cortadas'}.
                </>
              )}
            </p>
          </div>
          {puede(permisos, 'ver_estado_cuenta') && (
            <Link
              to="/mora"
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-900 transition-colors duration-200 hover:bg-amber-100 sm:w-auto"
            >
              Revisar mora
              <IconoFlecha className="size-4" aria-hidden="true" />
            </Link>
          )}
        </output>
      )}

      {/* 4. Detalle del período y del padrón (solo barras visuales y anulados). */}
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <section
          aria-label={`Movimientos de ${periodo}`}
          className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Movimientos de {periodo}</h2>
            {puede(permisos, 'gestionar_cierres') && (
              <EnlaceSeccion to="/contabilidad">Ver control</EnlaceSeccion>
            )}
          </div>

          {sinMovimientos ? (
            <p className="mt-4 text-sm text-slate-600">
              Sin ingresos ni egresos registrados en el período.
            </p>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              <div>
                <div
                  aria-hidden="true"
                  className="flex h-2.5 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="bg-teal-600 transition-[width] duration-200 ease-out motion-reduce:transition-none"
                    style={{ width: `${pctIngresos}%` }}
                  />
                  <div className="flex-1 bg-slate-300" />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <Leyenda color="bg-teal-600" texto={`Ingresos ${pctIngresos.toFixed(0)}%`} />
                  <Leyenda
                    color="bg-slate-300"
                    texto={`Egresos ${(100 - pctIngresos).toFixed(0)}%`}
                  />
                </div>
              </div>

              {(ingresos.anulados_cantidad > 0 || egresos.anulados_cantidad > 0) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Anulados
                  </span>
                  <p className="text-xs text-slate-600">
                    Ingresos{' '}
                    <span className="whitespace-nowrap tabular-nums">
                      {formatoMonto(ingresos.anulados_monto)}
                    </span>{' '}
                    ({ingresos.anulados_cantidad}) · Egresos{' '}
                    <span className="whitespace-nowrap tabular-nums">
                      {formatoMonto(egresos.anulados_monto)}
                    </span>{' '}
                    ({egresos.anulados_cantidad})
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Estado de abonados"
          className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Estado de abonados</h2>
            {puede(permisos, 'ver_abonados_conexiones') && (
              <EnlaceSeccion to="/abonados">Ver abonados</EnlaceSeccion>
            )}
          </div>

          {abonados.total_conexiones === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              Aún no hay conexiones activas en el padrón.
            </p>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              <div>
                <div
                  aria-hidden="true"
                  className="flex h-2.5 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="bg-teal-600 transition-[width] duration-200 ease-out motion-reduce:transition-none"
                    style={{ width: `${pctAlDia}%` }}
                  />
                  <div
                    className="bg-amber-500 transition-[width] duration-200 ease-out motion-reduce:transition-none"
                    style={{ width: `${pctMoroso}%` }}
                  />
                  <div
                    className="bg-slate-400 transition-[width] duration-200 ease-out motion-reduce:transition-none"
                    style={{ width: `${pctCortada}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <Leyenda color="bg-teal-600" texto={`Al día ${Math.round(pctAlDia)}%`} />
                  <Leyenda color="bg-amber-500" texto={`Morosos ${Math.round(pctMoroso)}%`} />
                  <Leyenda color="bg-slate-400" texto={`Cortadas ${Math.round(pctCortada)}%`} />
                </div>
              </div>

              {!hayDeuda && (
                <p className="flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  <IconoCheque className="size-4 text-teal-700" aria-hidden="true" />
                  Sin deuda de mora entre las conexiones activas.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

/** Aviso compacto cuando el período no tiene saldo inicial (no un bloque gigante). */
function AvisoSaldoInicial({
  periodo,
  puedeRegistrar,
  puedeVerInforme,
}: {
  periodo: string
  puedeRegistrar: boolean
  puedeVerInforme: boolean
}) {
  return (
    <section
      aria-label="Saldo inicial pendiente"
      className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:gap-4"
    >
      <div className="flex items-start gap-3 sm:min-w-0 sm:flex-1 sm:items-center">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100">
          <IconoContabilidad className="size-5 text-amber-700" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-amber-900">Sin saldo inicial registrado</p>
          <p className="mt-0.5 text-sm text-amber-800">
            La junta debe digitar el saldo inicial en contabilidad para ver el saldo de {periodo} y
            poder cerrar el mes.
          </p>
        </div>
      </div>
      {(puedeVerInforme || puedeRegistrar) && (
        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:items-center sm:gap-3">
          {puedeVerInforme && (
            <Link
              to="/informes"
              className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-sm font-semibold text-amber-900 transition-colors duration-200 hover:bg-amber-100 sm:w-auto sm:border-transparent sm:bg-transparent sm:px-2 sm:underline-offset-4 sm:hover:bg-transparent sm:hover:underline"
            >
              Ver informe financiero
            </Link>
          )}
          {puedeRegistrar && (
            <Link
              to="/contabilidad"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-teal-800 sm:w-auto"
            >
              Registrar saldo inicial
            </Link>
          )}
        </div>
      )}
    </section>
  )
}

/** Tarjeta de indicador: ícono sutil, etiqueta y cifra grande. */
function Kpi({
  etiqueta,
  valor,
  detalle,
  tono,
  icono,
}: {
  etiqueta: string
  valor: string
  detalle: string
  tono: 'teal' | 'slate' | 'ambar' | 'verde'
  icono: ReactNode
}) {
  const contenedores = {
    teal: 'bg-teal-50 text-teal-700',
    slate: 'bg-slate-100 text-slate-600',
    ambar: 'bg-amber-50 text-amber-700',
    verde: 'bg-emerald-50 text-emerald-700',
  } as const
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex min-h-10 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${contenedores[tono]}`}
        >
          {icono}
        </span>
        <p className="min-w-0 text-sm font-medium leading-snug text-slate-600">{etiqueta}</p>
      </div>
      <p className="mt-3 whitespace-nowrap text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
        {valor}
      </p>
      <p className="mt-1 text-sm text-slate-500">{detalle}</p>
    </div>
  )
}

/** Punto de color + etiqueta de leyenda. */
function Leyenda({ color, texto }: { color: string; texto: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-2 rounded-full ${color}`} />
      {texto}
    </span>
  )
}

/** Enlace de texto a otra sección (sin muro de botones). */
function EnlaceSeccion({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-teal-700 underline-offset-4 transition-colors duration-200 hover:text-teal-800 hover:underline"
    >
      {children}
      <IconoFlecha className="size-4" aria-hidden="true" />
    </Link>
  )
}

/** Esqueleto con la misma forma del tablero para no saltar el diseño. */
function EsqueletoTablero() {
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <p className="sr-only" aria-live="polite">
        Cargando el resumen del mes…
      </p>
      <div
        aria-hidden="true"
        className="h-28 animate-pulse rounded-2xl bg-teal-800/25 motion-reduce:animate-none"
      />
      <div aria-hidden="true" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white motion-reduce:animate-none"
          />
        ))}
      </div>
      <div aria-hidden="true" className="grid gap-4 sm:gap-5 lg:grid-cols-2">
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white motion-reduce:animate-none" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white motion-reduce:animate-none" />
      </div>
    </div>
  )
}

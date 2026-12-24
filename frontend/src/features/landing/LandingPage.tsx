import { Link } from 'react-router-dom'
import {
  IconoAbonados,
  IconoCobros,
  IconoContabilidad,
  IconoDocumentos,
  IconoFlecha,
  IconoGota,
  IconoInformes,
  IconoMora,
} from '../../components/iconos'

const ANIO = new Date().getFullYear()

const MODULOS = [
  {
    icono: IconoAbonados,
    titulo: 'Padrón y conexiones',
    texto: 'Abonados, titulares, lugares y conexiones con su estado, número de personas y saldo de conexión.',
  },
  {
    icono: IconoCobros,
    titulo: 'Cobros y recibos',
    texto: 'Mensualidades completas sin pagos parciales y recibo digital listo para imprimir o compartir.',
  },
  {
    icono: IconoMora,
    titulo: 'Mora y estados de cuenta',
    texto: 'Meses vencidos y deuda calculados al momento, con el estado de cuenta año por año.',
  },
  {
    icono: IconoContabilidad,
    titulo: 'Egresos y contabilidad',
    texto: 'Egresos con comprobante y cierres mensuales con saldo inicial y final.',
  },
  {
    icono: IconoInformes,
    titulo: 'Informes y exportaciones',
    texto: 'Listados de mora, recibos y resúmenes en CSV e impresión para la asamblea.',
  },
  {
    icono: IconoDocumentos,
    titulo: 'Documentos y respaldos',
    texto: 'Actas e informes de la junta, con respaldo periódico de la base de datos y los archivos.',
  },
]

const PASOS = [
  {
    titulo: 'Digitaliza el padrón',
    texto: 'Importa tu hoja de cálculo con abonados, lugares y fechas: el sistema valida cada fila antes de guardar.',
  },
  {
    titulo: 'Cobra con recibo',
    texto: 'Registra el cobro del mes en un solo paso, con el total calculado por el servidor y el recibo listo.',
  },
  {
    titulo: 'Supervisa y reporta',
    texto: 'Consulta la mora, los estados de cuenta y los cierres del mes, y exporta los informes cuando los necesites.',
  },
]

/**
 * Landing pública (D-084): presenta el sistema y lleva al inicio de sesión.
 * No exige sesión ni muestra datos de ninguna junta; el panel del usuario
 * vive en `/inicio`.
 */
export function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-full bg-teal-700 text-white">
              <IconoGota className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">SGAF</p>
              <p className="hidden text-xs text-slate-500 sm:block">Juntas de agua potable</p>
            </div>
          </div>
          <nav aria-label="Principal">
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-teal-800"
            >
              Iniciar sesión
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wide text-teal-700">
              Sistema administrativo y financiero
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
              El libro de tu junta, claro y al día
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
              Padrón, cobros con recibo digital, mora, contabilidad y respaldos en un solo lugar.
              Con permisos por rol y cálculos verificados por el servidor.
            </p>
            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-teal-800"
              >
                Iniciar sesión
              </Link>
              <a
                href="#modulos"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors duration-200 hover:bg-slate-50"
              >
                Ver módulos
              </a>
            </div>
          </div>
        </section>

        <section
          id="modulos"
          aria-labelledby="titulo-modulos"
          className="border-t border-slate-200 bg-white py-14"
        >
          <div className="mx-auto max-w-6xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <h2
                id="titulo-modulos"
                className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
              >
                Todo lo que la junta necesita
              </h2>
              <p className="mt-3 text-slate-600">
                Módulos con permisos por rol: cada quien ve solo lo que le corresponde.
              </p>
            </div>
            <ul className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MODULOS.map((m) => (
                <li
                  key={m.titulo}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow duration-200 hover:shadow-md"
                >
                  <span className="flex size-10 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <m.icono className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 font-semibold text-slate-900">{m.titulo}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{m.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="titulo-pasos" className="py-14">
          <div className="mx-auto max-w-6xl px-4">
            <div className="mx-auto max-w-2xl text-center">
              <h2
                id="titulo-pasos"
                className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
              >
                Del libro al sistema en tres pasos
              </h2>
              <p className="mt-3 text-slate-600">
                Una sola carga inicial y de ahí en adelante el sistema genera y calcula por ti.
              </p>
            </div>
            <ol className="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-3">
              {PASOS.map((p, i) => (
                <li key={p.titulo} className="flex gap-4 sm:block">
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-sm font-semibold text-white sm:mb-3"
                  >
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">{p.titulo}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">{p.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="titulo-cta" className="pb-14">
          <div className="mx-auto max-w-6xl px-4">
            <div className="rounded-2xl bg-teal-700 px-6 py-10 text-center shadow-sm sm:px-10">
              <h2
                id="titulo-cta"
                className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
              >
                ¿Listo para entrar?
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-teal-50 sm:text-base">
                Usa el usuario y contraseña que te asignó la junta. Si aún no tienes cuenta,
                solicítala al administrador del sistema.
              </p>
              <Link
                to="/login"
                className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-teal-800 transition-colors duration-200 hover:bg-teal-50"
              >
                Iniciar sesión
                <IconoFlecha className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto max-w-6xl px-4 text-center text-xs leading-relaxed text-slate-500">
          <p>
            SGAF — Sistema de gestión administrativa y financiera para juntas administradoras de
            agua potable.
          </p>
          <p className="mt-1">Honduras · {ANIO}</p>
        </div>
      </footer>
    </div>
  )
}

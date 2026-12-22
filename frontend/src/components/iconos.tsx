/** Iconos SVG inline (sin dependencias), texto siempre acompañado de etiqueta. */

import type { ReactElement, SVGProps } from 'react'

type Props = SVGProps<SVGSVGElement>

function Svg({ children, ...props }: Props) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {children}
    </svg>
  )
}

export const IconoInicio = (p: Props) => (
  <Svg {...p}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V21h14V9.5" />
  </Svg>
)

export const IconoAbonados = (p: Props) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5" />
    <path d="M16 5.5a3.5 3.5 0 0 1 0 7M18 20c-.3-1.5-.9-2.8-1.8-3.8" />
  </Svg>
)

export const IconoCobros = (p: Props) => (
  <Svg {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01M18 12h.01" />
  </Svg>
)

export const IconoMora = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 3" />
  </Svg>
)

export const IconoEgresos = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3v10M8.5 9.5 12 13l3.5-3.5" />
    <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </Svg>
)

export const IconoContabilidad = (p: Props) => (
  <Svg {...p}>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Svg>
)

export const IconoInformes = (p: Props) => (
  <Svg {...p}>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </Svg>
)

export const IconoDocumentos = (p: Props) => (
  <Svg {...p}>
    <path d="M4 6a2 2 0 0 1 2-2h5l2 2h5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
  </Svg>
)

export const IconoAdmin = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" />
  </Svg>
)

export const IconoMenu = (p: Props) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
)

export const IconoCerrar = (p: Props) => (
  <Svg {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>
)

export const IconoSalir = (p: Props) => (
  <Svg {...p}>
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    <path d="M10 8 6 12l4 4M6 12h9" />
  </Svg>
)

export const IconoGota = (p: Props) => (
  <Svg {...p}>
    <path d="M12 3s6 6.4 6 10.5A6 6 0 0 1 6 13.5C6 9.4 12 3 12 3Z" />
  </Svg>
)

export const IconoCheque = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.5 2.5 4.5-5" />
  </Svg>
)

export const IconoFlecha = (p: Props) => (
  <Svg {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
)

export const IconoOjo = (p: Props) => (
  <Svg {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
)

export const IconoOjoCerrado = (p: Props) => (
  <Svg {...p}>
    <path d="M3 3 21 21" />
    <path d="M10.6 10.6a3 3 0 0 0 4.2 4.2" />
    <path d="M9.9 5.2A9.9 9.9 0 0 1 12 5c6 0 9.5 7 9.5 7a13.6 13.6 0 0 1-2.4 3.6M6.6 6.6A13.6 13.6 0 0 0 2.5 12C4 16 7.5 19 12 19c1.3 0 2.5-.2 3.6-.6" />
  </Svg>
)

export const IconoUsuario = (p: Props) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M4.5 20c.9-3.6 3.9-6 7.5-6s6.6 2.4 7.5 6" />
  </Svg>
)

export const ICONOS_SECCION: Record<string, (p: Props) => ReactElement> = {
  Inicio: IconoInicio,
  'Abonados y conexiones': IconoAbonados,
  'Cobros y recibos': IconoCobros,
  'Mora y estado de cuenta': IconoMora,
  Egresos: IconoEgresos,
  'Contabilidad y cierres': IconoContabilidad,
  'Informes y exportaciones': IconoInformes,
  Documentos: IconoDocumentos,
  'Usuarios y roles': IconoAdmin,
}

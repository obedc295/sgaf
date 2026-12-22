"""Semillas de desarrollo (idempotente).

Uso (con migraciones aplicadas):

    .venv/bin/python backend/scripts/seed_dev.py

Crea: junta de demostración, roles, permisos, asignación de permisos a roles,
catálogos operativos iniciales (informe 6.6.1), correlativo RECIBO, tarifa
inicial (cargo fijo), el parámetro de mora de la junta (D-049) y, si la junta
demo no tiene conexiones, 12 conexiones sintéticas (más de una página de 10)
para probar el paginador de «Cobrar» en local y E2E.
Si la variable SGAF_DEV_PASSWORD está definida (solo entorno local), crea el
usuario de desarrollo `tesoreria` con membresía TESORERIA en la junta demo.
NO inserta personas reales (las demo son sintéticas y marcadas como tales).
El umbral de mora es el provisional del informe (2 meses) y cada junta puede
cambiarlo en su configuración (D-011 sigue pendiente para confirmar el valor
y definir exenciones).
"""

from __future__ import annotations

import os
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
BACKEND = RAIZ / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.models import (  # noqa: E402
    Concepto,
    Configuracion,
    Correlativo,
    EstadoPegue,
    Junta,
    Lugar,
    Pegue,
    Permiso,
    Persona,
    Rol,
    RolPermiso,
    Tarifa,
    TipoComprobante,
    TipoDocumento,
    Titularidad,
    Usuario,
    UsuarioJunta,
)


def _cargar_env() -> None:
    archivo = RAIZ / ".env"
    if archivo.exists():
        for linea in archivo.read_text(encoding="utf-8").splitlines():
            linea = linea.strip()
            if not linea or linea.startswith("#") or "=" not in linea:
                continue
            clave, valor = linea.split("=", 1)
            os.environ.setdefault(clave.strip(), valor.strip())


ROLES: list[tuple[str, str]] = [
    ("ADMIN_JUNTA", "Administra miembros, roles, configuración y catálogos de la junta"),
    ("TESORERIA", "Gestiona abonados, tarifas, cobros, recibos, egresos y reportes operativos"),
    ("FISCALIA", "Consulta movimientos, recibos, egresos, comprobantes, cierres e informes"),
    ("PRESIDENCIA", "Consulta general y permisos administrativos definidos por la junta"),
    ("SECRETARIA", "Gestiona documentos/actas y consulta información autorizada"),
    ("LECTURA", "Consulta limitada"),
]

PERMISOS: list[tuple[str, str]] = [
    ("ver_abonados_conexiones", "Ver abonados y conexiones"),
    ("gestionar_datos_maestros", "Crear/editar datos maestros"),
    ("gestionar_titularidades_cortes", "Gestionar titularidades y cortes"),
    ("administrar_tarifas", "Administrar tarifas"),
    ("registrar_cobros", "Registrar cobros y emitir recibos"),
    ("anular_ingresos", "Anular ingresos/recibos"),
    ("gestionar_egresos", "Registrar/anular egresos"),
    ("ver_estado_cuenta", "Ver estado de cuenta y mora"),
    ("ver_informes", "Ver informes"),
    ("exportar_informes", "Exportar informes"),
    ("gestionar_cierres", "Gestionar cierres y conciliaciones"),
    ("gestionar_documentos", "Gestionar documentos"),
    ("gestionar_usuarios", "Gestionar usuarios, membresías y roles"),
    ("cambiar_configuracion_junta", "Cambiar configuración de junta"),
    ("reabrir_periodo", "Reabrir período cerrado (si se aprueba)"),
    ("importar_datos", "Importar datos"),
]

# Asignación inicial configurable (no codificar lógica solo por el nombre del rol).
PERMISOS_POR_ROL: dict[str, list[str]] = {
    "ADMIN_JUNTA": [c for c, _ in PERMISOS],
    "TESORERIA": [
        "ver_abonados_conexiones",
        "gestionar_datos_maestros",
        "gestionar_titularidades_cortes",
        "administrar_tarifas",
        "registrar_cobros",
        "anular_ingresos",
        "gestionar_egresos",
        "ver_estado_cuenta",
        "ver_informes",
        "exportar_informes",
        "gestionar_cierres",
        "gestionar_documentos",
    ],
    "FISCALIA": [
        "ver_abonados_conexiones",
        "ver_estado_cuenta",
        "ver_informes",
        "exportar_informes",
        "gestionar_documentos",
    ],
    "PRESIDENCIA": [
        "ver_abonados_conexiones",
        "ver_estado_cuenta",
        "ver_informes",
        "exportar_informes",
    ],
    "SECRETARIA": ["ver_abonados_conexiones", "ver_informes", "gestionar_documentos"],
    "LECTURA": ["ver_abonados_conexiones", "ver_estado_cuenta", "ver_informes"],
}

ESTADOS_PEGUE = [
    ("ACTIVO", "Conexión en servicio"),
    ("INACTIVO", "Conexión dada de baja"),
]

TIPOS_COMPROBANTE = ["FACTURA", "RECIBO_INTERNO", "OTRO_COMPROBANTE"]

TIPOS_DOCUMENTO = [
    "ACTA",
    "CONVENIO",
    "PERSONERIA_JURIDICA",
    "SERVIDUMBRE",
    "PLANO",
    "OTRO",
]

# Informe 6.6.1
CONCEPTOS: list[tuple[str, bool, bool]] = [
    ("Tarifa mensual", True, True),
    ("Conexión (pago en efectivo)", True, True),
    ("Reconexión", True, True),
    ("Materiales", False, False),
    ("Insumos", False, False),
    ("Pago a trabajadores", False, False),
    ("Servicios", False, False),
    ("Otros egresos", False, False),
]

JUNTA_DEMO = {
    "codigo": "GUADALAJARA",
    "nombre": "Junta Administradora de Agua Potable Aldea Guadalajara",
}

# Más de POR_PAGINA_CONEXIONES (10 en la UI) para que el paginador de la
# pestaña «Cobrar» tenga una segunda página en local y en el E2E de CI.
CONEXIONES_DEMO = 12


def sembrar(session: Session) -> dict[str, int]:
    """Inserta lo que falte. Ejecutar varias veces no duplica filas."""
    conteos: dict[str, int] = {}

    # Junta de demostración (se busca por código, no se hardcodea su ID)
    junta = session.scalar(select(Junta).where(Junta.codigo == JUNTA_DEMO["codigo"]))
    if junta is None:
        junta = Junta(nombre=JUNTA_DEMO["nombre"], codigo=JUNTA_DEMO["codigo"], estado="ACTIVA")
        session.add(junta)
        session.flush()
        conteos["juntas"] = 1

    # Catálogo global de roles
    for nombre, descripcion in ROLES:
        if session.scalar(select(Rol).where(Rol.nombre == nombre)) is None:
            session.add(Rol(nombre=nombre, descripcion=descripcion))
            conteos["roles"] = conteos.get("roles", 0) + 1

    # Permisos
    for codigo, descripcion in PERMISOS:
        if session.scalar(select(Permiso).where(Permiso.codigo == codigo)) is None:
            session.add(Permiso(codigo=codigo, descripcion=descripcion))
            conteos["permisos"] = conteos.get("permisos", 0) + 1
    session.flush()

    # Asignación rol → permisos
    roles = {r.nombre: r for r in session.scalars(select(Rol)).all()}
    permisos = {p.codigo: p for p in session.scalars(select(Permiso)).all()}
    for nombre_rol, codigos in PERMISOS_POR_ROL.items():
        rol = roles[nombre_rol]
        for codigo in codigos:
            existe = session.scalar(
                select(RolPermiso).where(
                    RolPermiso.id_rol == rol.id_rol,
                    RolPermiso.id_permiso == permisos[codigo].id_permiso,
                )
            )
            if existe is None:
                session.add(RolPermiso(id_rol=rol.id_rol, id_permiso=permisos[codigo].id_permiso))
                conteos["roles_permisos"] = conteos.get("roles_permisos", 0) + 1

    # Catálogos operativos
    for nombre, descripcion in ESTADOS_PEGUE:
        if session.scalar(select(EstadoPegue).where(EstadoPegue.nombre == nombre)) is None:
            session.add(EstadoPegue(nombre=nombre, descripcion=descripcion))
            conteos["estados_pegue"] = conteos.get("estados_pegue", 0) + 1

    for nombre in TIPOS_COMPROBANTE:
        if session.scalar(select(TipoComprobante).where(TipoComprobante.nombre == nombre)) is None:
            session.add(TipoComprobante(nombre=nombre))
            conteos["tipos_comprobante"] = conteos.get("tipos_comprobante", 0) + 1

    for nombre in TIPOS_DOCUMENTO:
        if session.scalar(select(TipoDocumento).where(TipoDocumento.nombre == nombre)) is None:
            session.add(TipoDocumento(nombre=nombre))
            conteos["tipos_documento"] = conteos.get("tipos_documento", 0) + 1

    for nombre, es_ingreso, requiere_pegue in CONCEPTOS:
        if session.scalar(select(Concepto).where(Concepto.nombre == nombre)) is None:
            session.add(
                Concepto(
                    nombre=nombre,
                    es_ingreso=es_ingreso,
                    requiere_pegue=requiere_pegue,
                    activo=True,
                )
            )
            conteos["conceptos"] = conteos.get("conceptos", 0) + 1

    # Correlativo de recibos de la junta demo
    corr = session.get(Correlativo, {"junta_id": junta.id_junta, "serie": "RECIBO"})
    if corr is None:
        session.add(Correlativo(junta_id=junta.id_junta, serie="RECIBO", ultimo_numero=0))
        conteos["correlativos"] = 1

    # Tarifa inicial (D-026: cargo fijo mensual; valor por persona en cero)
    tarifa = session.scalar(
        select(Tarifa).where(Tarifa.junta_id == junta.id_junta, Tarifa.activa.is_(True))
    )
    if tarifa is None:
        session.add(
            Tarifa(
                junta_id=junta.id_junta,
                descripcion="Tarifa inicial — cargo fijo mensual",
                cargo_base=Decimal("100.00"),
                valor_x_persona=Decimal("0.00"),
                vigente_desde=date(2026, 1, 1),
                activa=True,
            )
        )
        conteos["tarifas"] = 1

    # Umbral de mora de la junta (D-049): valor provisional del informe (2
    # meses). Cada junta puede cambiarlo; sin fila se usa el mismo defecto.
    from app.services.cobros.mora import CLAVE_UMBRAL, UMBRAL_DEFECTO

    config = session.get(Configuracion, {"junta_id": junta.id_junta, "clave": CLAVE_UMBRAL})
    if config is None:
        session.add(
            Configuracion(
                junta_id=junta.id_junta,
                clave=CLAVE_UMBRAL,
                valor=str(UMBRAL_DEFECTO),
                descripcion="Meses vencidos que vuelven moroso a un abonado (CU-04)",
            )
        )
        conteos["configuracion"] = 1

    # Conexiones sintéticas de la junta demo (no son personas reales).
    # Necesarias para el paginador de «Cobrar» en local y E2E ( > 10 filas ).
    n_pegues = (
        session.scalar(
            select(func.count()).select_from(Pegue).where(Pegue.junta_id == junta.id_junta)
        )
        or 0
    )
    if n_pegues < CONEXIONES_DEMO:
        estado = session.scalar(select(EstadoPegue).where(EstadoPegue.nombre == "ACTIVO"))
        assert estado is not None
        lugar = session.scalar(
            select(Lugar).where(Lugar.junta_id == junta.id_junta).order_by(Lugar.id_lugar)
        )
        if lugar is None:
            lugar = Lugar(
                junta_id=junta.id_junta,
                ubicacion="Sector Demo",
                tipo_lugar="SECTOR",
            )
            session.add(lugar)
            session.flush()
        faltan = CONEXIONES_DEMO - int(n_pegues)
        for i in range(int(n_pegues) + 1, CONEXIONES_DEMO + 1):
            persona = Persona(
                junta_id=junta.id_junta,
                nombre_completo=f"Demo Conexión {i:02d}",
                identidad=None,
            )
            pegue = Pegue(
                junta_id=junta.id_junta,
                id_lugar=lugar.id_lugar,
                id_estado_pegue=estado.id_estado_pegue,
                num_personas=3,
                costo_conexion=Decimal("0.00"),
            )
            session.add_all([persona, pegue])
            session.flush()
            session.add(
                Titularidad(
                    junta_id=junta.id_junta,
                    id_pegue=pegue.id_pegue,
                    id_persona=persona.id_persona,
                    fecha_inicio=date(2026, 1, 1),
                    creado_por=None,
                )
            )
        conteos["conexiones_demo"] = faltan

    # Usuarios de desarrollo local (solo con SGAF_DEV_PASSWORD; nunca en prod).
    # `admin` (ADMIN_JUNTA) existe para probar flujos con `importar_datos`
    # y `gestionar_usuarios`, que TESORERIA no tiene (D-061).
    password_dev = os.environ.get("SGAF_DEV_PASSWORD")
    if password_dev:
        from app.core.security import hash_password

        for nombre_dev, rol_dev in (("tesoreria", "TESORERIA"), ("admin", "ADMIN_JUNTA")):
            usuario_existente = session.scalar(
                select(Usuario).where(Usuario.nombre_usuario == nombre_dev)
            )
            if usuario_existente is not None:
                continue
            usuario = Usuario(
                nombre_usuario=nombre_dev,
                password_hash=hash_password(password_dev),
                activo=True,
            )
            session.add(usuario)
            session.flush()
            session.add(
                UsuarioJunta(
                    junta_id=junta.id_junta,
                    id_usuario=usuario.id_usuario,
                    id_rol=roles[rol_dev].id_rol,
                    id_persona=None,
                    estado="ACTIVA",
                    fecha_incorporacion=date(2026, 1, 1),
                )
            )
            conteos["usuarios"] = conteos.get("usuarios", 0) + 1

    session.commit()
    return conteos


def main() -> int:
    _cargar_env()
    from sqlalchemy import create_engine

    url = os.environ.get("DATABASE_URL")
    if not url:
        print("ERROR: DATABASE_URL no definida")
        return 1
    engine = create_engine(url)
    with Session(engine) as session:
        conteos = sembrar(session)
    if not conteos:
        print("Semillas ya aplicadas (nada que hacer).")
    else:
        print("Semillas insertadas:")
        for tabla, n in sorted(conteos.items()):
            print(f"  {tabla}: {n}")
    print(f"Junta demo: {JUNTA_DEMO['codigo']} (buscar por código, no por ID)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

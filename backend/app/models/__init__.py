"""Modelos del esquema SGAF. Importar todos para registrarlos en Base.metadata."""

from app.models.audit import Auditoria
from app.models.base import Base
from app.models.billing import Ingreso, Mensualidad, Recibo, RegularizacionHistorica
from app.models.catalogs import Concepto, EstadoPegue, TipoComprobante, TipoDocumento
from app.models.documents import Documento
from app.models.expenses import ComprobanteEgreso, Egreso
from app.models.finance import CierreMensual, Conciliacion, Configuracion, Correlativo
from app.models.identity import Junta, Permiso, Rol, RolPermiso, Sesion, Usuario, UsuarioJunta
from app.models.organization import (
    Corte,
    Lugar,
    Pegue,
    Persona,
    TareaConexion,
    Tarifa,
    Titularidad,
)

__all__ = [
    "Auditoria",
    "Base",
    "ComprobanteEgreso",
    "Conciliacion",
    "Configuracion",
    "Correlativo",
    "CierreMensual",
    "Corte",
    "Documento",
    "Egreso",
    "EstadoPegue",
    "Concepto",
    "Ingreso",
    "Junta",
    "Lugar",
    "Mensualidad",
    "Permiso",
    "Pegue",
    "Persona",
    "Recibo",
    "RegularizacionHistorica",
    "Rol",
    "RolPermiso",
    "Sesion",
    "Tarifa",
    "TareaConexion",
    "TipoComprobante",
    "TipoDocumento",
    "Titularidad",
    "Usuario",
    "UsuarioJunta",
]

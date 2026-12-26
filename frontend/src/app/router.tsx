import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../features/auth/AuthContext'
import { LoginPage } from '../features/auth/LoginPage'
import { CambiarPasswordPage } from '../features/auth/CambioPassword'
import { SelectorJuntaPage } from '../features/auth/SelectorJuntaPage'
import { ShellLayout } from '../features/shell/ShellLayout'
import { InicioPage } from '../features/inicio/InicioPage'
import { LandingPage } from '../features/landing/LandingPage'
import { PerfilPage } from '../features/perfil/PerfilPage'
import { VistaSeccion } from '../features/comun/VistaSeccion'
import { RutaPermiso } from '../features/comun/RutaPermiso'
import { AbonadosPage } from '../features/abonados/paginas/AbonadosPage'
import { AbonadoFichaPage } from '../features/abonados/paginas/AbonadoFichaPage'
import { ConexionPage } from '../features/abonados/paginas/ConexionPage'
import { CobrosPage } from '../features/cobros/paginas/CobrosPage'
import { CobroPage } from '../features/cobros/paginas/CobroPage'
import { MorososPage } from '../features/mora/paginas/MorososPage'
import { EstadoCuentaPage } from '../features/mora/paginas/EstadoCuentaPage'
import { EgresosPage } from '../features/egresos/paginas/EgresosPage'
import { ContabilidadPage } from '../features/contabilidad/paginas/ContabilidadPage'
import { InformesPage } from '../features/informes/paginas/InformesPage'
import { DocumentosPage } from '../features/documentos/paginas/DocumentosPage'
import { UsuariosPage } from '../features/usuarios/paginas/UsuariosPage'
import { VerificacionPage } from '../features/verificacion/VerificacionPage'
import { SECCIONES } from '../lib/permisos'

// Abonados (06), cobros (07), mora (08), egresos/contabilidad (09),
// informes (10), documentos (11) y usuarios/roles (14) tienen sus propias
// rutas más abajo.
const seccionesPendientes = SECCIONES.filter(
  (s) =>
    s.ruta !== '/inicio' &&
    s.ruta !== '/abonados' &&
    s.ruta !== '/cobros' &&
    s.ruta !== '/mora' &&
    s.ruta !== '/egresos' &&
    s.ruta !== '/contabilidad' &&
    s.ruta !== '/informes' &&
    s.ruta !== '/documentos' &&
    s.ruta !== '/administracion',
)

export function Router() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cambiar-password" element={<CambiarPasswordPage />} />
          <Route path="/seleccionar-junta" element={<SelectorJuntaPage />} />
          {/* Verificación pública del QR del recibo (D-086): sin sesión. */}
          <Route path="/verificar/:codigo" element={<VerificacionPage />} />
          <Route element={<ShellLayout />}>
            <Route path="/inicio" element={<InicioPage />} />
            <Route path="/perfil" element={<PerfilPage />} />
            <Route
              path="/abonados"
              element={
                <RutaPermiso codigo="ver_abonados_conexiones">
                  <AbonadosPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/abonados/:id"
              element={
                <RutaPermiso codigo="ver_abonados_conexiones">
                  <AbonadoFichaPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/conexiones/:id"
              element={
                <RutaPermiso codigo="ver_abonados_conexiones">
                  <ConexionPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/cobros"
              element={
                <RutaPermiso codigo="registrar_cobros">
                  <CobrosPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/cobros/:id_pegue"
              element={
                <RutaPermiso codigo="registrar_cobros">
                  <CobroPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/mora"
              element={
                <RutaPermiso codigo="ver_estado_cuenta">
                  <MorososPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/mora/estado/:id_pegue"
              element={
                <RutaPermiso codigo="ver_estado_cuenta">
                  <EstadoCuentaPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/egresos"
              element={
                <RutaPermiso codigo="gestionar_egresos">
                  <EgresosPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/contabilidad"
              element={
                <RutaPermiso codigo="gestionar_cierres">
                  <ContabilidadPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/informes"
              element={
                <RutaPermiso codigo="ver_informes">
                  <InformesPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/documentos"
              element={
                <RutaPermiso codigo="gestionar_documentos">
                  <DocumentosPage />
                </RutaPermiso>
              }
            />
            <Route
              path="/administracion"
              element={
                <RutaPermiso codigo="gestionar_usuarios">
                  <UsuariosPage />
                </RutaPermiso>
              }
            />
            {seccionesPendientes.map((s) => (
              <Route key={s.ruta} path={s.ruta} element={<VistaSeccion seccion={s} />} />
            ))}
          </Route>
          <Route path="*" element={<Navigate to="/inicio" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

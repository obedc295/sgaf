import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../features/auth/AuthContext'
import { LoginPage } from '../features/auth/LoginPage'
import { SelectorJuntaPage } from '../features/auth/SelectorJuntaPage'
import { ShellLayout } from '../features/shell/ShellLayout'
import { InicioPage } from '../features/inicio/InicioPage'
import { VistaSeccion } from '../features/comun/VistaSeccion'
import { RutaPermiso } from '../features/comun/RutaPermiso'
import { AbonadosPage } from '../features/abonados/paginas/AbonadosPage'
import { AbonadoFichaPage } from '../features/abonados/paginas/AbonadoFichaPage'
import { ConexionPage } from '../features/abonados/paginas/ConexionPage'
import { SECCIONES } from '../lib/permisos'

// El listado de abonados (Fase 06) tiene sus propias rutas más abajo.
const seccionesPendientes = SECCIONES.filter((s) => s.ruta !== '/' && s.ruta !== '/abonados')

export function Router() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/seleccionar-junta" element={<SelectorJuntaPage />} />
          <Route element={<ShellLayout />}>
            <Route path="/" element={<InicioPage />} />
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
            {seccionesPendientes.map((s) => (
              <Route key={s.ruta} path={s.ruta} element={<VistaSeccion seccion={s} />} />
            ))}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

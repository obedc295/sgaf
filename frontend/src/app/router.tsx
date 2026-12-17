import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../features/auth/AuthContext'
import { LoginPage } from '../features/auth/LoginPage'
import { SelectorJuntaPage } from '../features/auth/SelectorJuntaPage'
import { ShellLayout } from '../features/shell/ShellLayout'
import { InicioPage } from '../features/inicio/InicioPage'
import { VistaSeccion } from '../features/comun/VistaSeccion'
import { SECCIONES } from '../lib/permisos'

const seccionesSinInicio = SECCIONES.filter((s) => s.ruta !== '/')

export function Router() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/seleccionar-junta" element={<SelectorJuntaPage />} />
          <Route element={<ShellLayout />}>
            <Route path="/" element={<InicioPage />} />
            {seccionesSinInicio.map((s) => (
              <Route key={s.ruta} path={s.ruta} element={<VistaSeccion seccion={s} />} />
            ))}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

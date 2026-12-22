/**
 * Hooks de usuarios con TanStack Query: el listado y el catálogo de roles
 * se leen por separado; crear, editar y restablecer invalidan el listado.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiUsuarios from './api'

export const clavesUsuarios = {
  listado: ['usuarios'] as const,
  roles: ['roles'] as const,
}

export function useUsuarios() {
  return useQuery({
    queryKey: clavesUsuarios.listado,
    queryFn: apiUsuarios.listarUsuarios,
  })
}

export function useRoles() {
  return useQuery({
    queryKey: clavesUsuarios.roles,
    queryFn: apiUsuarios.listarRoles,
  })
}

export function useCrearUsuario() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: apiUsuarios.crearUsuario,
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesUsuarios.listado })
    },
  })
}

export function useEditarUsuario() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id: number; datos: { rol?: string; estado?: string } }) =>
      apiUsuarios.editarUsuario(id, datos),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesUsuarios.listado })
    },
  })
}

export function useRestablecerPassword() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => apiUsuarios.restablecerPassword(id),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: clavesUsuarios.listado })
    },
  })
}

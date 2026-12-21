/**
 * Hooks de documentos con TanStack Query: catálogo y listado se leen por
 * separado; alta y edición invalidan el listado para refrescar la tabla.
 * La importación no usa query (es un flujo de dos pasos con estado local).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as apiDocumentos from './api'
import type { MetadatosDocumento } from './tipos'

export const clavesDocumentos = {
  tipos: ['tipos-documento'] as const,
  listado: (q: string, idTipo: number | undefined) =>
    ['documentos', q, idTipo ?? 0] as const,
}

export function useTiposDocumento() {
  return useQuery({
    queryKey: clavesDocumentos.tipos,
    queryFn: apiDocumentos.listarTiposDocumento,
  })
}

export function useDocumentos(q: string, idTipoDocumento: number | undefined) {
  return useQuery({
    queryKey: clavesDocumentos.listado(q, idTipoDocumento),
    queryFn: () => apiDocumentos.listarDocumentos(q || undefined, idTipoDocumento),
  })
}

export function useCrearDocumento() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: ({ metadatos, archivo }: { metadatos: MetadatosDocumento; archivo: File }) =>
      apiDocumentos.crearDocumento(metadatos, archivo),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: ['documentos'] })
    },
  })
}

export function useModificarDocumento() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      metadatos,
      archivo,
    }: {
      id: number
      metadatos: MetadatosDocumento
      archivo?: File
    }) =>
      apiDocumentos.modificarDocumento(id, metadatos).then(async (documento) =>
        archivo ? apiDocumentos.reemplazarArchivo(id, archivo) : documento,
      ),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: ['documentos'] })
    },
  })
}

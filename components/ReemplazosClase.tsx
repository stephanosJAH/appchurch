import { useState } from "react";
import { Alert, View } from "react-native";
import { cicloDe, maestrosDe, nombrePersona, useReemplazos } from "../lib/queries/zonas";
import type { ClaseMinisterio, PersonaZona, Zona } from "../lib/types";
import { confirmarGuardado } from "./Confirmacion";
import { ErrorCarga } from "./EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "./FilaLista";
import { SelectorSimple } from "./SelectorSimple";
import { Button, Label, Muted } from "./ui";

// Autorizar a alguien no lo marca como presente. Eso se registra en la lista.
export function ReemplazosClase({ ministerioId, clase, zonas, personas }: {
  ministerioId: string;
  clase: ClaseMinisterio;
  zonas: Zona[];
  personas: PersonaZona[];
}) {
  const { consulta, cambiar } = useReemplazos(ministerioId, clase.id, true);
  const [zonaId, setZonaId] = useState<string | null>(null);
  const [miembroId, setMiembroId] = useState<string | null>(null);
  const zona = zonas.find((z) => z.id === zonaId);
  const permisos = consulta.data ?? [];
  const titulares = zona ? maestrosDe(zona, cicloDe(clase.fecha)) : [];
  const candidatos = personas.filter((p) => p.es_integrante && !titulares.includes(p.miembro_id)
    && !permisos.some((k) => k.zona_id === zonaId && k.miembro_id === p.miembro_id));
  const guardar = (z: string, m: string, quitar: boolean) => {
    if (cambiar.isPending) return;
    cambiar.mutate({ zona: z, miembro: m, quitar }, {
      onSuccess: () => {
        setMiembroId(null);
        confirmarGuardado(quitar ? "Permiso revocado" : "Reemplazo autorizado");
      },
      onError: (e) => Alert.alert("No se pudo cambiar el permiso", e.message),
    });
  };

  return (
    <View className="mt-6 gap-3">
      <Label>Reemplazos de hoy</Label>
      <Muted>Solo habilita la lista y la ofrenda de esta clase hasta medianoche. Elegí a alguien con cuenta vinculada.</Muted>
      {consulta.isPending ? <FilasCargando filas={2} avatar={false} /> : consulta.isError ? (
        <ErrorCarga reintentar={() => consulta.refetch()} />
      ) : (
        <>
          {permisos.length > 0 && (
            <BloqueLista>
              {permisos.map((k, i) => {
                const persona = nombrePersona(personas.find((p) => p.miembro_id === k.miembro_id));
                const nombre = zonas.find((z) => z.id === k.zona_id)?.nombre ?? "Zona inactiva";
                const revocar = () => Alert.alert("Revocar permiso", `¿Quitarle a ${persona} el acceso a ${nombre}?`, [
                  { text: "Cancelar", style: "cancel" },
                  { text: "Revocar", style: "destructive", onPress: () => guardar(k.zona_id, k.miembro_id, true) },
                ]);
                return (
                  <FilaLista key={k.zona_id + k.miembro_id} primero={i === 0} titulo={persona} detalle={nombre}
                    fin={<AccionFila icono="close-circle-outline" etiqueta={`Revocar permiso de ${persona} en ${nombre}`}
                      disabled={cambiar.isPending} onPress={revocar} />} />
                );
              })}
            </BloqueLista>
          )}
          <View>
            <SelectorSimple etiqueta="Zona a cubrir" valor={zonaId} bloqueado={cambiar.isPending}
              opciones={zonas.map(({ id, nombre }) => ({ id, nombre }))}
              alElegir={(id) => { setZonaId(id); setMiembroId(null); }} />
            {zona && (candidatos.length ? (
              <SelectorSimple etiqueta="Reemplazante" valor={miembroId} bloqueado={cambiar.isPending}
                opciones={candidatos.map((p) => ({ id: p.miembro_id, nombre: nombrePersona(p) }))}
                alElegir={setMiembroId} />
            ) : <Muted>No hay otros integrantes disponibles para esta zona.</Muted>)}
            {zona && miembroId && candidatos.some((p) => p.miembro_id === miembroId) && (
              <Button title="Autorizar reemplazo" loading={cambiar.isPending}
                onPress={() => guardar(zona.id, miembroId, false)} />
            )}
          </View>
        </>
      )}
    </View>
  );
}

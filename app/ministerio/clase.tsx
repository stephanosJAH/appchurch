import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { ReemplazosClase } from "../../components/ReemplazosClase";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { RichTextView } from "../../components/RichTextView";
import { Body, Button, Card, KeyboardScrollView, Label, Muted, Screen, Title } from "../../components/ui";
import { formatFechaLarga, formatMoneda } from "../../lib/date";
import { estaVacio } from "../../lib/richText";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import { hoyJunior, nombrePersona, useClases, usePermisoZonas, usePersonasZonas, useZonas } from "../../lib/queries/zonas";

// Un domingo de clases (0055): la reunión del ministerio —la de los maestros,
// que trae el tema y el contenido que dan todas las zonas— y la lista y la
// ofrenda de cada zona. Las notas internas (0063) llegan solo a los líderes. El contenido se edita en la reunión (solo líderes);
// desde acá cada maestro abre la lista de su zona, o de la que cubra.

export default function ClaseDetalle() {
  const { ministerioId: mid, reunionId: rid } = useLocalSearchParams<{ ministerioId: string; reunionId: string }>();
  const ministerioId = String(mid);
  const reunionId = String(rid);
  const router = useRouter();
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.puedeVer && ministerio?.tiene_zonas === true;
  const { data: clases = [], isPending } = useClases(ministerioId, habilitado);
  const { data: zonas = [], isError: errorZonas, isPending: cargandoZonas, refetch: recargarZonas } = useZonas(ministerioId, habilitado);
  const { data: personas = [], isError: errorPersonas, isPending: cargandoPersonas, refetch: recargarPersonas } = usePersonasZonas(ministerioId, habilitado);

  const clase = clases.find((c) => c.id === reunionId);
  const nombres = new Map(personas.map((p) => [p.miembro_id, nombrePersona(p)]));
  const zonasDeLaClase = zonas.filter((z) =>
    (permiso.gestiona(z.id) || permiso.cobertura(z.id) === reunionId) &&
    (z.activa || clase?.zonas.some((cz) => cz.zona_id === z.id)));
  // Un maestro no reabre una clase anterior: sus notas se leen acá.
  const conNotas = zonasDeLaClase.flatMap((zona) => {
    const notas = clase?.zonas.find((cz) => cz.zona_id === zona.id)?.notas;
    return notas && !estaVacio(notas) ? [{ zona, notas }] : [];
  });
  const activo = ministerio?.activo !== false;

  if (habilitado && (errorZonas || errorPersonas)) {
    return <Screen><ErrorCarga reintentar={() => { recargarZonas(); recargarPersonas(); }} /></Screen>;
  }
  if (!habilitado || !clase || cargandoZonas || cargandoPersonas) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Domingo" }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || !ministerio || (habilitado && (isPending || cargandoZonas || cargandoPersonas)) ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono={habilitado ? "help-circle-outline" : "lock-closed-outline"}
              titulo={habilitado ? "No encontramos esta reunión" : "Solo para líderes y maestros"}
              detalle={
                habilitado
                  ? "Puede que un líder la haya eliminado."
                  : "Los domingos los ven los líderes del ministerio y los maestros de cada zona."
              }
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Domingo" }} />
      <Title className="mb-4 px-1">{formatFechaLarga(clase.fecha)}</Title>

      <Card className="mb-2">
        <Muted>Tema</Muted>
        <Body className="mt-0.5">{clase.tema || "Sin tema cargado"}</Body>
        {clase.contenido && !estaVacio(clase.contenido) ? (
          <View className="mt-3">
            <RichTextView descripcion={clase.contenido} />
          </View>
        ) : null}
      </Card>
      {permiso.esLider && clase.notas && !estaVacio(clase.notas) ? (
        <>
          <Card className="mb-2 mt-2">
            <Muted>Notas internas</Muted>
            <View className="mt-1">
              <RichTextView descripcion={clase.notas} />
            </View>
          </Card>
          <Muted className="mb-2 px-1">
            Solo las ven los líderes y administración.
            {activo && (!clase.contenido || estaVacio(clase.contenido))
              ? " Si son el contenido de la clase, revisalas y pasalas desde «Editar la reunión»."
              : ""}
          </Muted>
        </>
      ) : null}
      {permiso.esLider && activo ? (
        <View className="mb-2 mt-2">
          <Button
            title="Editar la reunión"
            icon="create-outline"
            variant="outline"
            size="sm"
            onPress={() =>
              router.push({
                pathname: "/reunion/nueva",
                params: { origen: "ministerio", ministerioId, reunionId },
              })
            }
          />
        </View>
      ) : (
        <Muted className="mb-2 px-1">Lo acordado en la reunión de maestros. Lo edita un líder.</Muted>
      )}

      {clase.ofrenda_total != null ? (
        <Muted className="mt-2 px-1">
          Ofrenda de la reunión: {formatMoneda(clase.ofrenda_total)}
          {Number(clase.ofrenda_zonas ?? 0) > 0 ? `, con ${formatMoneda(clase.ofrenda_zonas)} de las zonas` : ""}
        </Muted>
      ) : null}

      <View className="mb-2 mt-6 px-1">
        <Label>Registro por zona</Label>
      </View>
      <BloqueLista>
        {zonasDeLaClase.map((z, i) => {
          const editable = z.activa && activo && permiso.puedeTomar(z.id, clase);
          const lista = clase.zonas.find((cz) => cz.zona_id === z.id);
          const presentes = lista?.asistencias.filter((a) => a.presente).length ?? 0;
          const dieron = (lista?.maestros ?? []).map((m) => nombres.get(m.miembro_id) ?? "Sin nombre");
          return (
            <FilaLista
              key={z.id}
              primero={i === 0}
              titulo={z.nombre}
              detalle={
                lista
                  ? `${presentes} de ${lista.asistencias.length} presentes · ${
                      lista.ofrenda != null ? `ofrenda ${formatMoneda(lista.ofrenda)}` : "sin ofrenda cargada"
                    }`
                  : "Falta registrar la clase"
              }
              pie={
                dieron.length ? (
                  <Muted numberOfLines={1} className="mt-0.5">Dio la clase: {dieron.join(", ")}</Muted>
                ) : undefined
              }
              onPress={
                editable
                  ? () => router.push({ pathname: "/ministerio/lista", params: { ministerioId, zonaId: z.id, reunionId } })
                  : undefined
              }
              accessibilityHint={editable ? (lista ? "Abre la clase para corregirla" : "Abre la clase para registrarla") : undefined}
            />
          );
        })}
      </BloqueLista>
      {conNotas.length > 0 && (
        <View className="mb-2 mt-6 px-1">
          <Label>Notas de las clases</Label>
        </View>
      )}
      {conNotas.map(({ zona, notas }) => (
        <Card key={zona.id} className="mb-2">
          <Muted>{zona.nombre}</Muted>
          <View className="mt-1">
            <RichTextView descripcion={notas} />
          </View>
        </Card>
      ))}
      {permiso.esLider && activo && clase.fecha === hoyJunior() && (
        <ReemplazosClase ministerioId={ministerioId} clase={clase}
          zonas={zonas.filter((z) => z.activa)} personas={personas} />
      )}
    </KeyboardScrollView>
  );
}

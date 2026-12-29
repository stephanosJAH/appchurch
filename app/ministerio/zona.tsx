import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, Chip, KeyboardScrollView, Label, LinkAction, Muted, Screen } from "../../components/ui";
import { calcularEdad, formatFechaCorta } from "../../lib/date";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  PREMIOS,
  cicloActual,
  fueraDeRango,
  maestrosDe,
  nombrePersona,
  rangoZona,
  useClases,
  usePermisoZonas,
  usePersonasZonas,
  usePremios,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Una zona (0052): sus alumnos con la edad a la vista (marca a quien quedó
// fuera de rango), sus maestros, la última lista y los premios del año. El
// maestro de la zona y los líderes la gestionan. La cobertura solo abre la lista.

export default function ZonaDetalle() {
  const { id, ministerioId: mid } = useLocalSearchParams<{ id: string; ministerioId: string }>();
  const ministerioId = String(mid);
  const zonaId = String(id);
  const router = useRouter();
  const { soyLider, isLoading: cargandoLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.gestiona(zonaId) && ministerio?.tiene_zonas === true;
  const { data: zonas = [], isPending, isError, refetch } = useZonas(ministerioId, habilitado);
  const { data: personas = [] } = usePersonasZonas(ministerioId, habilitado);
  const { data: clases = [] } = useClases(ministerioId, habilitado);
  const [anio, setAnio] = useState(cicloActual);
  const { data: premios = [] } = usePremios(ministerioId, anio, habilitado);

  const puedePremiar = permiso.esLider || (permiso.propias.has(zonaId) && anio === cicloActual());
  const zona = zonas.find((z) => z.id === zonaId);
  const gestiona = permiso.gestiona(zonaId) && ministerio?.activo !== false && zona?.activa !== false;
  const porId = new Map(personas.map((p) => [p.miembro_id, p]));

  const alumnos = (zona?.alumnos ?? [])
    .map((a) => {
      const p = porId.get(a.miembro_id);
      const edad = calcularEdad(p?.fecha_nacimiento);
      return { miembroId: a.miembro_id, nombre: nombrePersona(p), edad, fuera: zona ? fueraDeRango(zona, edad) : false };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const fueraDeRangoN = alumnos.filter((a) => a.fuera).length;
  const maestros = zona ? maestrosDe(zona).map((m) => nombrePersona(porId.get(m))) : [];

  const ultima = clases
    .map((c) => ({ fecha: c.fecha, lista: c.zonas.find((z) => z.zona_id === zonaId) }))
    .find((c) => c.lista);
  const presentes = ultima?.lista?.asistencias.filter((a) => a.presente).length ?? 0;

  if (!habilitado || !zona) {
    const cargando = cargandoLider || permiso.isLoading || !ministerio || (habilitado && isPending);
    return (
      <Screen>
        <Stack.Screen options={{ title: "Zona" }} />
        <View className="p-4 pt-5">
          {cargando ? (
            <FilasCargando filas={4} avatar={false} />
          ) : isError ? (
            <ErrorCarga reintentar={() => void refetch()} />
          ) : (
            <EstadoVacio
              icono={habilitado ? "help-circle-outline" : "lock-closed-outline"}
              titulo={habilitado ? "No encontramos esta zona" : "Solo para líderes y maestros"}
              detalle={
                habilitado
                  ? "Puede que un líder la haya eliminado."
                  : "Las zonas las ven los líderes del ministerio y los maestros de cada clase."
              }
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <View className="flex-1">
      <Stack.Screen
        options={{
          title: zona.nombre,
          headerRight: permiso.esLider
            ? () => (
                <LinkAction
                  title="Editar"
                  onPress={() =>
                    router.push({ pathname: "/ministerio/zona-editar", params: { ministerioId, id: zonaId } })
                  }
                />
              )
            : undefined,
        }}
      />
      <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: gestiona ? 120 : 32 }}>
        <View className="mb-4 flex-row flex-wrap gap-2 px-1">
          {rangoZona(zona) ? <Chip tone="neutral">{rangoZona(zona)}</Chip> : null}
          {permiso.propias.has(zonaId) ? <Chip tone="gold">Tu clase</Chip> : null}
          {!zona.activa ? <Chip tone="danger">Dada de baja</Chip> : null}
        </View>
        <Muted className="mb-4 px-1">
          {maestros.length
            ? `Maestros ${cicloActual()}: ${maestros.join(", ")}`
            : `Sin maestros para ${cicloActual()} todavía.`}
        </Muted>

        {zona.activa && (
          <View className="mb-6">
            <Button
              title="Registrar clase"
              icon="checkbox-outline"
              onPress={() => router.push({ pathname: "/ministerio/lista", params: { ministerioId, zonaId } })}
            />
            <Muted className="mt-2 px-1">
              {ultima
                ? `Última lista: ${formatFechaCorta(ultima.fecha)} · ${presentes} de ${ultima.lista!.asistencias.length} presentes`
                : "Todavía no se tomó lista en esta zona."}
            </Muted>
          </View>
        )}

        <View className="mb-2 px-1">
          <Label>
            Alumnos · {alumnos.length}
            {fueraDeRangoN ? ` · ${fueraDeRangoN} fuera de rango` : ""}
          </Label>
        </View>
        {alumnos.length === 0 ? (
          <EstadoVacio
            icono="happy-outline"
            titulo="Todavía no hay alumnos"
            detalle={gestiona ? "Sumá a los chicos de esta clase desde el botón de abajo." : "El maestro de la zona todavía no sumó chicos."}
          />
        ) : (
          <BloqueLista>
            {alumnos.map((a, i) => (
              <FilaLista
                key={a.miembroId}
                primero={i === 0}
                titulo={a.nombre}
                detalle={a.edad != null ? `${a.edad} ${a.edad === 1 ? "año" : "años"}` : "Sin fecha de nacimiento"}
                pie={a.fuera ? <View className="mt-1"><Chip tone="gold">Fuera de rango</Chip></View> : undefined}
                onPress={
                  gestiona
                    ? () =>
                        router.push({
                          pathname: "/ministerio/alumno",
                          params: { ministerioId, zonaId, miembroId: a.miembroId },
                        })
                    : undefined
                }
                accessibilityHint={gestiona ? "Abre las opciones del alumno" : undefined}
              />
            ))}
          </BloqueLista>
        )}

        <View className="mb-2 mt-6 flex-row items-center justify-between px-1">
          <Label>Premios {anio}</Label>
          <View className="flex-row">
            <AccionFila icono="chevron-back" etiqueta="Año anterior" onPress={() => setAnio((a) => a - 1)} />
            <AccionFila
              icono="chevron-forward"
              etiqueta="Año siguiente"
              disabled={anio >= cicloActual()}
              onPress={() => setAnio((a) => a + 1)}
            />
          </View>
        </View>
        <BloqueLista>
          {PREMIOS.map((p, i) => {
            const elegido = premios.find((x) => x.zona_id === zonaId && x.tipo === p.tipo);
            return (
              <FilaLista
                key={p.tipo}
                primero={i === 0}
                inicio={<Ionicons name="trophy-outline" size={20} color={colors.tertiary} />}
                titulo={p.titulo}
                detalle={elegido ? nombrePersona(porId.get(elegido.miembro_id)) : "Sin elegir"}
                onPress={
                  puedePremiar
                    ? () =>
                        router.push({
                          pathname: "/ministerio/premio",
                          params: { ministerioId, zonaId, tipo: p.tipo, anio: String(anio) },
                        })
                    : undefined
                }
                accessibilityHint={puedePremiar ? "Elegir al premiado" : undefined}
              />
            );
          })}
        </BloqueLista>
      </KeyboardScrollView>
      {gestiona && (
        <BotonFlotante
          etiqueta="Agregar alumno"
          icono="person-add-outline"
          onPress={() => router.push({ pathname: "/ministerio/alumno-nuevo", params: { ministerioId, zonaId } })}
        />
      )}
    </View>
  );
}

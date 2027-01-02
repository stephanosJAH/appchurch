import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { KeyboardScrollView, Label, Muted, Screen, Title } from "../../components/ui";
import { formatFechaLarga, formatMoneda } from "../../lib/date";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import { useClases, useHoyJunior, usePermisoZonas, useZonas } from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Inicio del maestro (UPA-33): su zona, o la que cubre hoy, y la clase de la
// fecha actual. Si falta la reunión de hoy lo dice: nunca ofrece la anterior.
// Los domingos pasados están en Historial. El reemplazo solo abre contenido y
// lista. Cumpleaños (UPA-39) y seguimiento (UPA-37) van como filas de cada zona.

export default function MiClase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const hoy = useHoyJunior();
  const { soyLider, isLoading: cargandoLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.puedeVer && ministerio?.tiene_zonas === true && ministerio.activo !== false;
  const qZonas = useZonas(ministerioId, habilitado);
  const qClases = useClases(ministerioId, habilitado);
  const recargar = () => {
    void qZonas.refetch();
    void qClases.refetch();
  };

  const zonas = (qZonas.data ?? [])
    .filter((z) => z.activa && (permiso.propias.has(z.id) || permiso.cobertura(z.id)))
    .sort((a, b) => Number(permiso.propias.has(b.id)) - Number(permiso.propias.has(a.id)));
  const clase = qClases.data?.find((c) => c.fecha === hoy);

  const cargando =
    cargandoLider || permiso.isLoading || !ministerio || (habilitado && (qZonas.isPending || qClases.isPending));
  const fallo = habilitado && ((qZonas.isError && !qZonas.data) || (qClases.isError && !qClases.data));

  if (fallo || cargando || !habilitado || zonas.length === 0) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Tu clase" }} />
        <View className="p-4 pt-5">
          {fallo ? (
            <ErrorCarga reintentar={recargar} />
          ) : cargando ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono="school-outline"
              titulo="No tenés una clase asignada"
              detalle="Un líder del ministerio asigna los maestros de cada zona y los reemplazos del día."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Tu clase" }} />
      <View className="mb-4 px-1">
        <Muted>Hoy</Muted>
        <Title>{formatFechaLarga(hoy)}</Title>
      </View>

      {clase ? (
        <BloqueLista>
          <FilaLista
            primero
            inicio={<Ionicons name="book-outline" size={20} color={colors.primary} />}
            titulo={clase.tema || "Sin tema cargado"}
            detalle="Contenido de la clase"
            onPress={() =>
              router.push({ pathname: "/ministerio/clase", params: { ministerioId, reunionId: clase.id } })
            }
            accessibilityHint="Abre el tema y el contenido de hoy"
          />
        </BloqueLista>
      ) : (
        <EstadoVacio
          icono="people-outline"
          titulo="Falta la reunión de hoy"
          detalle={
            permiso.esLider
              ? "Registrala con el tema para que cada zona pueda tomar su lista."
              : "Un líder tiene que registrarla antes de la clase. Después vas a ver el tema y vas a poder cargar la asistencia y la ofrenda."
          }
          accion={
            permiso.esLider
              ? {
                  texto: "Registrar la reunión",
                  ejecutar: () =>
                    router.push({ pathname: "/reunion/nueva", params: { origen: "ministerio", ministerioId } }),
                }
              : { texto: qClases.isFetching ? "Actualizando…" : "Actualizar", ejecutar: recargar }
          }
        />
      )}

      {zonas.map((z) => {
        const propia = permiso.propias.has(z.id);
        const puedeTomar = !!clase && permiso.puedeTomar(z.id, clase);
        const lista = clase?.zonas.find((cz) => cz.zona_id === z.id);
        const presentes = lista?.asistencias.filter((a) => a.presente).length ?? 0;
        const n = z.alumnos.length;
        return (
          <View key={z.id} className="mt-6">
            <Label className="mb-2 px-1">{propia ? z.nombre : `${z.nombre} · reemplazo de hoy`}</Label>
            <BloqueLista>
              <FilaLista
                primero
                atenuada={!puedeTomar}
                inicio={<Ionicons name="checkbox-outline" size={20} color={colors.primary} />}
                titulo="Registro de clase"
                detalle={
                  !clase
                    ? "Se habilita con la reunión de hoy"
                    : lista
                      ? `${presentes} de ${lista.asistencias.length} presentes · ${
                          lista.ofrenda != null ? `ofrenda ${formatMoneda(lista.ofrenda)}` : "sin ofrenda cargada"
                        }`
                      : "Asistencia, ofrenda y notas"
                }
                onPress={
                  puedeTomar
                    ? () =>
                        router.push({
                          pathname: "/ministerio/lista",
                          params: { ministerioId, zonaId: z.id, reunionId: clase.id },
                        })
                    : undefined
                }
                accessibilityHint={puedeTomar ? "Abre el registro de la clase de hoy" : undefined}
              />
              {propia && (
                <FilaLista
                  inicio={<Ionicons name="people-outline" size={20} color={colors.primary} />}
                  titulo="Alumnos y premios"
                  detalle={`${n} ${n === 1 ? "alumno" : "alumnos"}`}
                  onPress={() =>
                    router.push({ pathname: "/ministerio/zona", params: { ministerioId, id: z.id } })
                  }
                />
              )}
              {propia && (
                <FilaLista
                  inicio={<Ionicons name="person-add-outline" size={20} color={colors.primary} />}
                  titulo="Agregar alumno"
                  onPress={() =>
                    router.push({ pathname: "/ministerio/alumno-nuevo", params: { ministerioId, zonaId: z.id } })
                  }
                />
              )}
            </BloqueLista>
          </View>
        );
      })}

      {permiso.esMaestro && (
        <View className="mt-6">
          <BloqueLista>
            <FilaLista
              primero
              inicio={<Ionicons name="time-outline" size={20} color={colors.primary} />}
              titulo="Historial"
              detalle={permiso.esLider ? "Domingos anteriores" : "Domingos anteriores, solo para consultar"}
              onPress={() => router.push({ pathname: "/ministerio/clases", params: { id: ministerioId } })}
            />
          </BloqueLista>
        </View>
      )}
    </KeyboardScrollView>
  );
}

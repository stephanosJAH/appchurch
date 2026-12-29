import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Button, Card, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  cicloActual,
  maestrosDe,
  nombrePersona,
  rangoZona,
  usePermisoZonas,
  usePersonasZonas,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Zonas de un ministerio (0052, UPA-7): las clases por edad de junior. Las ven
// sus líderes y sus maestros; las arman los líderes (botón flotante). Desde
// acá se toma lista y se llega al contenido de cada domingo.

export default function ZonasMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const { soyLider, isLoading: cargandoLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.puedeVer && ministerio?.tiene_zonas === true;
  const { data: zonas = [], isPending, isError, refetch } = useZonas(ministerioId, habilitado);
  const { data: personas = [] } = usePersonasZonas(ministerioId, habilitado);
  const nombres = new Map(personas.map((p) => [p.miembro_id, nombrePersona(p)]));

  const activas = zonas.filter((z) => z.activa && (permiso.gestiona(z.id) || permiso.cobertura(z.id)));
  const inactivas = zonas.filter((z) => !z.activa);
  // El maestro ve primero las suyas.
  const ordenadas = [...activas].sort(
    (a, b) => Number(permiso.propias.has(b.id)) - Number(permiso.propias.has(a.id))
  );
  const puedeArmar = permiso.esLider && ministerio?.activo !== false;
  const ciclo = cicloActual();
  const sinMaestros = activas.filter((z) => maestrosDe(z).length === 0).length;

  const abrirZona = (zonaId: string) =>
    router.push({ pathname: "/ministerio/zona", params: { ministerioId, id: zonaId } });

  if (!habilitado) {
    const cargando = cargandoLider || permiso.isLoading || !ministerio;
    return (
      <Screen>
        <Stack.Screen options={{ title: "Zonas" }} />
        <View className="p-4 pt-5">
          {cargando ? (
            <FilasCargando filas={3} avatar={false} />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo={ministerio?.tiene_zonas ? "Solo para líderes y maestros" : "Este ministerio no usa zonas"}
              detalle={
                ministerio?.tiene_zonas
                  ? "Las zonas las ven los líderes del ministerio y los maestros de cada clase."
                  : "Un administrador puede activarlas desde la edición del ministerio."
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
      <Stack.Screen options={{ title: "Zonas" }} />
      <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: puedeArmar ? 120 : 32 }}>
        {activas.length > 0 && (
          <Card className="mb-5 flex-row items-center gap-3" style={{ backgroundColor: colors.primary }}>
            <Ionicons name="checkbox-outline" size={24} color="#fff" />
            <View className="flex-1">
              <Muted style={{ color: "#fff" }}>
                Las clases son simultáneas: cada maestro toma lista en su zona, o en la que cubra.
              </Muted>
            </View>
            <Button
              title="Registrar clase"
              variant="goldContainer"
              size="sm"
              onPress={() =>
                router.push({
                  pathname: "/ministerio/lista",
                  params: {
                    ministerioId,
                    zonaId: ordenadas[0]?.id ?? "",
                  },
                })
              }
            />
          </Card>
        )}

        <BloqueLista>
          <FilaLista
            primero
            inicio={<Ionicons name="book-outline" size={20} color={colors.primary} />}
            titulo="Historial de domingos"
            detalle={permiso.esLider ? "Reuniones, listas y autorización de reemplazos" : "Tema y listas de tus clases"}
            onPress={() => router.push({ pathname: "/ministerio/clases", params: { id: ministerioId } })}
          />
        </BloqueLista>

        {permiso.esLider && activas.length > 0 && sinMaestros > 0 && (
          <Card className="mt-5" style={{ backgroundColor: colors.tertiaryContainer }}>
            <Muted style={{ color: colors.onTertiaryContainer }}>
              {sinMaestros === activas.length
                ? `Todavía no elegiste los maestros de ${ciclo}. Abrí cada zona y asignalos: los de años anteriores ya no tienen permisos.`
                : `${sinMaestros} ${sinMaestros === 1 ? "zona no tiene" : "zonas no tienen"} maestros para ${ciclo}.`}
            </Muted>
          </Card>
        )}

        <View className="mb-2 mt-6 px-1">
          <Label>
            {ministerio?.nombre ?? "Zonas"} · {activas.length} {activas.length === 1 ? "zona" : "zonas"}
          </Label>
        </View>

        {isPending ? (
          <FilasCargando filas={4} avatar={false} />
        ) : isError && zonas.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : activas.length === 0 ? (
          <EstadoVacio
            icono="school-outline"
            titulo="Todavía no hay zonas"
            detalle={
              puedeArmar
                ? "Creá una zona por clase, con su rango de edad y sus maestros."
                : "Los líderes del ministerio todavía no armaron las zonas."
            }
            accion={
              puedeArmar
                ? { texto: "Crear la primera zona", ejecutar: () => router.push({ pathname: "/ministerio/zona-editar", params: { ministerioId } }) }
                : undefined
            }
          />
        ) : (
          <BloqueLista>
            {ordenadas.map((z, i) => {
              const maestros = maestrosDe(z).map((m) => nombres.get(m)).filter(Boolean);
              const rango = rangoZona(z);
              const n = z.alumnos.length;
              const cobertura = permiso.cobertura(z.id);
              return (
                <FilaLista
                  key={z.id}
                  primero={i === 0}
                  titulo={cobertura ? `${z.nombre} · reemplazo de hoy` : permiso.propias.has(z.id) ? `${z.nombre} · tu clase` : z.nombre}
                  detalle={[rango, `${n} ${n === 1 ? "alumno" : "alumnos"}`].filter(Boolean).join(" · ")}
                  pie={
                    <Muted numberOfLines={1} className="mt-0.5">
                      {maestros.length
                        ? `Maestros ${ciclo}: ${maestros.join(", ")}`
                        : `Sin maestros para ${ciclo}`}
                    </Muted>
                  }
                  onPress={() => cobertura
                    ? router.push({ pathname: "/ministerio/lista", params: { ministerioId, zonaId: z.id, reunionId: cobertura } })
                    : abrirZona(z.id)}
                  accessibilityHint={cobertura ? "Abre la lista de hoy" : "Abre la zona con sus alumnos y premios"}
                />
              );
            })}
          </BloqueLista>
        )}

        {permiso.esLider && inactivas.length > 0 && (
          <>
            <View className="mb-2 mt-6 px-1">
              <Label>Dadas de baja · {inactivas.length}</Label>
            </View>
            <BloqueLista>
              {inactivas.map((z, i) => (
                <FilaLista
                  key={z.id}
                  primero={i === 0}
                  atenuada
                  titulo={z.nombre}
                  detalle={rangoZona(z) || undefined}
                  onPress={() =>
                    router.push({ pathname: "/ministerio/zona-editar", params: { ministerioId, id: z.id } })
                  }
                  accessibilityHint="Abre la zona para reactivarla"
                />
              ))}
            </BloqueLista>
          </>
        )}
      </KeyboardScrollView>
      {puedeArmar && (
        <BotonFlotante
          etiqueta="Nueva zona"
          onPress={() => router.push({ pathname: "/ministerio/zona-editar", params: { ministerioId } })}
        />
      )}
    </View>
  );
}

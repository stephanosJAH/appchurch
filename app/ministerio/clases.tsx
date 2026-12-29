import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { BotonFlotante } from "../../components/BotonFlotante";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { formatFechaLarga, formatMoneda } from "../../lib/date";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import { ofrendaDeClase, useClases, usePermisoZonas, useZonas } from "../../lib/queries/zonas";

// Domingos de un ministerio con zonas (0055): cada uno es una reunión del
// ministerio —la de los maestros antes de la clase, con el tema que dan todas
// las zonas— más la lista y la ofrenda de cada zona. La reunión la registra un
// líder; recién entonces las zonas toman lista.

export default function ClasesMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.puedeVer && ministerio?.tiene_zonas === true;
  const { data: clases = [], isPending, isError, refetch } = useClases(ministerioId, habilitado);
  const { data: zonas = [] } = useZonas(ministerioId, habilitado);
  const nombreZona = new Map(zonas.map((z) => [z.id, z.nombre]));
  const puedeCargar = permiso.esLider && ministerio?.activo !== false;

  const abrir = (reunionId: string) =>
    router.push({ pathname: "/ministerio/clase", params: { ministerioId, reunionId } });
  const registrar = () =>
    router.push({ pathname: "/reunion/nueva", params: { origen: "ministerio", ministerioId } });

  if (!habilitado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Historial" }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || !ministerio ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo="Solo para líderes y maestros"
              detalle="Los domingos los ven los líderes del ministerio y los maestros de cada zona."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: "Historial" }} />
      <KeyboardScrollView contentContainerStyle={{ paddingTop: 20, paddingBottom: puedeCargar ? 120 : 32 }}>
        <View className="mb-2 px-1">
          <Label>
            {ministerio?.nombre} · {clases.length} {clases.length === 1 ? "domingo" : "domingos"}
          </Label>
        </View>
        {isPending ? (
          <FilasCargando filas={5} avatar={false} />
        ) : isError && clases.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : clases.length === 0 ? (
          <EstadoVacio
            icono="book-outline"
            titulo="Todavía no hay reuniones"
            detalle="Antes de la clase, los maestros se reúnen: un líder registra esa reunión con el tema y quiénes vinieron, y después cada zona toma su lista."
            accion={puedeCargar ? { texto: "Registrar la reunión", ejecutar: registrar } : undefined}
          />
        ) : (
          <BloqueLista>
            {clases.map((c, i) => {
              const presentes = c.zonas.reduce((n, z) => n + z.asistencias.filter((a) => a.presente).length, 0);
              const total = ofrendaDeClase(c);
              const resumen = c.zonas.length
                ? `${presentes} ${presentes === 1 ? "presente" : "presentes"}${
                    total != null ? ` · ${formatMoneda(total)}` : ""
                  } · ${c.zonas
                    .map((z) => nombreZona.get(z.zona_id) ?? "Zona")
                    .join(", ")}`
                : "Falta que las zonas tomen lista";
              return (
                <FilaLista
                  key={c.id}
                  primero={i === 0}
                  titulo={formatFechaLarga(c.fecha)}
                  detalle={c.tema || "Sin tema"}
                  pie={<Muted numberOfLines={1} className="mt-0.5">{resumen}</Muted>}
                  onPress={() => abrir(c.id)}
                  accessibilityHint="Abre el domingo con el tema y la lista de cada zona"
                />
              );
            })}
          </BloqueLista>
        )}
      </KeyboardScrollView>
      {puedeCargar && <BotonFlotante etiqueta="Registrar reunión" onPress={registrar} />}
    </View>
  );
}

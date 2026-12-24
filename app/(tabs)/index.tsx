import { useMiniatura } from "../../components/Transiciones";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useIsFocused, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { ActividadesHoy, actividadesDeHoy } from "../../components/ActividadesHoy";
import { AnunciosFeed } from "../../components/AnunciosFeed";
import { AppBar, FeedTab } from "../../components/AppBar";
import { CumplesSection, proximosCumples } from "../../components/Cumples";
import { DirectorioList } from "../../components/Directorio";
import { EventosSemana, eventosDeLaSemana } from "../../components/EventosSemana";
import { Paneles } from "../../components/Paneles";
import { UltimaPredicacion } from "../../components/Predicaciones";
import { RedesSociales } from "../../components/RedesSociales";
import { FotoMinisterio } from "../../components/FotoMinisterio";
import { useMisMinisterios } from "../../lib/queries/ministerios";
import { ReunionDestacada, useReunionDestacada } from "../../components/ReunionDestacada";
import { SaludoCard } from "../../components/SaludoCard";
import {
  Body,
  Card,
  Label,
  Muted,
  Screen,
  SkeletonCard,
  Title,
} from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { formatHora } from "../../lib/date";
import { enPausaHoy, rangoPausa } from "../../lib/pausa";
import { acuarela, cardShadow, colors } from "../../lib/theme";
import { DIAS_SEMANA } from "../../lib/types";
import { useActividadesActivas } from "../../lib/queries/actividades";
import { useDirectorio } from "../../lib/queries/directorio";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { useEventosVigentes } from "../../lib/queries/eventos";
import { useMiGrupo } from "../../lib/queries/miGrupo";

// Ventana de cumpleaños del feed. La miran dos cosas —la sección y el separador
// que la precede— y tienen que coincidir, si no el separador aparece solo sobre
// una sección que decidió no dibujarse.
const VENTANA_CUMPLES = 30;

// El discipulado propio son dos orígenes distintos —la tabla `discipulados`
// para el que uno lidera y el RPC `mi_grupo` para el que uno cursa como
// discípulo— normalizados acá, igual que en la pestaña "Mis grupos".
type GrupoDelFeed = {
  id: string;
  titulo: string;
  dia_semana: number;
  hora_inicio: string;
  ubicacion: string | null;
  lidero: boolean;
  // Rango de la pausa (0048), si está en pausa hoy; null si no.
  pausa: string | null;
};

function FilaGrupo({ titulo, detalle, imagen, pausa, onPress }: {
  titulo: string;
  detalle: string;
  imagen?: string | null;
  pausa?: boolean;
  onPress: () => void;
}) {
  const foto = useMiniatura(imagen, 10, onPress);
  return (
    <Pulsable accessibilityRole="button" onPress={foto.navegar} className="flex-row items-center gap-3 py-3 active:opacity-70">
      <FotoMinisterio imagenRef={foto.ref} nombre={titulo} imagenUrl={imagen ?? null} size={42} />
      <View className="flex-1">
        <Title numberOfLines={2}>{titulo}</Title>
        {detalle ? (
          <View className="mt-0.5 flex-row items-center gap-1.5">
            <Ionicons name={pausa ? "pause-circle-outline" : "calendar-outline"} size={14} color={colors.primary} />
            <Muted className="flex-1" style={{ color: colors.onSurfaceVariant }}>{detalle}</Muted>
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.outline} />
    </Pulsable>
  );
}

function QuickAction({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pulsable onPress={onPress} className="active:opacity-80">
      <Card className="flex-row items-center gap-3.5 py-4">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-gold-container">
          <Ionicons name={icon} size={20} color={colors.onTertiaryContainer} />
        </View>
        <View className="flex-1">
          <Title className="text-base">{title}</Title>
          <Muted>{subtitle}</Muted>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.outline} />
      </Card>
    </Pulsable>
  );
}

// Separador entre secciones del feed. Arriba siempre hay algo —el bloque del
// discipulado se dibuja incluso vacío, con su tarjeta explicativa—, así que
// cada separador solo depende de que la sección que sigue tenga contenido.
function Separador() {
  return <View className="mb-5 h-px bg-black/10" />;
}

export default function Dashboard() {
  const router = useRouter();
  const { profile, isAdmin, esObrero } = useAuth();
  const enFoco = useIsFocused();
  const reunion = useReunionDestacada();
  const { data: ministerios = [], isLoading: cargandoMinisterios } = useMisMinisterios();
  const nombre = (profile?.nombre_completo ?? "").split(" ")[0] || "hermano";

  // Selector de header "Inicio"/"Nosotros": corre el panel activo a la vista
  // en lugar de navegar, para dar sensación de deslizamiento entre secciones.
  // El movimiento lo maneja <Paneles>; acá sólo se traduce el tab a su índice.
  const [tab, setTab] = useState<FeedTab>("inicio");
  const onIndexChange = useCallback((i: number) => setTab(i === 0 ? "inicio" : "nosotros"), []);

  // Pull-to-refresh del feed: refetchea lo que esté montado en vez de enumerar
  // los hooks de esta pantalla. Así alcanza también a las secciones que traen
  // los suyos —anuncios, predicación— y no hay que acordarse de sumar la
  // próxima que se agregue.
  const qc = useQueryClient();
  const [refrescando, setRefrescando] = useState(false);
  const onRefrescar = useCallback(async () => {
    setRefrescando(true);
    try {
      await qc.refetchQueries({ type: "active" });
    } finally {
      setRefrescando(false);
    }
  }, [qc]);

  // Los carruseles (eventos y actividades de hoy) scrollean horizontal dentro
  // del panel del feed: <Paneles> necesita conocerlos para cederles el gesto.
  // Cada uno necesita su propia instancia de Gesture.Native(), y el arreglo
  // tiene que ser estable, de ahí el useMemo que los crea a los dos juntos.
  const carruseles = useMemo(() => [Gesture.Native(), Gesture.Native()], []);
  const [carruselEventos, carruselActividades] = carruseles;

  // `isLoading` = primera carga sin nada en caché: es lo que enciende los
  // skeletons. Cada sección se destapa por su cuenta al resolver su consulta,
  // no se espera a que estén todas.
  //
  // Lo que lidero: la RLS ya recorta `discipulados` al grupo del obrero, pero
  // al admin le devuelve TODOS —de ahí el filtro por discipulador_id, si no el
  // feed le mostraría el grupo de cualquier otro. Para un `miembro` la consulta
  // ni se dispara (la RLS le devolvería [] igual).
  const { data: discipulados = [], isLoading: cargandoLidero } = useDiscipulados({
    enabled: esObrero,
  });
  // Lo que curso como discípulo: va por RPC porque la RLS de `discipulados`
  // solo deja pasar al líder y al admin (supabase/migrations/0019_mi_grupo.sql).
  const { data: participaciones = [], isLoading: cargandoParticipo } = useMiGrupo();
  const { data: eventosVigentes = [], isLoading: cargandoEventos } = useEventosVigentes();
  // Solo actividades/anuncios, sin las reuniones de discipulado (igual que el feed).
  const eventos = eventosVigentes.filter((e) => e.tipo !== "discipulado" && !e.discipulado_id);
  const { data: actividades = [], isLoading: cargandoActividades } = useActividadesActivas();
  // Cumpleaños de toda la congregación (directorio, visible a todo miembro activo).
  const { data: directorio = [], isLoading: cargandoDirectorio } = useDirectorio();

  const hoy = new Date().getDay();
  const misGrupos = useMemo<GrupoDelFeed[]>(() => {
    const lidero: GrupoDelFeed[] = discipulados
      .filter((d) => d.discipulador_id === profile?.id)
      .map((d) => ({
        id: d.id,
        titulo: d.nombre ?? d.descripcion_etaria ?? "Discipulado",
        dia_semana: d.dia_semana,
        hora_inicio: d.hora_inicio,
        ubicacion: d.ubicacion,
        lidero: true,
        pausa: enPausaHoy(d) ? rangoPausa(d) : null,
      }));
    // Si además figura como participante de un grupo que lidera, no se repite:
    // manda la tarjeta de gestión.
    const idsLidero = new Set(lidero.map((g) => g.id));
    const participo: GrupoDelFeed[] = participaciones
      .filter((g) => !idsLidero.has(g.id))
      .map((g) => ({
        id: g.id,
        titulo: g.nombre ?? g.descripcion_etaria ?? "Discipulado",
        dia_semana: g.dia_semana,
        hora_inicio: g.hora_inicio,
        ubicacion: g.ubicacion,
        lidero: false,
        pausa: enPausaHoy(g) ? rangoPausa(g) : null,
      }));
    // Primero el que toca antes: el día de la semana más cercano a hoy. Los
    // que están en pausa, al final.
    return [...lidero, ...participo].sort(
      (a, b) =>
        Number(!!a.pausa) - Number(!!b.pausa) ||
        ((a.dia_semana - hoy + 7) % 7) - ((b.dia_semana - hoy + 7) % 7) ||
        a.hora_inicio.localeCompare(b.hora_inicio)
    );
  }, [discipulados, participaciones, profile?.id, hoy]);

  // Con la consulta de líder deshabilitada (miembro) `cargandoLidero` da false.
  const cargando = cargandoLidero || cargandoParticipo || cargandoMinisterios;
  // Para "Registrar reunión": el RPC valida es_discipulador_de, así que el
  // acceso rápido apunta al primero que lidera, no a uno donde solo participa.
  const primeroQueLidero = misGrupos.find((g) => g.lidero);

  // ¿Qué secciones van a dibujar algo? Mientras cargan se cuentan como
  // presentes: el separador acompaña al skeleton en vez de aparecer de golpe
  // cuando llegan los datos.
  const hayCumples = useMemo(
    () => cargandoDirectorio || proximosCumples(directorio, VENTANA_CUMPLES).length > 0,
    [cargandoDirectorio, directorio]
  );
  const hayActividadesHoy = useMemo(
    () => cargandoActividades || actividadesDeHoy(actividades).length > 0,
    [cargandoActividades, actividades]
  );
  const hayEventos = useMemo(
    () => cargandoEventos || eventosDeLaSemana(eventos).length > 0,
    [cargandoEventos, eventos]
  );
  const hayAccesos = esObrero || isAdmin;

  return (
    <Screen>
      {enFoco && <StatusBar style="light" />}
      <View style={{ backgroundColor: acuarela.medianoche }}>
        <AppBar sobreAzul activeTab={tab} onTabChange={setTab} />
      </View>

      <Paneles index={tab === "inicio" ? 0 : 1} onIndexChange={onIndexChange} carruseles={carruseles}>
        {/* Panel "Inicio": feed */}
        <ScrollPortada
          overScrollMode="never"
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refrescando}
              onRefresh={onRefrescar}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >

          <SaludoCard nombre={nombre} conReunion={!!reunion} />
          {reunion && <ReunionDestacada reunion={reunion} />}

          <View className="mt-5 px-4">
            <AnunciosFeed className="mb-6" />
            <Label className="mb-2 ml-1">Mis grupos</Label>
            {cargando ? (
              <SkeletonCard style={{ marginBottom: 24 }} />
            ) : misGrupos.length || ministerios.length ? (
              <View className="mb-6 rounded-2xl bg-white px-3.5" style={cardShadow}>
                {misGrupos.map((g, i) => (
                  <View key={g.id}>
                    {i > 0 && <View className="h-px bg-black/5" />}
                    <FilaGrupo
                      titulo={g.titulo}
                      pausa={!!g.pausa}
                      detalle={g.pausa ? "En pausa · " + g.pausa :
                        [DIAS_SEMANA[g.dia_semana], formatHora(g.hora_inicio), g.ubicacion].filter(Boolean).join(" · ")}
                      onPress={() => g.lidero
                        ? router.push(`/discipulado/${g.id}`)
                        : router.push({ pathname: "/mi-grupo/[id]", params: { id: g.id } })}
                    />
                  </View>
                ))}
                {ministerios.map((m, i) => (
                  <View key={m.id}>
                    {(i > 0 || misGrupos.length > 0) && <View className="h-px bg-black/5" />}
                    <FilaGrupo
                      titulo={m.nombre}
                      imagen={m.imagen_url}
                      detalle={m.dia_semana == null ? "" :
                        [DIAS_SEMANA[m.dia_semana], formatHora(m.hora_inicio)].filter(Boolean).join(" · ")}
                      onPress={() => router.push({ pathname: "/ministerio/[id]", params: { id: m.id } })}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <Card className="mb-6">
                <Title className="text-base">Todavía no estás en un grupo</Title>
                <Body className="mt-2">
                  Cuando te sumes a un discipulado o ministerio, vas a ver acá sus reuniones.
                </Body>
              </Card>
            )}

            {/* Cumpleaños próximos de toda la congregación */}
            <CumplesSection
              agrupados
              miembros={directorio}
              titulo="Cumpleaños"
              dentroDe={VENTANA_CUMPLES}
              className="mb-6 mt-3"
              cargando={cargandoDirectorio}
              max={3}
              onVerTodos={() => router.push("/cumpleanos")}
            />

            {/* Actividades semanales que tocan hoy (carrusel) */}
            <ActividadesHoy
              actividades={actividades}
              swipeGesture={carruselActividades}
              className="mb-6 mt-3"
              cargando={cargandoActividades}
            />

            {/* Eventos de la semana (carrusel lunes→domingo) */}
            <EventosSemana
              eventos={eventos}
              swipeGesture={carruselEventos}
              className="mb-6 mt-3"
              cargando={cargandoEventos}
            />

            {/* Última predicación del canal de YouTube. Es un punto fijo del
                feed —se dibuja siempre, con datos o sin ellos—, por eso su
                separador no va condicionado a nada. */}
            <UltimaPredicacion className="mb-6 mt-3" />

            {/* Redes de la iglesia: cierre fijo del feed. */}
            <RedesSociales className="mb-6 mt-3" />

            {/* Accesos rápidos
            {hayAccesos && <Separador />}
            <View className="mb-6 gap-3">
              {/* Registrar reunión es gestión de grupo (el RPC valida
                  es_discipulador_de): solo obrero/admin, nunca un miembro.
              {esObrero && (
                <QuickAction
                  icon="add-circle-outline"
                  title="Registrar reunión"
                  subtitle="Asistencia, ofrenda y tema"
                  onPress={() =>
                    primeroQueLidero
                      ? router.push({
                          pathname: "/reunion/nueva",
                          params: { discipuladoId: primeroQueLidero.id },
                        })
                      : router.push("/(tabs)/discipulado")
                  }
                />
              )}
              {isAdmin && (
                <QuickAction
                  icon="megaphone-outline"
                  title="Nueva actividad"
                  subtitle="Programar evento o reunión"
                  onPress={() => router.push("/actividad/editar")}
                />
              )}
              {isAdmin && (
                <QuickAction
                  icon="person-add-outline"
                  title="Añadir miembro"
                  subtitle="Registrar nueva persona"
                  onPress={() => router.push("/admin/miembros")}
                />
              )}
            </View>*/}
          </View>
        </ScrollPortada>

        {/* Panel "Nosotros": directorio */}
        <DirectorioList sobreAzul />
      </Paneles>
    </Screen>
  );
}

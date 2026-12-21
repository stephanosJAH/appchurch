import { useMiniatura } from "../../components/Transiciones";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused, useRouter } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { TITULO_GRUPOS } from "../../components/BarraNavegacion";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { useReuniones } from "../../lib/queries/reuniones";
import { AppBar } from "../../components/AppBar";
import { FotoMinisterio } from "../../components/FotoMinisterio";
import { MiGrupoDetalle } from "../../components/MiGrupo";
import { Body, Button, Card, Chip, Label, Muted, Screen, Title } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { formatHora } from "../../lib/date";
import { enPausaHoy, proximaReunionDelGrupo } from "../../lib/pausa";
import { acuarela, cardShadow, colors, fonts } from "../../lib/theme";
import { DIAS_SEMANA, MiGrupo, MiMinisterio, MODALIDAD_LABEL, SEXO_LABEL } from "../../lib/types";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { useMiGrupo } from "../../lib/queries/miGrupo";
import { useMisMinisterios } from "../../lib/queries/ministerios";
import { nombreDePerfil } from "../../lib/queries/profiles";

type GrupoItem = Pick<
  MiGrupo,
  "id" | "dia_semana" | "hora_inicio" | "modalidad" | "sexo" | "pausa_desde" | "pausa_hasta" | "pausa_motivo"
> & {
  titulo: string;
  discipulador: string | null;
};

function GrupoLiderado({ g, primero }: { g: GrupoItem; primero: boolean }) {
  const router = useRouter();
  const { data, isError, refetch } = useReuniones(g.id);
  const proxima = data && proximaReunionDelGrupo(g, data.map((r) => r.fecha));
  const pausado = enPausaHoy(g);
  return (
    <View className="mb-6">
      <FondoEncabezado>
        <View className="px-5 pb-16 pt-4">
          {primero && (
            <View className="mb-5 items-start">
              <Text accessibilityRole="header" style={{ fontFamily: fonts.sansBold }} className="text-[16px] leading-6 text-white">
                {TITULO_GRUPOS}
              </Text>
              <View className="mt-1 h-1 w-12 rounded-full bg-gold" />
            </View>
          )}
          <Pulsable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/discipulado/[id]", params: { id: g.id } })}
            className="items-start active:opacity-80"
          >
            <View className="flex-row gap-2">
              <Chip tone="gold">Liderás</Chip>
              {pausado && <Chip tone="neutral">En pausa</Chip>}
            </View>
            <View className="my-2 w-full flex-row items-center gap-2">
              <Text className="flex-1" style={{ fontFamily: fonts.serifBold, fontSize: 30, lineHeight: 36, color: "#fff" }}>
                {g.titulo}
              </Text>
              <Ionicons name="chevron-forward" size={22} color="#fff" />
            </View>
            <View className="flex-row items-center gap-2">
              <Ionicons name="calendar-outline" size={16} color="#fff" />
              <Body style={{ fontFamily: fonts.sansSemibold, color: "#fff" }}>
                {DIAS_SEMANA[g.dia_semana]} · {formatHora(g.hora_inicio)}
              </Body>
            </View>
            <View className="mt-1 flex-row items-center gap-2">
              <Ionicons name={g.modalidad === "virtual" ? "desktop-outline" : "people-outline"} size={16} color="#fff" />
              <Body style={{ fontFamily: fonts.sans, color: "#fff" }}>
                {MODALIDAD_LABEL[g.modalidad]} · {SEXO_LABEL[g.sexo]}
              </Body>
            </View>
          </Pulsable>
        </View>
      </FondoEncabezado>
      <View className="mx-4 -mt-10 flex-row items-center gap-2 rounded-2xl bg-white p-4" style={cardShadow}>
        <View className="flex-1">
          <Label>{pausado ? "En pausa" : "Próxima reunión"}</Label>
          {proxima ? (
            <View className="mt-1 flex-row items-center gap-2">
              <Ionicons
                name={pausado ? "pause-circle-outline" : "calendar-outline"}
                size={16}
                color={colors.tertiary}
              />
              <Body className="flex-1" style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
                {pausado
                  ? g.pausa_hasta
                    ? `Vuelve el ${proxima.titulo.charAt(0).toLowerCase()}${proxima.titulo.slice(1)}`
                    : "Sin fecha de regreso"
                  : proxima.titulo}
              </Body>
            </View>
          ) : isError ? (
            <Button title="Reintentar" variant="ghost" size="sm" onPress={() => refetch()} />
          ) : (
            <ActivityIndicator className="mt-1 self-start" color={colors.primary} />
          )}
        </View>
        <Button title="Registrar" size="sm" variant="goldContainer"
          onPress={() => router.push({ pathname: "/reunion/nueva", params: { discipuladoId: g.id } })}
        />
      </View>
    </View>
  );
}

function GrupoCard({ g, onPress }: { g: GrupoItem; onPress: () => void }) {
  return (
    <Pulsable accessibilityRole="button" onPress={onPress} style={cardShadow}
      className="flex-row items-center gap-2 rounded-2xl bg-white p-4 active:opacity-80">
      <View className="flex-1">
        {enPausaHoy(g) && (
          <View className="mb-1.5">
            <Chip tone="neutral">En pausa</Chip>
          </View>
        )}
        <Title>{g.titulo}</Title>
        <View className="mt-1.5 flex-row items-center gap-2">
          <Ionicons name="calendar-outline" size={15} color={colors.tertiary} />
          <Muted>{DIAS_SEMANA[g.dia_semana]} · {formatHora(g.hora_inicio)}</Muted>
        </View>
        <View className="mt-1 flex-row items-center gap-2">
          <Ionicons name="person-outline" size={15} color={colors.outline} />
          <Muted className="flex-1">{g.discipulador ?? "Sin discipulador asignado"}</Muted>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.outline} />
    </Pulsable>
  );
}

function MinisterioFila({ m, onPress }: { m: MiMinisterio; onPress: () => void }) {
  const foto = useMiniatura(m.imagen_url, 10, onPress);
  return (
    <Pulsable accessibilityRole="button" onPress={foto.navegar} className="flex-row items-center gap-3 py-3.5 active:opacity-70">
      <FotoMinisterio imagenRef={foto.ref} nombre={m.nombre} imagenUrl={m.imagen_url} size={44} />
      <View className="flex-1">
        <Title>{m.nombre}</Title>
        <View className="mt-1 flex-row flex-wrap items-center gap-2">
          {m.soy_lider && <Chip tone="gold">Liderás</Chip>}
          {m.integrantes != null ? (
            <Muted>{m.integrantes} {m.integrantes === 1 ? "integrante" : "integrantes"}</Muted>
          ) : !m.soy_lider ? (
            <Muted numberOfLines={1}>{m.lideres.join(" · ") || "Sin líderes asignados"}</Muted>
          ) : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.outline} />
    </Pulsable>
  );
}

// "Mis grupos" reúne los discipulados en los que uno está
// metido —sea liderándolos o cursándolos— y los ministerios donde participa o
// lidera. No se agrega un sexto tab: la barra ya tiene cinco.
//
// El padrón completo de discipulados y ministerios (incluido crear/editar) vive
// en Admin, no acá — un admin ve en esta pantalla lo suyo, igual que cualquier
// otro. Y los ministerios NO se gatean por `esObrero`: un líder de ministerio
// puede ser `miembro` (el poder viene de la asignación, no del rol), así que la
// pregunta se le hace a `mis_ministerios()`.
export default function MiGrupoTab() {
  const insets = useSafeAreaInsets();
  const enFoco = useIsFocused();
  const router = useRouter();
  const { esObrero, profile } = useAuth();

  // La RLS ya recorta `discipulados` al grupo del obrero, pero al admin le
  // devuelve todos: se filtra por discipulador_id para quedarse con los propios.
  const { data: discipulados = [], isLoading: cargandoLidero } = useDiscipulados({
    enabled: esObrero,
  });
  // Las participaciones van por RPC (la RLS de `discipulados` solo deja pasar
  // al líder y al admin) — ver supabase/migrations/0019_mi_grupo.sql.
  const { data: participaciones = [], isLoading: cargandoParticipo } = useMiGrupo();
  // Ministerios donde participo o lidero (RPC `mis_ministerios`, 0024).
  const { data: ministerios = [], isLoading: cargandoMinisterios } = useMisMinisterios();

  const lidero: GrupoItem[] = discipulados
    .filter((d) => d.discipulador_id === profile?.id)
    .map((d) => ({
      id: d.id,
      titulo: d.nombre ?? d.descripcion_etaria ?? "Discipulado",
      dia_semana: d.dia_semana,
      hora_inicio: d.hora_inicio,
      modalidad: d.modalidad,
      sexo: d.sexo,
      pausa_desde: d.pausa_desde,
      pausa_hasta: d.pausa_hasta,
      pausa_motivo: d.pausa_motivo,
      discipulador: nombreDePerfil(d.discipulador) ?? profile?.nombre_completo ?? null,
    }));

  // Si además figura como participante de un grupo que lidera, no se repite:
  // manda la tarjeta de gestión.
  const idsLidero = new Set(lidero.map((g) => g.id));
  const participo: GrupoItem[] = participaciones
    .filter((g) => !idsLidero.has(g.id))
    .map((g) => ({
      id: g.id,
      titulo: g.nombre ?? g.descripcion_etaria ?? "Discipulado",
      dia_semana: g.dia_semana,
      hora_inicio: g.hora_inicio,
      modalidad: g.modalidad,
      sexo: g.sexo,
      pausa_desde: g.pausa_desde,
      pausa_hasta: g.pausa_hasta,
      pausa_motivo: g.pausa_motivo,
      discipulador: g.discipulador,
    }));

  const cargando = cargandoLidero || cargandoParticipo || cargandoMinisterios;
  const vacio = lidero.length === 0 && participo.length === 0 && ministerios.length === 0;

  // Caso más común (el miembro de un único grupo y de ningún ministerio): se
  // entra directo al detalle, sin una lista de una sola tarjeta de por medio.
  // Con un ministerio en juego ya hay dos cosas que mostrar, así que el atajo
  // se apaga y se ve el hub.
  if (!cargando && lidero.length === 0 && participo.length === 1 && ministerios.length === 0) {
    return (
      <Screen>
        <MiGrupoDetalle grupoId={participo[0].id} titulo={TITULO_GRUPOS} />
      </Screen>
    );
  }

  const portada = !cargando && lidero.length > 0;
  return (
    <Screen>
      {portada ? (
        <>
          {enFoco && <StatusBar style="light" />}
          <View style={{ height: insets.top, backgroundColor: acuarela.medianoche }} />
        </>
      ) : (
        <AppBar title={TITULO_GRUPOS} />
      )}
      {cargando ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <ScrollPortada
          barra={portada ? { titulo: TITULO_GRUPOS, fin: 58 } : undefined}
          contentContainerStyle={{ paddingTop: portada ? 0 : 16, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
        >
          {vacio ? (
            <Card className="mx-4">
              <Title className="text-base">Todavía no estás en un grupo</Title>
              <Body className="mt-2">
                {esObrero
                  ? "No tenés un grupo a cargo ni participás de uno. Pedile a un admin que te asigne el discipulado que liderás, o que te sume a un ministerio."
                  : "Cuando tu discipulador te sume a su grupo —o el líder de un ministerio te sume al suyo— vas a ver acá las reuniones y los temas compartidos. Consultale a un obrero de la congregación."}
              </Body>
            </Card>
          ) : (
            <>
              {lidero.map((g, i) => (
                <GrupoLiderado key={g.id} g={g} primero={i === 0} />
              ))}

              {participo.length > 0 && (
                <View className="mx-4 mb-5">
                  <Label className="mb-2">Donde participo ({participo.length})</Label>
                  <View className="gap-3">
                    {participo.map((g) => (
                      <GrupoCard
                        key={g.id}
                        g={g}
                        onPress={() => router.push({ pathname: "/mi-grupo/[id]", params: { id: g.id } })}
                      />
                    ))}
                  </View>
                </View>
              )}

              {ministerios.length > 0 && (
                <View className="mx-4">
                  <Label className="mb-2">
                    {ministerios.length === 1
                      ? "Mi ministerio"
                      : `Mis ministerios (${ministerios.length})`}
                  </Label>
                  <View className="rounded-2xl bg-white px-4" style={cardShadow}>
                    {ministerios.map((m, i) => (
                      <View key={m.id}>
                        {i > 0 && <View className="h-px bg-black/5" />}
                        <MinisterioFila
                          m={m}
                          onPress={() => router.push({ pathname: "/ministerio/[id]", params: { id: m.id } })}
                        />
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollPortada>
      )}
    </Screen>
  );
}

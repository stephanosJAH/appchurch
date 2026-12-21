import Animated, { FadeOut, ZoomIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useMiniatura } from "../../components/Transiciones";
import { Cifra, FormatoCifra, useVisible, useConteo } from "../../components/Cifra";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused, useRouter } from "expo-router";
import { ReactNode, useEffect, useMemo } from "react";
import { Alert, Image, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { EliminarCuentaButton } from "../../components/EliminarCuenta";
import { FotoMinisterio } from "../../components/FotoMinisterio";
import { FotoPerfil, FotoPerfilEditable } from "../../components/FotoPerfil";
import { VersionApp } from "../../components/VersionApp";
import { Avatar, Body, Button, Card, Chip, Headline, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { toISODate } from "../../lib/date";
import { usePendientes } from "../../lib/queries/profiles";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { useEventosVigentes } from "../../lib/queries/eventos";
import { useMiembros } from "../../lib/queries/miembros";
import {
  useMisMinisterios,
  useReunionesMinisterioMes,
} from "../../lib/queries/ministerios";
import { useParticipaciones } from "../../lib/queries/participaciones";
import { useReunionesMes } from "../../lib/queries/reuniones";
import { abrirAdjunto } from "../../lib/storage";
import { acuarela, cardShadow, colors, fonts } from "../../lib/theme";

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View className="mb-5">
      <Label className="mb-2 ml-1 text-ink-variant">{titulo}</Label>
      <View className="rounded-2xl bg-white px-3.5" style={cardShadow}>
        {children}
      </View>
    </View>
  );
}

// `inicio` reemplaza al ícono cuando la fila lleva su propia imagen (la foto
// del ministerio).
function Pendientes({ cantidad }: { cantidad: number }) {
  const { ref, listo, visible } = useVisible(true);
  const reducido = useReducedMotion();
  const valor = useConteo(cantidad, visible && !reducido && cantidad > 1);
  return (
    <Animated.View ref={ref} collapsable={false} onLayout={() => { listo.value = true; }}
      accessibilityLiveRegion="polite" exiting={FadeOut.duration(120)}>
      <Animated.View key={cantidad} entering={ZoomIn.duration(160)}>
        <View className="min-w-6 items-center rounded-full bg-gold-container px-2">
          <Body accessibilityLabel={String(cantidad)}
            style={{ fontFamily: fonts.sansBold, color: colors.primary, lineHeight: 24 }}>{valor}</Body>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function Row({
  icon,
  inicio,
  cantidad,
  label,
  onPress,
  last,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  inicio?: ReactNode;
  cantidad?: number;
  label: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pulsable
      accessibilityRole="button"
      className={`flex-row items-center gap-3 py-2.5 active:opacity-70 ${last ? "" : "border-b border-black/5"}`}
      onPress={onPress}
    >
      {inicio ?? (
        <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-mid">
          <Ionicons name={icon ?? "ellipse-outline"} size={18} color={colors.primaryContainer} />
        </View>
      )}
      <Body className="flex-1 text-ink">{label}</Body>
      {cantidad != null && cantidad > 0 && <Pendientes cantidad={cantidad} />}
      <Ionicons name="chevron-forward" size={16} color={colors.outline} />
    </Pulsable>
  );
}

function FilaMinisterio({ nombre, imagen, label, last, abrir }: {
  nombre: string; imagen?: string | null; label: string; last: boolean; abrir: () => void;
}) {
  const foto = useMiniatura(imagen, 7, abrir);
  return (
    <Row inicio={<FotoMinisterio nombre={nombre} imagenUrl={imagen} size={32} imagenRef={foto.ref} />}
      label={label} onPress={foto.navegar} last={last} />
  );
}

function StatCard({
  icon,
  label,
  value,
  formato,
  hint,
  onPress,
  cta = "Ver desglose",
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: number | null;
  formato?: FormatoCifra;
  hint?: string;
  onPress?: () => void;
  cta?: string;
}) {
  const { ref, listo, visible } = useVisible(true);
  const reducido = useReducedMotion();
  // La tarjeta es legible incluso si no se puede medir su posición.
  const progreso = useSharedValue(1);
  useEffect(() => {
    if (!visible || reducido) return;
    progreso.value = 0;
    progreso.value = withTiming(1, { duration: 240 });
  }, [visible, reducido, progreso]);
  const entrada = useAnimatedStyle(() => ({
    opacity: 0.45 + 0.55 * progreso.value,
    transform: [{ translateY: 9 * (1 - progreso.value) }],
  }));
  const inner = (
    <Card>
      <View className="flex-row items-start justify-between">
        <View className="flex-1">
          <Label>{label}</Label>
          <View className="mt-1">
            <Cifra valor={value} formato={formato} />
          </View>
          {hint && value != null ? (
            <View className="mt-1 flex-row items-center gap-1">
              <Ionicons name="trending-up" size={14} color={colors.tertiary} />
              <Muted className="text-gold">{hint}</Muted>
            </View>
          ) : null}
          {onPress ? (
            <View className="mt-2 flex-row items-center gap-1">
              <Muted className="text-navy">{cta}</Muted>
              <Ionicons name="chevron-forward" size={13} color={colors.primary} />
            </View>
          ) : null}
        </View>
        <View className="h-12 w-12 items-center justify-center rounded-full bg-surface-mid">
          <Ionicons name={icon} size={24} color={colors.primaryContainer} />
        </View>
      </View>
    </Card>
  );
  return (
    <Animated.View ref={ref} collapsable={false} onLayout={() => { listo.value = true; }} style={entrada}>
      {onPress ? (
        <Pulsable onPress={onPress} className="active:opacity-80">
          {inner}
        </Pulsable>
      ) : inner}
    </Animated.View>
  );
}

const ROL_LABEL: Record<string, string> = {
  admin: "Administrador",
  obrero: "Obrero",
  miembro: "Miembro",
  pendiente: "Pendiente",
};

export default function Perfil() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const enFoco = useIsFocused();
  const { profile, isAdmin, esObrero, signOut } = useAuth();
  const { data: pendientes = [] } = usePendientes(esObrero);
  const rolLabel = ROL_LABEL[profile?.rol ?? ""] ?? "Miembro";

  // Resumen mensual de gestión (ofrendas, miembros del grupo, actividades):
  // solo obrero/admin. Un miembro no gestiona grupos ni ve ofrendas.
  const { data: discipulados = [], isSuccess: discipuladosListos } = useDiscipulados();
  const { data: eventosVigentes = [], isSuccess: eventosVigentesListos } = useEventosVigentes();
  // Solo actividades/anuncios, sin las reuniones de discipulado.
  const eventos = eventosVigentes.filter((e) => e.tipo !== "discipulado" && !e.discipulado_id);
  // Padrón completo (no el directorio, que excluye menores y a quienes no
  // tienen fecha de nacimiento cargada).
  const { data: miembros = [], isSuccess: miembrosListos } = useMiembros();
  // Un discipulador lidera a lo sumo un grupo (constraint 1:1); sus "miembros"
  // son las participaciones activas de ese grupo, no el padrón completo.
  const miDiscipulado = discipulados.find((d) => d.discipulador_id === profile?.id);
  const { data: misParticipaciones = [], isSuccess: misParticipacionesListos } = useParticipaciones(
    isAdmin ? "" : miDiscipulado?.id ?? ""
  );
  const { desde, hasta, mesLabel } = useMemo(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return {
      desde: toISODate(first),
      hasta: toISODate(last),
      mesLabel: now.toLocaleDateString("es-AR", { month: "long", year: "numeric" }),
    };
  }, []);
  const { data: reunionesMes = [], isSuccess: reunionesMesListos } = useReunionesMes(desde, hasta);
  // ofrenda_total llega como string (numeric de Postgres): coercionar antes de sumar.
  const ofrendasMes = reunionesMes.reduce((s, r) => s + Number(r.ofrenda_total ?? 0), 0);

  // Ministerios: NO se gatean por rol. Un líder de ministerio puede ser
  // `miembro` (el poder viene de la asignación), así que la pregunta se le hace
  // a `mis_ministerios()` y no a `esObrero`.
  const { data: misMinisterios = [] } = useMisMinisterios();
  const ministeriosQueLidero = misMinisterios.filter((m) => m.soy_lider);
  const gestionaMinisterios = isAdmin || ministeriosQueLidero.length > 0;
  // Libro de ofrendas separado del de discipulados (dos tablas, ver 0025).
  const { data: reunionesMinMes = [], isSuccess: reunionesMinMesListos } = useReunionesMinisterioMes(
    desde,
    hasta,
    gestionaMinisterios
  );
  const ofrendasMinisterioMes = reunionesMinMes.reduce(
    (s, r) => s + Number(r.ofrenda_total ?? 0),
    0
  );

  const confirmSignOut = () => {
    Alert.alert("Cerrar sesión", "¿Querés salir de tu cuenta?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: () => signOut() },
    ]);
  };

  return (
    <Screen>
      {enFoco && <StatusBar style="light" />}
      <View style={{ height: insets.top, backgroundColor: acuarela.medianoche }} />
      <ScrollPortada
        barra={{
          titulo: profile?.nombre_completo || "Perfil", fin: 158,
          imagen: <FotoPerfil size={30} nombre={profile?.nombre_completo} fotoPath={profile?.foto_path} />,
        }}
        contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <FondoEncabezado>
          <View className="items-start px-5 pt-4">
            <Text accessibilityRole="header" style={{ fontFamily: fonts.serifSemibold, fontSize: 22, lineHeight: 30, color: "#fff" }}>Perfil</Text>
            <View className="mt-1 h-1 w-12 rounded-full bg-gold" />
          </View>
          <View className="mt-3 items-center">
            {/* La transición a crema pasa por el centro del avatar sin recortar el botón. */}
            <View className="absolute inset-x-0 bottom-0 h-1/2 rounded-t-[28px] bg-cream" />
            <View className="rounded-full bg-white p-1">
              {profile ? (
                <FotoPerfilEditable
                  userId={profile.id}
                  nombre={profile.nombre_completo}
                  fotoPath={profile.foto_path}
                />
              ) : (
                <Avatar name={null} size={96} />
              )}
            </View>
          </View>
        </FondoEncabezado>
        <View className="px-4">
          <View className="mb-6 mt-2 items-center">
            <Headline className="text-center text-navy">{profile?.nombre_completo ?? "Sin nombre"}</Headline>
            <View className="mt-2">
              <Chip tone={isAdmin ? "gold" : "navy"}>{rolLabel}</Chip>
            </View>
            <Muted className="mt-2 text-center">Tu foto se ve en el directorio de la iglesia.</Muted>
          </View>

          <Seccion titulo="Mi cuenta">
            <Row
              icon="person-outline"
              label="Mis datos personales"
              onPress={() => router.push("/mis-datos")}
            />
            <Row
              icon="megaphone-outline"
              label="Anuncios"
              onPress={() => router.push("/anuncios")}
              last
            />
          </Seccion>

          {/* Ministerios propios — el corte lo da mis_ministerios(), no el rol */}
          {misMinisterios.length > 0 && (
            <Seccion titulo={misMinisterios.length === 1 ? "Mi ministerio" : "Mis ministerios"}>
              {misMinisterios.map((m, i) => (
                <FilaMinisterio
                  key={m.id}
                  nombre={m.nombre} imagen={m.imagen_url}
                  label={m.soy_lider ? `${m.nombre} · Liderás` : m.nombre}
                  abrir={() => router.push({ pathname: "/ministerio/[id]", params: { id: m.id } })}
                  last={i === misMinisterios.length - 1}
                />
              ))}
            </Seccion>
          )}

          {esObrero && (
            <Seccion titulo="Aprobaciones">
              <Row
                icon="person-add-outline"
                label="Cuentas pendientes"
                cantidad={pendientes.length}
                onPress={() => router.push("/aprobaciones")}
                last
              />
            </Seccion>
          )}

          {/* El resumen mensual es de gestión, y "gestión" ya no equivale a
              obrero: un líder de ministerio puede ser `miembro`. Cada tarjeta
              aparece según lo que la persona realmente administra. */}
          {(esObrero || gestionaMinisterios) && (
            <View className="mb-6">
              <View className="mb-3 flex-row items-end justify-between">
                <Headline>Resumen mensual</Headline>
                <Muted className="capitalize">{mesLabel}</Muted>
              </View>
              <View className="gap-3">
                {gestionaMinisterios && (
                  <StatCard
                    icon="sparkles-outline"
                    label="Ofrendas de ministerios"
                    value={reunionesMinMesListos ? ofrendasMinisterioMes : null}
                    formato="moneda"
                    hint={`${reunionesMinMes.length} reuniones este mes`}
                    onPress={() =>
                      router.push({ pathname: "/ofrendas", params: { origen: "ministerio" } })
                    }
                  />
                )}
                {esObrero && (
                <>
                <StatCard
                  icon="wallet-outline"
                  label="Ofrendas de discipulados"
                  value={reunionesMesListos ? ofrendasMes : null}
                  formato="moneda"
                  hint={`${reunionesMes.length} reuniones este mes`}
                  onPress={() =>
                    router.push({ pathname: "/ofrendas", params: { origen: "discipulado" } })
                  }
                />
                {isAdmin ? (
                  <StatCard
                    icon="people-outline"
                    label="Miembros"
                    value={miembrosListos ? miembros.length : null}
                  />
                ) : (
                  <StatCard
                    icon="people-outline"
                    label="Miembros de tu discipulado"
                    value={discipuladosListos && (!miDiscipulado || misParticipacionesListos) ? misParticipaciones.length : null}
                    onPress={miDiscipulado ? () => router.push(`/discipulado/${miDiscipulado.id}`) : undefined}
                    cta="Ver miembros"
                  />
                )}
                <StatCard
                  icon="calendar-outline"
                  label="Actividades vigentes"
                  value={eventosVigentesListos ? eventos.length : null}
                />
                </>
                )}
              </View>
            </View>
          )}

          {isAdmin && (
            <Seccion titulo="Administración">
              {/* <Row icon="person-circle-outline" label="Cuentas" onPress={() => router.push("/admin/usuarios")} /> */}
              <Row icon="people-outline" label="Miembros" onPress={() => router.push("/admin/miembros")} />
              <Row icon="git-network-outline" label="Discipulados" onPress={() => router.push("/admin/discipulados")} />
              <Row icon="archive-outline" label="Discipulados dados de baja" onPress={() => router.push("/admin/bajas")} />
              <Row icon="sparkles-outline" label="Ministerios" onPress={() => router.push("/admin/ministerios")} />
              <Row icon="megaphone-outline" label="Actividades / Eventos" onPress={() => router.push("/admin/eventos")} />
              {/* Reunión del cuerpo de obreros: participantes + acta. No cuelga de
                  un discipulado ni de un ministerio y no registra ofrenda, así que
                  no aparece en las tarjetas de gestión de arriba ni en Ofrendas.
                  Ver supabase/migrations/0031_reuniones_obreros.sql. */}
              <Row icon="clipboard-outline" label="Reunión de obreros" onPress={() => router.push("/admin/reuniones-obreros")} />
              {/* Misma forma que la de obreros, en tablas propias (0041). */}
              <Row icon="people-circle-outline" label="Reunión general" onPress={() => router.push("/admin/reuniones-generales")} />
              {/* Único lugar que suma los dos libros (discipulados + ministerios);
                  las tarjetas de arriba siguen yendo a uno solo. */}
              <Row icon="wallet-outline" label="Ofrendas" onPress={() => router.push("/admin/ofrendas")} last />
            </Seccion>
          )}

          <Button title="Cerrar sesión" variant="danger" onPress={confirmSignOut} />
          <View className="mt-3">
            <EliminarCuentaButton />
          </View>

          {/* Crédito del desarrollador. URL fija y https, pero igual pasa por
              abrirAdjunto() como todo Linking de la app. */}
          <Pulsable
            onPress={() => abrirAdjunto("https://upampi.com")}
            className="mt-8 flex-row items-center justify-center gap-1.5 self-center active:opacity-70"
            accessibilityRole="link"
            accessibilityLabel="Desarrollado por UPAMPI"
          >
            <Muted>Desarrollado por</Muted>
            <Image
              source={require("../../assets/upampi-logo.png")}
              style={{ width: 16, height: 16, borderRadius: 4 }}
            />
            <Muted>UPAMPI</Muted>
          </Pulsable>
          <VersionApp />
        </View>
      </ScrollPortada>
    </Screen>
  );
}

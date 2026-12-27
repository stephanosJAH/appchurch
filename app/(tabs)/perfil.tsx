import Animated, { FadeOut, ZoomIn, useReducedMotion } from "react-native-reanimated";
import { useMiniatura } from "../../components/Transiciones";
import { Cifra, useVisible, useConteo } from "../../components/Cifra";
import { ScrollPortada } from "../../components/ScrollPortada";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused, useRouter } from "expo-router";
import { ReactNode, useMemo } from "react";
import { Alert, Image, Text, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FondoEncabezado } from "../../components/FondoEncabezado";
import { FotoMinisterio } from "../../components/FotoMinisterio";
import { FotoPerfil, FotoPerfilEditable } from "../../components/FotoPerfil";
import { VersionApp } from "../../components/VersionApp";
import { Avatar, Body, Skeleton, Chip, Headline, Label, Muted, Screen } from "../../components/ui";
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
import { EnlacesAyuda } from "../../components/EnlacesAyuda";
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

function ValorResumen({ valor, moneda, reintentar }: {
  valor: number | null;
  moneda?: boolean;
  reintentar?: () => void;
}) {
  if (valor != null) return <Cifra compacta valor={valor} formato={moneda ? "moneda" : "cantidad"} />;
  if (!reintentar) return <Skeleton width={moneda ? 100 : 42} height={26} />;
  return (
    <Pulsable tipo="boton" accessibilityRole="button" onPress={reintentar} className="py-2">
      <Muted style={{ color: colors.error }}>No se pudo cargar. Reintentar</Muted>
    </Pulsable>
  );
}

function OfrendaResumen({ origen, total, reuniones, reintentar }: {
  origen: "ministerio" | "discipulado";
  total: number | null;
  reuniones: number;
  reintentar?: () => void;
}) {
  const router = useRouter();
  const ministerio = origen === "ministerio";
  const contenido = (
    <View className="flex-row items-center gap-3 py-3.5" style={{ borderTopWidth: 1, borderColor: colors.hairline }}>
      <View className="h-10 w-10 items-center justify-center rounded-full bg-gold-container">
        <Ionicons name={ministerio ? "sparkles-outline" : "git-network-outline"} size={20} color={colors.primary} />
      </View>
      <View className="flex-1 gap-1">
        <Body style={{ fontFamily: fonts.sansSemibold, color: colors.onSurface }}>
          {ministerio ? "Ofrendas de ministerios" : "Ofrendas de discipulados"}
        </Body>
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <View style={{ maxWidth: "100%" }}>
            <ValorResumen valor={total} moneda reintentar={reintentar} />
          </View>
          {total != null && <Muted>{reuniones === 1 ? "1 reunión" : reuniones + " reuniones"}</Muted>}
        </View>
      </View>
      {total != null && <Ionicons name="chevron-forward" size={18} color={colors.outline} />}
    </View>
  );
  if (total == null) return contenido;
  return (
    <Pulsable accessibilityRole="button" accessibilityHint="Ver desglose de ofrendas"
      onPress={() => router.push({ pathname: "/ofrendas", params: { origen } })}>
      {contenido}
    </Pulsable>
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
  const { width, fontScale } = useWindowDimensions();
  const apilar = width / fontScale < 350;
  const enFoco = useIsFocused();
  const { profile, isAdmin, esObrero, signOut } = useAuth();
  const { data: pendientes = [] } = usePendientes(esObrero);
  const rolLabel = ROL_LABEL[profile?.rol ?? ""] ?? "Miembro";

  // Resumen mensual de gestión (ofrendas, miembros del grupo, actividades):
  // solo obrero/admin. Un miembro no gestiona grupos ni ve ofrendas.
  const discipuladosQ = useDiscipulados();
  const eventosVigentesQ = useEventosVigentes();
  const { data: eventosVigentes = [] } = eventosVigentesQ;
  // Solo actividades/anuncios, sin las reuniones de discipulado.
  const eventos = eventosVigentes.filter((e) => e.tipo !== "discipulado" && !e.discipulado_id);
  // Padrón completo (no el directorio, que excluye menores y a quienes no
  // tienen fecha de nacimiento cargada).
  const miembrosQ = useMiembros();
  // Un discipulador lidera a lo sumo un grupo (constraint 1:1); sus "miembros"
  // son las participaciones activas de ese grupo, no el padrón completo.
  const miDiscipulado = discipuladosQ.data?.find((d) => d.discipulador_id === profile?.id);
  const misParticipacionesQ = useParticipaciones(
    isAdmin ? "" : miDiscipulado?.id ?? ""
  );
  const consultaMiembros = isAdmin ? miembrosQ : miDiscipulado ? misParticipacionesQ : discipuladosQ;
  const cantidadMiembros = isAdmin ? miembrosQ.data?.length ?? null
    : miDiscipulado ? misParticipacionesQ.data?.length ?? null : discipuladosQ.data ? 0 : null;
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
  const reunionesMesQ = useReunionesMes(desde, hasta);
  // ofrenda_total llega como string (numeric de Postgres): coercionar antes de sumar.
  const ofrendasMes = reunionesMesQ.data?.reduce((s, r) => s + Number(r.ofrenda_total ?? 0), 0);

  // Ministerios: NO se gatean por rol. Un líder de ministerio puede ser
  // `miembro` (el poder viene de la asignación), así que la pregunta se le hace
  // a `mis_ministerios()` y no a `esObrero`.
  const { data: misMinisterios = [] } = useMisMinisterios();
  const ministeriosQueLidero = misMinisterios.filter((m) => m.soy_lider);
  const gestionaMinisterios = isAdmin || ministeriosQueLidero.length > 0;
  // Libro de ofrendas separado del de discipulados (dos tablas, ver 0025).
  const reunionesMinMesQ = useReunionesMinisterioMes(
    desde,
    hasta,
    gestionaMinisterios
  );
  const ofrendasMinisterioMes = reunionesMinMesQ.data?.reduce(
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
        overScrollMode="never"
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

          {(esObrero || gestionaMinisterios) && (
            <Seccion titulo="Resumen mensual">
              <View className="flex-row items-center gap-2 py-3">
                <Ionicons name="calendar-outline" size={18} color={colors.primary} />
                <Text style={{ flex: 1, fontFamily: fonts.sansBold, fontSize: 16, color: colors.primary }}>
                  {mesLabel.charAt(0).toUpperCase() + mesLabel.slice(1)}
                </Text>
              </View>
              {gestionaMinisterios && (
                <OfrendaResumen origen="ministerio" total={ofrendasMinisterioMes ?? null}
                  reuniones={reunionesMinMesQ.data?.length ?? 0}
                  reintentar={reunionesMinMesQ.isError ? () => void reunionesMinMesQ.refetch() : undefined} />
              )}
              {esObrero && (
                <>
                  <OfrendaResumen origen="discipulado" total={ofrendasMes ?? null}
                    reuniones={reunionesMesQ.data?.length ?? 0}
                    reintentar={reunionesMesQ.isError ? () => void reunionesMesQ.refetch() : undefined} />
                  <View className={apilar ? "" : "flex-row"}
                    style={{ borderTopWidth: 1, borderColor: colors.hairline }}>
                    <View className={apilar ? "py-3" : "flex-1 py-3 pr-3"}>
                      {!isAdmin && miDiscipulado && cantidadMiembros != null ? (
                        <Pulsable accessibilityRole="button" accessibilityHint="Ver miembros"
                          onPress={() => router.push(`/discipulado/${miDiscipulado.id}`)}>
                          <Muted>Miembros de tu discipulado</Muted>
                          <View className="flex-row items-center justify-between">
                            <ValorResumen valor={cantidadMiembros} />
                            <Ionicons name="chevron-forward" size={16} color={colors.outline} />
                          </View>
                        </Pulsable>
                      ) : (
                        <>
                          <Muted>{isAdmin ? "Miembros" : "Miembros de tu discipulado"}</Muted>
                          <ValorResumen valor={cantidadMiembros} reintentar={consultaMiembros.isError
                            ? () => void consultaMiembros.refetch() : undefined} />
                        </>
                      )}
                    </View>
                    <View className={apilar ? "py-3" : "flex-1 py-3 pl-3"}
                      style={{ borderColor: colors.hairline, borderLeftWidth: apilar ? 0 : 1, borderTopWidth: apilar ? 1 : 0 }}>
                      <Muted>Actividades vigentes</Muted>
                      <ValorResumen valor={eventosVigentesQ.data ? eventos.length : null}
                        reintentar={eventosVigentesQ.isError ? () => void eventosVigentesQ.refetch() : undefined} />
                    </View>
                  </View>
                </>
              )}
            </Seccion>
          )}

          {isAdmin && (
            <Seccion titulo="Administración">
              <Row icon="grid-outline" label="Menú de administración" onPress={() => router.push("/admin")} last />
            </Seccion>
          )}

          {/* «Eliminar mi cuenta» vive al pie de Mis datos personales. */}
          <Pulsable
            tipo="boton"
            onPress={confirmSignOut}
            accessibilityRole="button"
            accessibilityLabel="Cerrar sesión"
            className="flex-row items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3.5"
            style={cardShadow}
          >
            <Ionicons name="log-out-outline" size={21} color={colors.error} />
            <Body style={{ fontFamily: fonts.sansSemibold, color: colors.error }}>Cerrar sesión</Body>
          </Pulsable>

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
          <EnlacesAyuda />
          <VersionApp />
        </View>
      </ScrollPortada>
    </Screen>
  );
}

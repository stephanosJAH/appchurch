import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { confirmarGuardado } from "../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../components/EstadoVacio";
import { Pulsable, pulsoSeleccion } from "../components/Movimiento";
import { RichTextEditor } from "../components/RichTextEditor";
import { RichTextView } from "../components/RichTextView";
import { OpcionAudiencia, SelectorAlcance } from "../components/SelectorAlcance";
import {
  Body,
  Button,
  Card,
  Field,
  KeyboardScrollView,
  Label,
  Muted,
  Skeleton,
  SwitchField,
  Title,
} from "../components/ui";
import { ORDEN_TIPOS_ANUNCIO, TIPOS_ANUNCIO, tintaListado, vencimientoPorDefecto } from "../lib/anuncios";
import { useAuth } from "../lib/auth";
import { dateToFecha, fechaLabel, fechaToDate, formatFechaHoraCorta } from "../lib/date";
import {
  useAnuncios,
  useBorrarAnuncio,
  useMarcarAnunciosLeidos,
  useUpsertAnuncio,
} from "../lib/queries/anuncios";
import { useMinisterios, useMisMinisterios } from "../lib/queries/ministerios";
import { colors, fonts } from "../lib/theme";
import { Anuncio, AudienciaAnuncio, TipoAnuncio } from "../lib/types";

// Anuncios: el aviso a la gente, in-app (feed + badge). El push al celular con
// la app cerrada quedó fuera de alcance a propósito — necesita salir de Expo Go
// a un development build; ver docs/MINISTERIOS.md.
//
// Un solo listado para los dos alcances: el anuncio general (de toda la
// iglesia, que publica el admin) y el de ministerio (que publica CUALQUIERA de
// sus líderes, y que solo ve su gente). Quién puede publicar qué no se decide
// acá: el backend ya lo corta con la policy `anun_write` (0026); esta pantalla
// solo evita ofrecer lo que iría a fallar.
//
// Abrir la pantalla marca todo como leído (`profiles.anuncios_leidos_hasta`).
//
// El anuncio de ministerio elige además destinatarios (todos los integrantes o
// solo los líderes — el corte lo hace la RLS, 0038) y propone vencer el día de
// la próxima reunión del ministerio, si tiene día cargado.

const AUDIENCIAS: OpcionAudiencia<AudienciaAnuncio>[] = [
  { id: "integrantes", nombre: "Todos los integrantes", icono: "people-outline" },
  { id: "lideres", nombre: "Solo los líderes", icono: "lock-closed-outline" },
];

// Quien puede publicar y borrar este anuncio: el admin en cualquiera, y
// cualquier líder en los de su ministerio — incluidos los que escribió otro
// líder. No hay un permiso especial para "el autor": eso es deliberado.
function puedeEditar(a: Anuncio, isAdmin: boolean, ministeriosQueLidero: string[]): boolean {
  if (isAdmin) return true;
  return !!a.ministerio_id && ministeriosQueLidero.includes(a.ministerio_id);
}

// Bajas y reordenamientos de la lista (guía visual: «Bajas y eliminaciones»).
const salida = FadeOut.duration(140).reduceMotion(ReduceMotion.System);
const reacomodo = LinearTransition.duration(190).reduceMotion(ReduceMotion.System);
const entrada = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

// Filas dentro de una sola superficie blanca, separadas por una línea fina;
// ícono de contorno en el color de su tipo, y la etiqueta en gris salvo el
// urgente (`tintaListado`). Las mismas reglas que la fila del feed
// (components/AnuncioFila.tsx).
function AnuncioItem({
  a,
  ultimo,
  editable,
  borrando,
  onEditar,
  onBorrar,
}: {
  a: Anuncio;
  ultimo: boolean;
  editable: boolean;
  borrando: boolean;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  const vencido = !!a.vence_el && a.vence_el < new Date().toISOString().slice(0, 10);
  const tipo = TIPOS_ANUNCIO[a.tipo] ?? TIPOS_ANUNCIO.informacion;
  const tinta = tintaListado(a.tipo);
  const alcance =
    (a.ministerio_nombre ?? "Toda la iglesia") + (a.audiencia === "lideres" ? ", solo líderes" : "");
  return (
    <View
      className="flex-row items-start gap-3.5 px-4 py-4"
      style={[
        ultimo ? undefined : { borderBottomWidth: 1, borderBottomColor: colors.hairline },
        borrando ? { opacity: 0.5 } : undefined,
      ]}
    >
      <Ionicons name={tipo.iconoLinea} size={20} color={tipo.tinta} style={{ marginTop: 3 }} />
      <View className="flex-1">
        <View className="flex-row items-start gap-2">
          <Title className="flex-1" style={{ fontFamily: fonts.serifBold, fontSize: 18, lineHeight: 24, color: colors.primary }}>
            {a.titulo}
          </Title>
          {editable && (
            <View className="flex-row gap-1">
              <Pulsable
                tipo="boton"
                onPress={onEditar}
                disabled={borrando}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Editar «${a.titulo}»`}
                className="h-8 w-8 items-center justify-center rounded-full"
              >
                <Ionicons name="create-outline" size={18} color={colors.outline} />
              </Pulsable>
              <Pulsable
                tipo="boton"
                onPress={onBorrar}
                disabled={borrando}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Borrar «${a.titulo}»`}
                className="h-8 w-8 items-center justify-center rounded-full"
              >
                <Ionicons name="trash-outline" size={18} color={colors.outline} />
              </Pulsable>
            </View>
          )}
        </View>

        <View className="mt-1">
          <RichTextView descripcion={a.cuerpo} />
        </View>

        <Muted className="mt-2" style={{ fontSize: 13, lineHeight: 18 }}>
          <Text style={{ color: tinta, fontFamily: a.tipo === "urgente" ? fonts.sansSemibold : fonts.sans }}>
            {tipo.etiqueta}
          </Text>
          {` · ${alcance} · ${a.autor ?? "Sin autor"} · ${formatFechaHoraCorta(a.created_at)}`}
          {a.fijado ? " · Fijado" : ""}
          {vencido ? <Text style={{ color: colors.error, fontFamily: fonts.sansSemibold }}> · Vencido</Text> : null}
        </Muted>
      </View>
    </View>
  );
}

export default function Anuncios() {
  // `ministerioId`: abre el compositor apuntado a ese ministerio (botón
  // "+ Publicar" del detalle). `filtro`: solo muestra los anuncios de ese
  // ministerio (tocar un anuncio en el detalle); se quita con "Ver todos".
  const { ministerioId, filtro: filtroParam, filtroNombre } = useLocalSearchParams<{
    ministerioId?: string;
    filtro?: string;
    filtroNombre?: string;
  }>();
  const [filtro, setFiltro] = useState<string | null>(filtroParam ? String(filtroParam) : null);
  const { profile, session, isAdmin } = useAuth();
  const { data: anuncios = [], isLoading, isError, refetch } = useAnuncios();
  const { data: mios = [] } = useMisMinisterios();
  // El admin publica en cualquier ministerio activo, lo lidere o no.
  const { data: todosLosMinisterios = [] } = useMinisterios();
  const upsert = useUpsertAnuncio();
  const borrar = useBorrarAnuncio();
  const marcarLeidos = useMarcarAnunciosLeidos();

  const lista = useMemo(
    () => (filtro ? anuncios.filter((a) => a.ministerio_id === filtro) : anuncios),
    [anuncios, filtro]
  );

  const lidero = useMemo(() => mios.filter((m) => m.soy_lider), [mios]);
  const ministeriosQueLidero = useMemo(() => lidero.map((m) => m.id), [lidero]);
  const puedePublicar = isAdmin || lidero.length > 0;

  // Alcances entre los que se puede elegir al publicar: "toda la iglesia" y
  // todos los ministerios activos para el admin; al resto, un ministerio por
  // cada uno que lidera.
  const alcances = useMemo(
    () => [
      ...(isAdmin ? [{ id: null as string | null, nombre: "Toda la iglesia" }] : []),
      ...(isAdmin ? todosLosMinisterios : lidero).map((m) => ({
        id: m.id as string | null,
        nombre: m.nombre,
      })),
    ],
    [isAdmin, lidero, todosLosMinisterios]
  );

  // Abrir la pantalla es haber leído: se corre la marca de agua una sola vez
  // por visita (el ref evita repetirlo cuando la invalidación del perfil
  // vuelve a renderizar).
  const marcado = useRef(false);
  useEffect(() => {
    const uid = session?.user?.id;
    if (marcado.current || !uid || isLoading) return;
    marcado.current = true;
    marcarLeidos.mutate(uid);
  }, [session?.user?.id, isLoading]);

  const [editando, setEditando] = useState<Anuncio | null>(null);
  const [componiendo, setComponiendo] = useState(false);
  const [alcance, setAlcance] = useState<string | null>(null);
  // Compositor abierto desde el detalle de un ministerio: el alcance ya viene
  // dado y no se elige.
  const [desdeMinisterio, setDesdeMinisterio] = useState(false);
  const [audiencia, setAudiencia] = useState<AudienciaAnuncio>("integrantes");
  const [tipo, setTipo] = useState<TipoAnuncio>("informacion");
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [fijado, setFijado] = useState(false);
  const [vence, setVence] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  // Si la fecha la eligió (o la quitó) quien publica, ya no se recalcula al
  // cambiar de ministerio.
  const venceTocado = useRef(false);
  // Errores de validación, junto a su campo (no en un diálogo).
  const [errores, setErrores] = useState<{ titulo?: string; cuerpo?: string }>({});

  // Vencimiento por defecto de un anuncio nuevo: hasta la próxima reunión del
  // ministerio elegido. El general, o un ministerio sin día cargado, arranca
  // sin vencimiento. Al editar manda lo que ya tenía guardado.
  useEffect(() => {
    if (!componiendo || editando || venceTocado.current) return;
    setVence(alcance ? vencimientoPorDefecto(mios.find((m) => m.id === alcance)) : null);
  }, [componiendo, editando, alcance, mios]);

  // Llegar desde el detalle de un ministerio abre el compositor ya apuntado a
  // ese ministerio.
  const preseleccion = useRef(false);
  useEffect(() => {
    if (preseleccion.current || !ministerioId) return;
    if (!alcances.some((a) => a.id === String(ministerioId))) return;
    preseleccion.current = true;
    setAlcance(String(ministerioId));
    setDesdeMinisterio(true);
    setComponiendo(true);
  }, [ministerioId, alcances]);

  const limpiar = () => {
    setEditando(null);
    setComponiendo(false);
    setDesdeMinisterio(false);
    setTitulo("");
    setCuerpo("");
    setTipo("informacion");
    setAudiencia("integrantes");
    setFijado(false);
    setVence(null);
    venceTocado.current = false;
    setErrores({});
    setAlcance(alcances[0]?.id ?? null);
  };

  const abrirEdicion = (a: Anuncio) => {
    setEditando(a);
    setComponiendo(true);
    setAlcance(a.ministerio_id);
    setAudiencia(a.audiencia);
    setTipo(a.tipo);
    setTitulo(a.titulo);
    setCuerpo(a.cuerpo);
    setFijado(a.fijado);
    setVence(a.vence_el);
    setErrores({});
  };

  const guardar = async () => {
    const faltan = {
      titulo: titulo.trim() ? undefined : "Ponele un título al anuncio.",
      cuerpo: cuerpo.trim() ? undefined : "Escribí lo que querés avisar.",
    };
    setErrores(faltan);
    if (faltan.titulo || faltan.cuerpo) return;
    const eraEdicion = !!editando;
    try {
      await upsert.mutateAsync({
        ...(editando ? { id: editando.id } : {}),
        ministerio_id: alcance,
        // "Solo líderes" no existe para el general (check de 0038).
        audiencia: alcance ? audiencia : "integrantes",
        tipo,
        titulo: titulo.trim(),
        cuerpo: cuerpo.trim(),
        fijado,
        vence_el: vence,
      });
      limpiar();
      confirmarGuardado(eraEdicion ? "Cambios guardados" : "Anuncio publicado");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo publicar el anuncio.");
    }
  };

  const confirmarBorrado = (a: Anuncio) => {
    Alert.alert("Borrar anuncio", `¿Borrar «${a.titulo}»? No se puede deshacer.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () =>
          borrar.mutate(a.id, {
            onSuccess: () => confirmarGuardado("Anuncio borrado"),
            onError: (e: any) =>
              Alert.alert("Error", e.message ?? "No se pudo borrar el anuncio."),
          }),
      },
    ]);
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Anuncios" }} />

      {/* {puedePublicar && !componiendo && (
        <View className="mb-5">
          <Button
            title="Publicar un anuncio"
            icon="megaphone-outline"
            onPress={() => {
              setAlcance(alcances[0]?.id ?? null);
              setComponiendo(true);
            }}
          />
        </View>
      )} */}

      {componiendo && (
        <Animated.View entering={entrada} exiting={salida} style={{ marginBottom: 28 }}>
        <View className="mb-3 px-1">
          <Title style={{ fontSize: 18, lineHeight: 24 }}>
            {editando ? "Editar anuncio" : "Nuevo anuncio"}
          </Title>
        </View>
        <Card>

          {/* Dentro del ministerio elegido: a todos o solo a los líderes. El
              anuncio "solo líderes" el participante no lo ve ni le suma al
              badge. */}
          <SelectorAlcance<AudienciaAnuncio>
            etiqueta="Destinatarios"
            opciones={alcances}
            alcance={alcance}
            onAlcance={setAlcance}
            audiencia={audiencia}
            onAudiencia={setAudiencia}
            audiencias={AUDIENCIAS}
            fijo={desdeMinisterio && !editando}
            motivoFijo="Se publica en este ministerio porque lo estás creando desde ahí."
          />

          <Label className="mb-1.5">Tipo</Label>
          <View className="mb-4 flex-row flex-wrap gap-2">
            {ORDEN_TIPOS_ANUNCIO.map((t) => {
              const cfg = TIPOS_ANUNCIO[t];
              const on = tipo === t;
              return (
                <Pulsable
                  key={t}
                  tipo="boton"
                  onPress={() => {
                    if (on) return;
                    pulsoSeleccion();
                    setTipo(t);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  className="flex-row items-center gap-1.5 rounded-full px-3 py-1.5"
                  style={{ backgroundColor: on ? cfg.tinta : cfg.fondo }}
                >
                  <Ionicons name={cfg.icono} size={15} color={on ? "#fff" : cfg.tinta} />
                  <Text
                    style={{ fontFamily: fonts.sansSemibold, color: on ? "#fff" : cfg.tinta }}
                    className="text-sm"
                  >
                    {cfg.etiqueta}
                  </Text>
                </Pulsable>
              );
            })}
          </View>

          <Field
            label="Título"
            value={titulo}
            onChangeText={(t) => {
              setTitulo(t);
              if (t.trim()) setErrores((e) => ({ ...e, titulo: undefined }));
            }}
            placeholder="Ej. Cambio de horario del ensayo"
            error={errores.titulo}
          />

          <RichTextEditor
            label="Mensaje"
            valor={cuerpo}
            onChange={(t) => {
              setCuerpo(t);
              if (t.trim()) setErrores((e) => ({ ...e, cuerpo: undefined }));
            }}
            placeholder="Lo que querés avisar…"
          />
          {errores.cuerpo ? (
            <Animated.View
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(100)}
              accessibilityLiveRegion="polite"
              style={{ marginTop: -8, marginBottom: 16 }}
            >
              <Muted className="text-danger">{errores.cuerpo}</Muted>
            </Animated.View>
          ) : null}

          <SwitchField
            label="Fijar arriba"
            description="Queda primero en la lista, por encima de los más recientes."
            value={fijado}
            onValueChange={setFijado}
          />

          <Label className="mb-1.5">Vence el (opcional)</Label>
          <View className="mb-4 flex-row items-center gap-2">
            <Pulsable
              tipo="boton"
              onPress={() => setShowPicker(true)}
              accessibilityRole="button"
              accessibilityLabel={`Vence el: ${vence ? fechaLabel(vence) : "sin vencimiento"}`}
              className="flex-1 flex-row items-center justify-between rounded-2xl border border-black/10 bg-surface px-4 py-3.5"
            >
              <Body className="capitalize text-ink">
                {vence ? fechaLabel(vence) : "Sin vencimiento"}
              </Body>
              <Ionicons name="calendar-outline" size={18} color={colors.outline} />
            </Pulsable>
            {vence ? (
              <Button
                title="Quitar"
                variant="outline"
                size="sm"
                onPress={() => {
                  venceTocado.current = true;
                  setVence(null);
                }}
              />
            ) : null}
          </View>
          {showPicker && (
            <DateTimePicker
              value={fechaToDate(vence ?? new Date().toISOString().slice(0, 10))}
              mode="date"
              display={Platform.OS === "ios" ? "inline" : "default"}
              onChange={(event, selected) => {
                if (Platform.OS !== "ios") setShowPicker(false);
                if (event.type === "set" && selected) {
                  venceTocado.current = true;
                  setVence(dateToFecha(selected));
                }
              }}
            />
          )}
          <Muted className="mb-4">
            {alcance && !editando
              ? "Por defecto vence el día de la próxima reunión del ministerio. "
              : ""}
            Después de esa fecha el anuncio se cae solo del feed. Vos lo seguís
            viendo acá para poder borrarlo.
          </Muted>

          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button title="Cancelar" variant="outline" size="sm" onPress={limpiar} />
            </View>
            <View className="flex-1">
              <Button
                title={editando ? "Guardar" : "Publicar"}
                size="sm"
                onPress={guardar}
                loading={upsert.isPending}
              />
            </View>
          </View>
        </Card>
        </Animated.View>
      )}

      <View className="mb-2 px-1">
        <Label>Anuncios · {lista.length}</Label>
      </View>

      {filtro && (
        <View className="mb-3 flex-row items-center justify-between gap-3 rounded-lg bg-surface-low px-3.5 py-2.5">
          <Muted className="flex-1" numberOfLines={1}>
            Solo de {filtroNombre ? `«${filtroNombre}»` : "este ministerio"}
          </Muted>
          <Pulsable
            tipo="boton"
            onPress={() => setFiltro(null)}
            hitSlop={8}
            accessibilityRole="button"
            className="flex-row items-center gap-1"
          >
            <Text style={{ fontFamily: fonts.sansSemibold }} className="text-[13px] text-navy">
              Ver todos
            </Text>
            <Ionicons name="close" size={14} color={colors.primary} />
          </Pulsable>
        </View>
      )}

      {isLoading ? (
        <Card className="p-0">
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              className="flex-row items-start gap-3.5 px-4 py-4"
              style={i < 2 ? { borderBottomWidth: 1, borderBottomColor: colors.hairline } : undefined}
            >
              <Skeleton width={20} height={20} radius={10} />
              <View className="flex-1">
                <Skeleton width="65%" height={18} />
                <Skeleton width="95%" height={12} style={{ marginTop: 10 }} />
                <Skeleton width="80%" height={12} style={{ marginTop: 6 }} />
                <Skeleton width="50%" height={11} style={{ marginTop: 12 }} />
              </View>
            </View>
          ))}
        </Card>
      ) : isError && anuncios.length === 0 ? (
        <ErrorCarga reintentar={() => void refetch()} />
      ) : lista.length === 0 ? (
        filtro ? (
          <EstadoVacio
            icono="megaphone-outline"
            titulo="Sin anuncios vigentes"
            detalle={`${filtroNombre ? `«${filtroNombre}»` : "Este ministerio"} no tiene anuncios por ahora.`}
            accion={{ texto: "Ver todos los anuncios", ejecutar: () => setFiltro(null) }}
          />
        ) : (
          <EstadoVacio
            icono="megaphone-outline"
            titulo="No hay anuncios por ahora"
            detalle="Acá van a aparecer los avisos de la iglesia y los de los ministerios donde participás."
          />
        )
      ) : (
        <Card className="overflow-hidden p-0">
          {lista.map((a, i) => (
            <Animated.View key={a.id} exiting={salida} layout={reacomodo}>
              <AnuncioItem
                a={a}
                ultimo={i === lista.length - 1}
                editable={puedeEditar(a, isAdmin, ministeriosQueLidero)}
                borrando={borrar.isPending && borrar.variables === a.id}
                onEditar={() => abrirEdicion(a)}
                onBorrar={() => confirmarBorrado(a)}
              />
            </Animated.View>
          ))}
        </Card>
      )}

      {profile && !puedePublicar ? (
        <Muted className="mt-5">
          Los anuncios los publican los líderes de cada ministerio y la
          administración de la iglesia.
        </Muted>
      ) : null}
    </KeyboardScrollView>
  );
}

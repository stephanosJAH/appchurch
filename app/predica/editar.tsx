import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { Pulsable, pulsoSeleccion } from "../../components/Movimiento";
import { RichTextEditor } from "../../components/RichTextEditor";
import { BuscadorPersonas, ListaPersonas, PersonaOpcion } from "../../components/SelectorPersonas";
import { Body, Button, Card, Field, Label, Muted, Screen, Skeleton, SwitchField } from "../../components/ui";
import { dateToFecha, fechaLabel, fechaToDate, todayISO } from "../../lib/date";
import { useVideosCanal } from "../../lib/queries/contenido";
import {
  PersonaPadron,
  useAsistenciaDeReunion,
  useBorrarPredica,
  usePadronAsistencia,
  usePredica,
  usePuedoPublicarPredicas,
  useRegistrarReunionConPredica,
} from "../../lib/queries/predicas";
import { estaVacio } from "../../lib/richText";
import { borrarPdfPredica, elegirPdf, PdfLocal, subirPdfPredica } from "../../lib/storage";
import { colors, fonts } from "../../lib/theme";
import { idDeVideo, miniaturaDe } from "../../lib/youtube";

// La reunión del domingo, tal como la arma el equipo de medios (0047): a las
// 10:30 cargan la prédica (título, predicador, PDF) y los participantes, en un
// formulario y un guardado. Publicada, la gente ya la ve y toma notas durante
// el culto; el link de YouTube se agrega después, editando.
//
// Por debajo son dos tablas —`predicas` (pública) y la asistencia de
// `reuniones_generales` (privada)— que guarda juntas la RPC
// `registrar_reunion_con_predica`. El acta de la reunión general no se toca
// desde acá: es del admin.
//
// `fecha` como parámetro llega desde la reunión general de ese día.

function nombreDe(p: PersonaPadron): string {
  return [p.nombre, p.apellido].filter(Boolean).join(" ");
}

// Título de una sección del formulario, fuera del bloque blanco.
function Seccion({ titulo, primera }: { titulo: string; primera?: boolean }) {
  return (
    <View className={`mb-2 px-1 ${primera ? "" : "mt-6"}`}>
      <Label>{titulo}</Label>
    </View>
  );
}

export default function EditarReunionConPredica() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; fecha?: string }>();
  const editingId = params.id ?? null;
  const { puedoPublicar, isLoading: cargandoPermiso } = usePuedoPublicarPredicas();
  const { data: predica, isLoading: cargandoPredica } = usePredica(editingId ?? undefined);
  const { data: videos = [] } = useVideosCanal();
  const { data: padron = [] } = usePadronAsistencia(puedoPublicar);
  const registrar = useRegistrarReunionConPredica();
  const borrar = useBorrarPredica();

  const [pestana, setPestana] = useState<0 | 1>(0);
  const [fecha, setFecha] = useState(
    params.fecha && /^\d{4}-\d{2}-\d{2}$/.test(params.fecha) ? params.fecha : todayISO()
  );
  const [showPicker, setShowPicker] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [predicador, setPredicador] = useState("");
  const [cita, setCita] = useState("");
  const [resumen, setResumen] = useState("");
  const [videoId, setVideoId] = useState<string | null>(null);
  const [link, setLink] = useState("");
  // Una reunión nueva sale publicada: la idea es que a las 11 ya la vea todo
  // el mundo para tomar notas.
  const [publicada, setPublicada] = useState(true);
  // PDF guardado, el elegido y todavía sin subir, y si se quitó. Se sube recién
  // al guardar: elegir y cancelar no deja archivos en el bucket.
  const [pdfGuardado, setPdfGuardado] = useState<string | null>(null);
  const [pdfNuevo, setPdfNuevo] = useState<PdfLocal | null>(null);
  const [quitarPdf, setQuitarPdf] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  // miembro_id -> presente. Estar en el mapa = participar de la reunión.
  const [seleccion, setSeleccion] = useState<Record<string, boolean>>({});
  // Los errores se muestran junto al campo recién al intentar guardar.
  const [validar, setValidar] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  // Cargar los datos al editar, una sola vez: después manda lo que se escribe.
  const cargado = useRef(false);
  useEffect(() => {
    if (cargado.current || !editingId || !predica) return;
    cargado.current = true;
    setFecha(predica.fecha);
    setTitulo(predica.titulo);
    setPredicador(predica.predicador ?? "");
    setCita(predica.cita_biblica ?? "");
    setResumen(predica.resumen ?? "");
    setVideoId(predica.video_id);
    setPublicada(predica.publicada);
    setPdfGuardado(predica.pdf_path);
  }, [editingId, predica]);

  // Asistencia ya guardada para el día de la reunión (al editar, o si un admin
  // ya la había empezado). Se precarga una sola vez; desde ahí la lista del
  // formulario es la completa y al guardar reemplaza a la de la base.
  const fechaPrecarga = editingId ? predica?.fecha : fecha;
  const { data: asistenciaGuardada } = useAsistenciaDeReunion(
    puedoPublicar ? fechaPrecarga : undefined
  );
  // Fecha cuya asistencia se precargó (null = todavía ninguna).
  const [precargadaDe, setPrecargadaDe] = useState<string | null>(null);
  const asistenciaPrecargada = precargadaDe !== null;
  useEffect(() => {
    if (asistenciaPrecargada || !asistenciaGuardada || !fechaPrecarga) return;
    setPrecargadaDe(fechaPrecarga);
    setSeleccion((s) => ({
      ...Object.fromEntries(asistenciaGuardada.map((a) => [a.miembro_id, a.presente])),
      ...s,
    }));
  }, [asistenciaGuardada, asistenciaPrecargada, fechaPrecarga]);

  const elegidos = useMemo<PersonaOpcion[]>(
    () => padron.filter((m) => m.id in seleccion).map((m) => ({ id: m.id, nombre: nombreDe(m) })),
    [padron, seleccion]
  );
  const candidatos = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return [];
    return padron
      .filter((m) => !(m.id in seleccion) && nombreDe(m).toLowerCase().includes(texto))
      .slice(0, 8)
      .map((m): PersonaOpcion => ({ id: m.id, nombre: nombreDe(m) }));
  }, [padron, busqueda, seleccion]);
  const presentes = elegidos.filter((m) => seleccion[m.id]).length;

  if (cargandoPermiso || (editingId && cargandoPredica)) {
    return (
      <Screen>
        <Stack.Screen options={{ title: editingId ? "Editar reunión" : "Nueva reunión" }} />
        <View className="p-4 pt-6">
          <Skeleton width={90} height={11} />
          <Card className="mt-2">
            <Skeleton height={50} radius={12} />
            <Skeleton width={60} height={11} style={{ marginTop: 18 }} />
            <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
            <Skeleton width={80} height={11} style={{ marginTop: 18 }} />
            <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
          </Card>
        </View>
      </Screen>
    );
  }
  if (!puedoPublicar) {
    return (
      <Screen>
        <View className="p-4 pt-6">
          <EstadoVacio
            icono="lock-closed-outline"
            titulo="Solo para el equipo de medios"
            detalle="Las reuniones las cargan la administración y el equipo de medios."
            accion={{ texto: "Volver", ejecutar: () => router.back() }}
          />
        </View>
      </Screen>
    );
  }

  const linkInvalido = link.trim() !== "" && !idDeVideo(link);

  const pegarLink = (t: string) => {
    setLink(t);
    const id = idDeVideo(t);
    if (id) setVideoId(id);
  };

  const elegirVideo = (id: string, tituloVideo: string) => {
    setVideoId(id);
    setLink("");
    if (!titulo.trim()) setTitulo(tituloVideo);
  };

  const cambiarPdf = async () => {
    const pdf = await elegirPdf();
    if (!pdf) return;
    setPdfNuevo(pdf);
    setQuitarPdf(false);
  };

  const guardar = async () => {
    // Título vacío y link inválido se explican junto a su campo, en la
    // pestaña Prédica: se vuelve ahí en vez de abrir un diálogo.
    setValidar(true);
    if (!titulo.trim() || linkInvalido) {
      setPestana(0);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    let pdfPath = quitarPdf ? null : pdfGuardado;
    try {
      if (pdfNuevo) {
        setSubiendo(true);
        pdfPath = await subirPdfPredica(pdfNuevo);
      }
      await registrar.mutateAsync({
        id: editingId,
        fecha,
        titulo: titulo.trim(),
        predicador: predicador.trim() || null,
        cita_biblica: cita.trim() || null,
        resumen: estaVacio(resumen) ? null : resumen,
        video_id: videoId,
        pdf_path: pdfPath,
        publicada,
        asistencias: Object.entries(seleccion).map(([miembro_id, presente]) => ({ miembro_id, presente })),
        // La lista reemplaza a la guardada solo si es la que se precargó: en
        // un alta a la que se le cambió la fecha, la de ese otro día no se vio,
        // así que se suma sin borrar. Al editar, la asistencia se muda con la
        // fecha (la RPC), así que la lista precargada sigue siendo la completa.
        reemplazarAsistencia: asistenciaPrecargada && (!!editingId || precargadaDe === fecha),
      });
      if (pdfGuardado && pdfGuardado !== pdfPath) await borrarPdfPredica(pdfGuardado);
      confirmarGuardado(
        editingId ? "Cambios guardados" : publicada ? "Reunión publicada" : "Borrador guardado"
      );
      router.back();
    } catch (e: any) {
      // Si el guardado falló, el PDF recién subido queda huérfano: se limpia.
      if (pdfNuevo && pdfPath && pdfPath !== pdfGuardado) await borrarPdfPredica(pdfPath);
      Alert.alert("No se pudo guardar", e?.message ?? "Probá de nuevo.");
    } finally {
      setSubiendo(false);
    }
  };

  const confirmarBorrado = () => {
    if (!editingId) return;
    Alert.alert(
      "Borrar prédica",
      "Se borra la prédica, no la asistencia. Solo se puede si nadie tomó notas todavía; para ocultarla sin perder nada, despublicala.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Borrar",
          style: "destructive",
          onPress: async () => {
            try {
              await borrar.mutateAsync(editingId);
              await borrarPdfPredica(pdfGuardado);
              confirmarGuardado("Prédica borrada");
              router.replace("/contenido");
            } catch (e: any) {
              Alert.alert("No se pudo borrar", e?.message ?? "Probá de nuevo.");
            }
          },
        },
      ]
    );
  };

  const miniatura = videoId ? miniaturaDe(videoId) : null;
  const tienePdf = !!pdfNuevo || (!!pdfGuardado && !quitarPdf);
  const pestanas = [
    { titulo: "Prédica", extra: null as string | null },
    { titulo: "Participantes", extra: elegidos.length ? `${presentes}/${elegidos.length}` : null },
  ];

  return (
    <Screen>
      <Stack.Screen options={{ title: editingId ? "Editar reunión" : "Nueva reunión" }} />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "android" ? "padding" : undefined}>
        <View className="flex-row border-b border-black/10">
          {pestanas.map((t, i) => {
            const activa = pestana === i;
            return (
              <Pulsable
                key={t.titulo}
                tipo="boton"
                onPress={() => {
                  if (!activa) pulsoSeleccion();
                  setPestana(i as 0 | 1);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: activa }}
                className="flex-1 flex-row items-center justify-center gap-1.5 py-3"
                style={{ borderBottomWidth: 2, borderBottomColor: activa ? colors.tertiary : "transparent" }}
              >
                <Text
                  style={{ fontFamily: fonts.sansSemibold }}
                  className={`text-[15px] ${activa ? "text-navy" : "text-ink-muted"}`}
                >
                  {t.titulo}
                </Text>
                {t.extra ? (
                  <Text style={{ fontFamily: fonts.sansSemibold }} className="text-xs text-ink-variant">
                    {t.extra}
                  </Text>
                ) : null}
              </Pulsable>
            );
          })}
        </View>

        <ScrollView
          ref={scroll}
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          {pestana === 0 ? (
            <>
              <Seccion titulo="La prédica" primera />
              <Card>
              <Label className="mb-1.5">Fecha de la reunión</Label>
              <Pulsable
                tipo="boton"
                onPress={() => setShowPicker(true)}
                accessibilityRole="button"
                accessibilityLabel={`Fecha de la reunión: ${fechaLabel(fecha)}. Tocá para cambiarla.`}
                className="mb-4 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5"
              >
                <Body className="capitalize text-ink">{fechaLabel(fecha)}</Body>
                <Ionicons name="calendar-outline" size={18} color={colors.outline} />
              </Pulsable>
              {showPicker && (
                <DateTimePicker
                  value={fechaToDate(fecha)}
                  mode="date"
                  display={Platform.OS === "ios" ? "inline" : "default"}
                  onChange={(event, selected) => {
                    if (Platform.OS !== "ios") setShowPicker(false);
                    if (event.type === "set" && selected) setFecha(dateToFecha(selected));
                  }}
                />
              )}

              <Field
                label="Título"
                placeholder="Ej. La fe que persevera"
                value={titulo}
                onChangeText={setTitulo}
                maxLength={200}
                error={validar && !titulo.trim() ? "Poné el título de la prédica." : undefined}
              />
              <Field
                label="Predicador"
                icon="person-outline"
                placeholder="Ej. Pastor Juan"
                value={predicador}
                onChangeText={setPredicador}
                maxLength={120}
              />
              <Field
                label="Cita bíblica (opcional)"
                icon="book-outline"
                placeholder="Ej. Hebreos 11:1-6"
                value={cita}
                onChangeText={setCita}
                maxLength={200}
              />
              </Card>

              {/* ------------------------------- PDF ------------------------------- */}
              <Seccion titulo="Material" />
              <Card>
              <Label className="mb-1.5">Resumen en PDF (opcional)</Label>
              {tienePdf ? (
                <View className="mb-4 flex-row items-center gap-3 rounded-lg bg-surface-low px-3.5 py-3">
                  <Ionicons name="document-text-outline" size={22} color={colors.primary} />
                  <Body className="flex-1 text-ink" numberOfLines={1}>
                    {pdfNuevo ? pdfNuevo.name : "PDF cargado"}
                  </Body>
                  <Pulsable
                    tipo="boton"
                    onPress={() => {
                      setPdfNuevo(null);
                      setQuitarPdf(true);
                    }}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Quitar PDF"
                  >
                    <Ionicons name="close-circle" size={22} color={colors.onSurfaceVariant} />
                  </Pulsable>
                </View>
              ) : (
                <View className="mb-4 self-start">
                  <Button title="Elegir PDF" icon="attach-outline" variant="outline" size="sm" onPress={cambiarPdf} />
                </View>
              )}

              <RichTextEditor
                label="Resumen (opcional)"
                valor={resumen}
                onChange={setResumen}
                placeholder="Puntos principales, versículos, preguntas para la semana…"
                ayuda="Lo lee toda la iglesia en la app, al lado de sus notas."
              />
              </Card>

              {/* ------------------------------ Video ------------------------------ */}
              <Seccion titulo="Video de YouTube" />
              <Card>
              {videoId && miniatura ? (
                <View className="mb-3 flex-row items-center gap-3 rounded-lg bg-surface-low p-2.5">
                  <Image source={{ uri: miniatura }} style={{ width: 96, height: 54, borderRadius: 6 }} resizeMode="cover" />
                  <Body className="flex-1 text-ink">Video asociado</Body>
                  <Pulsable
                    tipo="boton"
                    onPress={() => setVideoId(null)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Quitar video"
                  >
                    <Ionicons name="close-circle" size={22} color={colors.onSurfaceVariant} />
                  </Pulsable>
                </View>
              ) : (
                <Muted className="mb-2">
                  Si todavía no está, guardá sin video: cuando tengan el link, editan la reunión y lo
                  agregan.
                </Muted>
              )}

              {videos.length > 0 && (
                <View className="mb-4 gap-2" accessibilityRole="radiogroup">
                  {videos.slice(0, 5).map((v) => {
                    const elegido = v.id === videoId;
                    return (
                      <Pulsable
                        key={v.id}
                        onPress={() => {
                          if (!elegido) pulsoSeleccion();
                          elegirVideo(v.id, v.titulo);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: elegido }}
                        accessibilityLabel={v.titulo}
                        className={`flex-row items-center gap-3 rounded-lg border p-2 ${
                          elegido ? "border-navy bg-surface" : "border-outline-variant"
                        }`}
                      >
                        <Image source={{ uri: v.miniatura }} style={{ width: 72, height: 40, borderRadius: 4 }} resizeMode="cover" />
                        <Body numberOfLines={2} className="flex-1 text-[13px]">
                          {v.titulo}
                        </Body>
                        {elegido && <Ionicons name="checkmark-circle" size={20} color={colors.primary} />}
                      </Pulsable>
                    );
                  })}
                </View>
              )}

              <Field
                label="O pegá el link"
                icon="logo-youtube"
                placeholder="https://youtu.be/…"
                value={link}
                onChangeText={pegarLink}
                autoCapitalize="none"
                autoCorrect={false}
                error={linkInvalido ? "No reconocemos ese link: pegá el de la prédica o elegila de la lista." : undefined}
              />
              </Card>

              <Seccion titulo="Publicación" />
              <Card className="pb-0">
              <SwitchField
                label="Publicada"
                description={
                  publicada
                    ? "La ve toda la iglesia: pueden abrir el PDF y tomar notas."
                    : "Borrador: solo la ven la administración y el equipo de medios."
                }
                value={publicada}
                onValueChange={setPublicada}
              />
              </Card>

              {editingId && (
                <View className="mt-6 border-t border-black/10 pt-5">
                  <Button title="Borrar prédica" variant="danger" onPress={confirmarBorrado} loading={borrar.isPending} />
                </View>
              )}
            </>
          ) : (
            <>
              <View className="mb-1.5 flex-row items-center justify-between px-1">
                <Label>Participantes</Label>
                {elegidos.length > 0 && (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ fontFamily: fonts.sansSemibold, fontSize: 13, color: colors.primary }}
                  >
                    {presentes} de {elegidos.length} presentes
                  </Text>
                )}
              </View>
              <Muted className="mb-2">
                La asistencia no se publica: la ven solo la administración y el equipo de medios.
              </Muted>

              <BuscadorPersonas
                busqueda={busqueda}
                onBusqueda={setBusqueda}
                candidatos={candidatos}
                onAgregar={(p) => {
                  setSeleccion((s) => ({ ...s, [p.id]: true }));
                  setBusqueda("");
                }}
              />

              <ListaPersonas
                personas={elegidos}
                vacio="Todavía no agregaste participantes. Buscalos arriba por nombre."
                marcado={(id) => !!seleccion[id]}
                onAlternar={(id) => setSeleccion((s) => ({ ...s, [id]: !s[id] }))}
                onQuitar={(p) =>
                  setSeleccion((s) => {
                    const { [p.id]: _fuera, ...resto } = s;
                    return resto;
                  })
                }
              />

              <Muted>
                Destildar deja a la persona registrada como ausente; la cruz la saca de la reunión.
              </Muted>
            </>
          )}
        </ScrollView>

        {/* Guardar queda fijo abajo: se llega desde cualquiera de las dos pestañas */}
        <View
          className="flex-row gap-3 border-t border-black/10 bg-cream px-4 pt-3"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          <View className="flex-1">
            <Button
              title={editingId ? "Guardar cambios" : "Guardar reunión"}
              onPress={guardar}
              loading={subiendo || registrar.isPending}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

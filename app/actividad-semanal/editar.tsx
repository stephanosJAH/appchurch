import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import { normalizarHora } from "../../lib/date";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, View } from "react-native";
import { RichTextEditor } from "../../components/RichTextEditor";
import { SelectorAlcance, useAlcancesAgenda } from "../../components/SelectorAlcance";
import { Body, Button, Card, Field, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { formatHora } from "../../lib/date";
import { useActividad, useDeleteActividad, useUpsertActividad } from "../../lib/queries/actividades";
import { estaVacio } from "../../lib/richText";
import { AdjuntoLocal, elegirAdjunto, moverAdjunto, subirAdjunto } from "../../lib/storage";
import { colors } from "../../lib/theme";
import { AdjuntoTipo, AudienciaAgenda, Modalidad } from "../../lib/types";

// Alta y edición de una actividad semanal. Fuera de `admin/` por lo mismo que
// app/actividad/editar.tsx: la usan el admin y los líderes de ministerio
// (0044). Borrar es solo del admin (`act_delete`); el líder la da de baja
// destildando "Actividad activa".
//
// Parámetros: `id` (editar) o `ministerioId` (alta apuntada a ese ministerio).

const MODALIDADES: Modalidad[] = ["presencial", "virtual", "ambos"];
// Etiquetas cortas para el selector de días, en orden lunes→domingo.
const DIAS_ORDEN: { idx: number; label: string }[] = [
  { idx: 1, label: "Lun" },
  { idx: 2, label: "Mar" },
  { idx: 3, label: "Mié" },
  { idx: 4, label: "Jue" },
  { idx: 5, label: "Vie" },
  { idx: 6, label: "Sáb" },
  { idx: 0, label: "Dom" },
];

export default function EditarActividad() {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { id, ministerioId } = useLocalSearchParams<{ id?: string; ministerioId?: string }>();
  const editId = id ? String(id) : null;
  const { data: actividad, isLoading } = useActividad(editId ?? "");
  const { opciones, puedePublicar, isLoading: cargandoAlcances } = useAlcancesAgenda();
  const upsert = useUpsertActividad();
  const del = useDeleteActividad();

  const [alcance, setAlcance] = useState<string | null>(null);
  const [audiencia, setAudiencia] = useState<AudienciaAgenda>("iglesia");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [dias, setDias] = useState<number[]>([]);
  const [horaInicio, setHoraInicio] = useState("20:00");
  const [horaFin, setHoraFin] = useState("21:30");
  const [ubicacion, setUbicacion] = useState("");
  const [modalidad, setModalidad] = useState<Modalidad>("presencial");
  const [enlaceVirtual, setEnlaceVirtual] = useState("");
  const [activa, setActiva] = useState(true);
  const [adjuntoUrl, setAdjuntoUrl] = useState<string | null>(null);
  const [adjuntoTipo, setAdjuntoTipo] = useState<AdjuntoTipo | null>(null);
  const [adjuntoLocal, setAdjuntoLocal] = useState<AdjuntoLocal | null>(null);
  const [subiendo, setSubiendo] = useState(false);

  // Se carga una sola vez: un refetch en segundo plano no pisa lo que se está
  // escribiendo.
  const cargado = useRef(false);
  useEffect(() => {
    if (cargado.current) return;
    if (editId) {
      if (!actividad) return;
      cargado.current = true;
      setAlcance(actividad.ministerio_id);
      setAudiencia(actividad.audiencia);
      setTitulo(actividad.titulo);
      setDescripcion(actividad.descripcion ?? "");
      setDias(actividad.dias_semana);
      setHoraInicio(formatHora(actividad.hora_inicio));
      setHoraFin(formatHora(actividad.hora_fin) || "");
      setUbicacion(actividad.ubicacion ?? "");
      setModalidad(actividad.modalidad);
      setEnlaceVirtual(actividad.enlace_virtual ?? "");
      setActiva(actividad.activa);
      setAdjuntoUrl(actividad.adjunto_url);
      setAdjuntoTipo(actividad.adjunto_tipo);
    } else {
      if (cargandoAlcances || !opciones.length) return;
      cargado.current = true;
      const pedido = ministerioId ? String(ministerioId) : null;
      setAlcance(opciones.some((o) => o.id === pedido) ? pedido : opciones[0].id);
    }
  }, [editId, actividad, cargandoAlcances, opciones, ministerioId]);

  const toggleDia = (idx: number) =>
    setDias((prev) => (prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]));

  const onElegirAdjunto = async () => {
    try {
      const file = await elegirAdjunto();
      if (file) setAdjuntoLocal(file);
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo abrir el selector.");
    }
  };

  const quitarAdjunto = () => {
    setAdjuntoLocal(null);
    setAdjuntoUrl(null);
    setAdjuntoTipo(null);
  };

  const [validar, setValidar] = useState(false);
  const hi = normalizarHora(horaInicio);
  const hf = normalizarHora(horaFin);

  const guardar = async () => {
    setValidar(true);
    if (!titulo.trim() || !dias.length || !hi || (horaFin.trim() && !hf)) return;
    try {
      let url = adjuntoUrl;
      let tAdj = adjuntoTipo;
      if (adjuntoLocal) {
        setSubiendo(true);
        const up = await subirAdjunto(adjuntoLocal, alcance);
        url = up.url;
        tAdj = up.tipo;
        setSubiendo(false);
      } else if (url && editId && alcance !== actividad?.ministerio_id) {
        // Cambió de ministerio (0045): el flyer guardado tiene que pasar a la
        // carpeta del alcance nuevo, o la base rechaza el cambio.
        setSubiendo(true);
        url = await moverAdjunto(url, tAdj ?? "imagen", alcance);
        setSubiendo(false);
      }
      await upsert.mutateAsync({
        ...(editId ? { id: editId } : {}),
        // Va siempre, también al editar: puede haber cambiado (0045).
        ministerio_id: alcance,
        audiencia: alcance ? audiencia : "iglesia",
        titulo: titulo.trim(),
        // Solo marcas sueltas o espacios no son una descripción: va null.
        descripcion: estaVacio(descripcion) ? null : descripcion.trim(),
        dias_semana: dias,
        hora_inicio: hi,
        hora_fin: hf,
        ubicacion: ubicacion.trim() || null,
        modalidad,
        enlace_virtual: modalidad === "presencial" ? null : enlaceVirtual.trim() || null,
        activa,
        adjunto_url: url,
        adjunto_tipo: tAdj,
      });
      confirmarGuardado("Cambios guardados");
      router.back();
    } catch (e: any) {
      setSubiendo(false);
      Alert.alert("Error", e.message ?? "No se pudo guardar la actividad.");
    }
  };

  const eliminar = () => {
    if (!editId) return;
    Alert.alert("Eliminar", "¿Eliminar esta actividad? Esta acción no se puede deshacer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          del.mutate(editId, {
            onSuccess: () => { confirmarGuardado("Actividad eliminada"); router.back(); },
            onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar la actividad."),
          }),
      },
    ]);
  };

  const tituloPantalla = editId ? "Editar actividad" : "Nueva actividad semanal";

  if ((editId && isLoading) || cargandoAlcances) {
    return (
      <Screen className="items-center justify-center">
        <Stack.Screen options={{ title: tituloPantalla }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </Screen>
    );
  }

  if (!puedePublicar || (editId && !actividad)) {
    return (
      <Screen className="items-center justify-center p-8">
        <Stack.Screen options={{ title: tituloPantalla }} />
        <Muted className="text-center">
          {editId && !actividad
            ? "No se encontró la actividad."
            : "Las actividades las publican la administración y los líderes de cada ministerio."}
        </Muted>
      </Screen>
    );
  }

  // Desde el detalle de un ministerio el alcance ya viene dado: no se elige.
  // Desde Actividades y eventos (sin `ministerioId`) sí, con el select.
  const desdeMinisterio =
    !editId && !!ministerioId && opciones.some((o) => o.id === String(ministerioId));
  const tieneAdjunto = !!adjuntoLocal || !!adjuntoUrl;
  const adjuntoEsImagen = adjuntoLocal ? adjuntoLocal.tipo === "imagen" : adjuntoTipo === "imagen";
  const previewUri = adjuntoLocal?.uri ?? adjuntoUrl ?? undefined;

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingBottom: 32 }}>
      <Stack.Screen options={{ title: tituloPantalla }} />
      <Card>
        <SelectorAlcance
          opciones={opciones}
          alcance={alcance}
          onAlcance={setAlcance}
          audiencia={audiencia}
          onAudiencia={setAudiencia}
          // Después del alta el ministerio lo cambia solo el admin (0045).
          fijo={desdeMinisterio || (!!editId && !isAdmin)}
          nombreActual={
            editId && actividad?.ministerio_id === alcance ? actividad?.ministerio?.nombre : undefined
          }
          motivoFijo={
            editId
              ? "Solo la administración puede cambiar el ministerio después de publicar."
              : "Se publica en este ministerio porque lo estás creando desde ahí."
          }
        />

        <Field label="Título" value={titulo} error={validar && !titulo.trim() ? "Ingresá un título." : undefined} onChangeText={setTitulo} />
        <RichTextEditor
          label="Descripción"
          valor={descripcion}
          onChange={setDescripcion}
          ayuda="Usá la barra para dar formato. Tocá «Vista previa» para ver cómo queda publicado."
        />

        <Label className="mb-1.5">Días de la semana</Label>
        {validar && !dias.length && <Muted className="mb-2 text-danger">Elegí al menos un día.</Muted>}
        <View className="mb-4 flex-row flex-wrap gap-2">
          {DIAS_ORDEN.map((d) => {
            const on = dias.includes(d.idx);
            return (
              <Pressable
                key={d.idx}
                onPress={() => toggleDia(d.idx)}
                style={on ? { backgroundColor: colors.primary, borderColor: colors.primary } : undefined}
                className={`rounded-full border px-3.5 py-2 active:opacity-70 ${
                  on ? "" : "border-black/15 bg-surface"
                }`}
              >
                <Body className={on ? "text-white" : "text-ink-variant"}>{d.label}</Body>
              </Pressable>
            );
          })}
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Hora inicio" value={horaInicio} error={validar && !hi ? "Usá una hora válida como 19:00." : undefined} onChangeText={setHoraInicio} placeholder="20:00" autoCapitalize="none" keyboardType="numbers-and-punctuation" />
          </View>
          <View className="flex-1">
            <Field label="Hora fin" value={horaFin} error={validar && horaFin.trim() && !hf ? "Usá una hora válida como 21:00." : undefined} onChangeText={setHoraFin} placeholder="21:30" autoCapitalize="none" keyboardType="numbers-and-punctuation" />
          </View>
        </View>

        <Label className="mb-1.5">Modalidad</Label>
        <View className="mb-4 flex-row gap-2">
          {MODALIDADES.map((m) => (
            <View key={m} className="flex-1">
              <Button title={m} variant={modalidad === m ? "primary" : "outline"} size="sm" onPress={() => setModalidad(m)} />
            </View>
          ))}
        </View>

        <SeccionDesplegable abierta={modalidad !== "presencial"}>
          <Field label="Enlace virtual" value={enlaceVirtual} onChangeText={setEnlaceVirtual} placeholder="https://…" autoCapitalize="none" keyboardType="url" />
        </SeccionDesplegable>

        <Field label="Ubicación" value={ubicacion} onChangeText={setUbicacion} />

        {editId ? (
          <Pressable
            onPress={() => setActiva((v) => !v)}
            className="mb-4 flex-row items-center gap-2.5 active:opacity-70"
          >
            <View
              className={`h-6 w-6 items-center justify-center rounded border ${
                activa ? "border-navy bg-navy" : "border-black/25 bg-surface"
              }`}
            >
              {activa ? <Ionicons name="checkmark" size={15} color="#fff" /> : null}
            </View>
            <Body className="text-ink">Actividad activa (visible en el feed y el calendario)</Body>
          </Pressable>
        ) : null}

        {/* Adjunto: flyer/imagen o PDF */}
        <Label className="mb-1.5">Flyer / adjunto</Label>
        {tieneAdjunto ? (
          <View className="mb-4 flex-row items-center gap-3 rounded-lg border border-black/10 bg-surface p-3">
            {adjuntoEsImagen && previewUri ? (
              <Image source={{ uri: previewUri }} style={{ width: 48, height: 48, borderRadius: 8 }} />
            ) : (
              <View className="h-12 w-12 items-center justify-center rounded-lg bg-surface-mid">
                <Ionicons name="document-text-outline" size={22} color={colors.primaryContainer} />
              </View>
            )}
            <View className="flex-1">
              <Body className="text-ink" numberOfLines={1}>
                {adjuntoLocal?.name ?? (adjuntoEsImagen ? "Imagen adjunta" : "PDF adjunto")}
              </Body>
              <Muted>{adjuntoLocal ? "Nuevo · sin subir" : "Guardado"}</Muted>
            </View>
            <Pressable onPress={quitarAdjunto} hitSlop={10} className="active:opacity-60">
              <Ionicons name="close-circle" size={24} color={colors.outline} />
            </Pressable>
          </View>
        ) : (
          <View className="mb-4">
            <Button title="Adjuntar flyer o PDF" variant="outline" size="sm" onPress={onElegirAdjunto} />
          </View>
        )}

        <Button
          title={editId ? "Guardar cambios" : "Publicar"}
          onPress={guardar}
          loading={upsert.isPending || subiendo}
        />
        {editId && isAdmin ? (
          <View className="mt-3">
            <Button title="Eliminar actividad" variant="danger" onPress={eliminar} loading={del.isPending} />
          </View>
        ) : null}
      </Card>
    </KeyboardScrollView>
  );
}

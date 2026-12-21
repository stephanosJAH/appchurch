import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import { normalizarHora } from "../../lib/date";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Platform, Pressable, View } from "react-native";
import { RichTextEditor } from "../../components/RichTextEditor";
import { SelectorAlcance, useAlcancesAgenda } from "../../components/SelectorAlcance";
import { Body, Button, Card, Field, KeyboardScrollView, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { dateToFecha, fechaLabel, fechaToDate } from "../../lib/date";
import { useDeleteEvento, useEvento, useUpsertEvento } from "../../lib/queries/eventos";
import { estaVacio } from "../../lib/richText";
import { AdjuntoLocal, elegirAdjunto, moverAdjunto, subirAdjunto } from "../../lib/storage";
import { colors } from "../../lib/theme";
import { AdjuntoTipo, AudienciaAgenda, TipoEvento } from "../../lib/types";

// Alta y edición de un evento (único, con fecha). Fuera de `admin/` a
// propósito: lo usan el admin y los líderes de ministerio, que pueden ser
// `miembro` y no entran a `admin/` (0044). Qué alcance se ofrece lo decide
// `useAlcancesAgenda`; quién puede guardar, la RLS.
//
// Parámetros: `id` (editar) o `ministerioId` (alta apuntada a ese ministerio,
// desde su detalle).

const TIPOS: TipoEvento[] = ["general", "discipulado", "otro"];

function toISO(fecha: string, hora: string): string {
  return new Date(`${fecha}T${hora}:00`).toISOString();
}

function isoToFecha(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function isoToHora(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function EditarEvento() {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { id, ministerioId } = useLocalSearchParams<{ id?: string; ministerioId?: string }>();
  const editId = id ? String(id) : null;
  const { data: evento, isLoading } = useEvento(editId ?? "");
  const { opciones, puedePublicar, isLoading: cargandoAlcances } = useAlcancesAgenda();
  const upsert = useUpsertEvento();
  const del = useDeleteEvento();

  const [alcance, setAlcance] = useState<string | null>(null);
  const [audiencia, setAudiencia] = useState<AudienciaAgenda>("iglesia");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [tipo, setTipo] = useState<TipoEvento>("general");
  const [fecha, setFecha] = useState("");
  const [showPicker, setShowPicker] = useState(false);
  const [variosDias, setVariosDias] = useState(false);
  const [fechaFin, setFechaFin] = useState("");
  const [showPickerFin, setShowPickerFin] = useState(false);
  const [horaInicio, setHoraInicio] = useState("19:00");
  const [horaFin, setHoraFin] = useState("21:00");
  const [ubicacion, setUbicacion] = useState("");
  // Adjunto: existente (remoto) y/o uno nuevo elegido localmente.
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
      if (!evento) return;
      cargado.current = true;
      setAlcance(evento.ministerio_id);
      setAudiencia(evento.audiencia);
      setTitulo(evento.titulo);
      setDescripcion(evento.descripcion ?? "");
      setTipo(evento.tipo);
      const inicioFecha = isoToFecha(evento.fecha_inicio);
      const finFecha = isoToFecha(evento.fecha_fin);
      setFecha(inicioFecha);
      setVariosDias(finFecha !== inicioFecha);
      setFechaFin(finFecha);
      setHoraInicio(isoToHora(evento.fecha_inicio));
      setHoraFin(isoToHora(evento.fecha_fin));
      setUbicacion(evento.ubicacion ?? "");
      setAdjuntoUrl(evento.adjunto_url);
      setAdjuntoTipo(evento.adjunto_tipo);
    } else {
      if (cargandoAlcances || !opciones.length) return;
      cargado.current = true;
      const pedido = ministerioId ? String(ministerioId) : null;
      setAlcance(opciones.some((o) => o.id === pedido) ? pedido : opciones[0].id);
    }
  }, [editId, evento, cargandoAlcances, opciones, ministerioId]);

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
  const finFecha = variosDias ? fechaFin : fecha;
  const faltaFecha = !/^\d{4}-\d{2}-\d{2}$/.test(fecha);
  const errorFin = !/^\d{4}-\d{2}-\d{2}$/.test(finFecha)
    ? "Elegí la fecha de fin."
    : finFecha < fecha ? "La fecha de fin debe ser igual o posterior al inicio." : undefined;

  const guardar = async () => {
    setValidar(true);
    if (!titulo.trim() || faltaFecha || errorFin || !hi || !hf) return;
    try {
      let url = adjuntoUrl;
      let tAdj = adjuntoTipo;
      if (adjuntoLocal) {
        setSubiendo(true);
        const up = await subirAdjunto(adjuntoLocal, alcance);
        url = up.url;
        tAdj = up.tipo;
        setSubiendo(false);
      } else if (url && editId && alcance !== evento?.ministerio_id) {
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
        tipo,
        discipulado_id: null,
        fecha_inicio: toISO(fecha, hi),
        fecha_fin: toISO(finFecha, hf),
        ubicacion: ubicacion.trim() || null,
        adjunto_url: url,
        adjunto_tipo: tAdj,
      });
      confirmarGuardado("Cambios guardados");
      router.back();
    } catch (e: any) {
      setSubiendo(false);
      Alert.alert("Error", e.message ?? "No se pudo guardar el evento.");
    }
  };

  const eliminar = () => {
    if (!editId) return;
    Alert.alert("Eliminar", "¿Eliminar este evento? Esta acción no se puede deshacer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          del.mutate(editId, {
            onSuccess: () => { confirmarGuardado("Evento eliminado"); router.back(); },
            onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar el evento."),
          }),
      },
    ]);
  };

  const tituloPantalla = editId ? "Editar evento" : "Nuevo evento";

  if ((editId && isLoading) || cargandoAlcances) {
    return (
      <Screen className="items-center justify-center">
        <Stack.Screen options={{ title: tituloPantalla }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </Screen>
    );
  }

  if (!puedePublicar || (editId && !evento)) {
    return (
      <Screen className="items-center justify-center p-8">
        <Stack.Screen options={{ title: tituloPantalla }} />
        <Muted className="text-center">
          {editId && !evento
            ? "No se encontró el evento."
            : "Los eventos los publican la administración y los líderes de cada ministerio."}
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
            editId && evento?.ministerio_id === alcance ? evento?.ministerio?.nombre : undefined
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

        {/* El tipo es de los eventos de la iglesia; en los de un ministerio la
            etiqueta es el ministerio. */}
        {!alcance ? (
          <>
            <Label className="mb-1.5">Tipo</Label>
            <View className="mb-4 flex-row gap-2">
              {TIPOS.map((t) => (
                <View key={t} className="flex-1">
                  <Button title={t} variant={tipo === t ? "primary" : "outline"} size="sm" onPress={() => setTipo(t)} />
                </View>
              ))}
            </View>
          </>
        ) : null}

        <Label className="mb-1.5">{variosDias ? "Fecha de inicio" : "Fecha"}</Label>
        <Pressable
          onPress={() => setShowPicker(true)}
          className="mb-3 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5 active:opacity-70"
        >
          <Body className={fecha ? "text-ink capitalize" : "text-outline"}>{fechaLabel(fecha)}</Body>
          <Ionicons name="calendar-outline" size={18} color={colors.outline} />
        </Pressable>
        {validar && faltaFecha && <Muted className="mb-2 text-danger">Elegí una fecha.</Muted>}
        {showPicker && (
          <DateTimePicker
            value={fechaToDate(fecha)}
            mode="date"
            display={Platform.OS === "ios" ? "inline" : "default"}
            onChange={(event, selected) => {
              // Android cierra el diálogo con cada acción; iOS queda inline.
              if (Platform.OS !== "ios") setShowPicker(false);
              if (event.type === "set" && selected) {
                const nueva = dateToFecha(selected);
                setFecha(nueva);
                // Si el fin queda antes del nuevo inicio, lo corremos junto.
                if (fechaFin && fechaFin < nueva) setFechaFin(nueva);
              }
            }}
          />
        )}

        <Pressable
          onPress={() => {
            const next = !variosDias;
            setVariosDias(next);
            if (next && !fechaFin) setFechaFin(fecha);
          }}
          className="mb-4 flex-row items-center gap-2 active:opacity-70"
        >
          <Ionicons
            name={variosDias ? "checkbox" : "square-outline"}
            size={20}
            color={variosDias ? colors.primary : colors.outline}
          />
          <Body className="text-ink">Termina otro día (ej. campamento)</Body>
        </Pressable>

        <SeccionDesplegable abierta={variosDias}>
            <Label className="mb-1.5">Fecha de fin</Label>
            <Pressable
              onPress={() => setShowPickerFin(true)}
              className="mb-4 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5 active:opacity-70"
            >
              <Body className={fechaFin ? "text-ink capitalize" : "text-outline"}>{fechaLabel(fechaFin)}</Body>
              <Ionicons name="calendar-outline" size={18} color={colors.outline} />
            </Pressable>
            {showPickerFin && (
              <DateTimePicker
                value={fechaToDate(fechaFin || fecha)}
                mode="date"
                minimumDate={fechaToDate(fecha)}
                display={Platform.OS === "ios" ? "inline" : "default"}
                onChange={(event, selected) => {
                  if (Platform.OS !== "ios") setShowPickerFin(false);
                  if (event.type === "set" && selected) setFechaFin(dateToFecha(selected));
                }}
              />
            )}
            {validar && errorFin && <Muted className="mb-2 text-danger">{errorFin}</Muted>}
        </SeccionDesplegable>
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="Hora inicio" value={horaInicio} error={validar && !hi ? "Usá una hora válida como 19:00." : undefined} onChangeText={setHoraInicio} placeholder="19:00" autoCapitalize="none" />
          </View>
          <View className="flex-1">
            <Field label="Hora fin" value={horaFin} error={validar && !hf ? "Usá una hora válida como 21:00." : undefined} onChangeText={setHoraFin} placeholder="21:00" autoCapitalize="none" />
          </View>
        </View>
        <Field label="Ubicación" value={ubicacion} onChangeText={setUbicacion} />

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
        {editId ? (
          <View className="mt-3">
            <Button title="Eliminar evento" variant="danger" onPress={eliminar} loading={del.isPending} />
          </View>
        ) : null}
      </Card>
    </KeyboardScrollView>
  );
}

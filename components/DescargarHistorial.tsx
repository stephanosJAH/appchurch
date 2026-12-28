import { requireOptionalNativeModule } from "expo";
import { Asset } from "expo-asset";
import { Directory, File, Paths } from "expo-file-system";
import { useNavigation } from "expo-router";
import { useRef, useState } from "react";
import { Platform } from "react-native";
import { formatHora } from "../lib/date";
import { useDiscipulado } from "../lib/queries/discipulados";
import { nombreDePerfil } from "../lib/queries/profiles";
import { useReunionesConAsistencia, type ReunionConAsistencia } from "../lib/queries/reuniones";
import { supabase } from "../lib/supabase";
import { DIAS_SEMANA, MODALIDAD_LABEL } from "../lib/types";
import { Button, Muted } from "./ui";

// El padrón actual puede omitir a quienes salieron del grupo. La misma RPC
// que usa el detalle permite recuperar sus nombres sin consultar sus fichas.
async function nombresHistoricos(reuniones: ReunionConAsistencia[]) {
  const nombres = new Map<string, string>();
  for (const r of reuniones) {
    const presentes = r.asistencias.filter(a => a.presente);
    if (presentes.every(a => nombres.has(a.miembro_id))) continue;
    const { data, error } = await supabase.rpc("asistentes_de_reunion", { p_reunion: r.id });
    if (error) throw error;
    for (const m of data) {
      nombres.set(m.miembro_id, [m.nombre, m.apellido].filter(Boolean).join(" ") || "Sin nombre");
    }
    if (presentes.some(a => !nombres.has(a.miembro_id))) throw new Error("Asistencia incompleta");
  }
  return nombres;
}

// expo-sharing es nativo y no viene en los builds 1.4.0: importarlo arriba
// haría crashear un update OTA al arrancar. Se carga recién al compartir, y
// en iOS el botón se oculta si el build no trae el módulo.
const puedeCompartir = Platform.OS !== "ios" || requireOptionalNativeModule("ExpoSharing") != null;

async function leerPlantilla() {
  const asset = Asset.fromModule(require("../assets/ficha-discipulado.pdf"));
  if (Platform.OS === "web") {
    const res = await fetch(asset.uri);
    if (!res.ok) throw new Error("Plantilla no disponible");
    return new Uint8Array(await res.arrayBuffer());
  }
  await asset.downloadAsync();
  return new File(asset.localUri!).bytes();
}

async function guardar(bytes: Uint8Array, nombre: string) {
  if (Platform.OS === "web") {
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 30000);
  } else if (Platform.OS === "android") {
    const carpeta = await Directory.pickDirectoryAsync();
    const archivo = carpeta.createFile(nombre, "application/pdf");
    await archivo.write(bytes);
    return "PDF guardado en la carpeta elegida.";
  } else {
    const archivo = new File(Paths.cache, nombre);
    await archivo.write(bytes);
    try {
      const { shareAsync } = await import("expo-sharing");
      await shareAsync(archivo.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
    } finally {
      if (archivo.exists) await archivo.delete();
    }
  }
}

export function DescargarHistorial({ id }: { id: string }) {
  const navigation = useNavigation();
  const grupo = useDiscipulado(id);
  const historial = useReunionesConAsistencia(id);
  const ocupado = useRef(false);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState("");

  async function descargar() {
    if (ocupado.current) return;
    ocupado.current = true;
    setCargando(true);
    setAviso("");
    try {
      const [{ data: d }, { data: reuniones }, plantilla, { generarFichas }] = await Promise.all([
        grupo.refetch({ throwOnError: true }),
        historial.refetch({ throwOnError: true }),
        leerPlantilla(),
        import("../lib/fichasPdf"),
      ]);
      if (!d || !reuniones?.length) throw new Error("Historial no disponible");
      const nombres = await nombresHistoricos(reuniones);
      const nombre = d.nombre || "Discipulado";
      const bytes = await generarFichas(plantilla, {
        nombre,
        lider: nombreDePerfil(d.discipulador) ?? "",
        horario: [DIAS_SEMANA[d.dia_semana], formatHora(d.hora_inicio),
          d.modalidad === "virtual" ? "Virtual" : d.ubicacion || MODALIDAD_LABEL[d.modalidad]].join(", "),
      }, reuniones, nombres);
      if (!navigation.isFocused()) return;
      const archivo = "Fichas-" + nombre.replace(/[^a-zA-Z0-9áéíóúñüÁÉÍÓÚÑÜ]+/g, "-").slice(0, 64);
      setAviso(await guardar(bytes, archivo + ".pdf") ?? "");
    } catch (e) {
      if ((e as { code?: string })?.code !== "ERR_PICKER_CANCELLED") {
        setAviso("No se pudo guardar el PDF. Revisá tu conexión y los permisos de la carpeta y volvé a intentar.");
      }
    } finally {
      ocupado.current = false;
      setCargando(false);
    }
  }

  if (!puedeCompartir) return null;

  return (
    <>
      <Button title={cargando ? "Preparando PDF…" : "Descargar historial en PDF"}
        icon="download-outline" variant="outline" loading={cargando} onPress={descargar} />
      {aviso ? <Muted accessibilityLiveRegion="polite">{aviso}</Muted> : null}
    </>
  );
}

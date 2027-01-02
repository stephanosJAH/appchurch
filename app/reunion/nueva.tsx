import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { MarcaAsistencia } from "../../components/MarcaAsistencia";
import Motion, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { EstadoVacio } from "../../components/EstadoVacio";
import { Pulsable, pulsoSeleccion } from "../../components/Movimiento";
import { confirmarGuardado } from "../../components/Confirmacion";
import {
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RichTextEditor } from "../../components/RichTextEditor";
import { Body, Button, Card, Field, Label, Muted, Screen, Skeleton } from "../../components/ui";
import { dateToFecha, fechaLabel, fechaToDate, formatMoneda, todayISO } from "../../lib/date";
import { estaVacio } from "../../lib/richText";
import { colors, fonts } from "../../lib/theme";
import { AsistenciaInput, Modalidad } from "../../lib/types";
import { useDiscipulado } from "../../lib/queries/discipulados";
import {
  useIntegrantesMinisterio,
  useMinisterio,
  useRegistrarReunionMinisterio,
  useReunionMinisterio,
  useReunionesMinisterio,
} from "../../lib/queries/ministerios";
import { useParticipaciones } from "../../lib/queries/participaciones";
import { useRegistrarReunion, useReunion, useReuniones } from "../../lib/queries/reuniones";

const MODALIDADES: Modalidad[] = ["presencial", "virtual", "ambos"];
// Modalidades posibles por miembro (asistió presencial u online).
type ModalidadMiembro = "presencial" | "virtual";

// Una fila de la lista de asistencia. `enGrupo` es false para quien quedó
// registrado en la reunión pero ya no participa del grupo/ministerio.
type FilaAsistencia = {
  miembro_id: string;
  nombre: string;
  apellido: string | null;
  enGrupo: boolean;
  // Dado de baja de la iglesia (miembros.activo = false): sigue en el roster a
  // propósito (0022), pero se marca. Hoy solo lo trae el roster de ministerio.
  bajaIglesia?: boolean;
};

type Origen = "discipulado" | "ministerio";

type FiltroAsistencia = "todos" | "presentes" | "ausentes";
const FILTROS: { valor: FiltroAsistencia; titulo: string }[] = [
  { valor: "todos", titulo: "Todos" },
  { valor: "presentes", titulo: "Presentes" },
  { valor: "ausentes", titulo: "Ausentes" },
];

// Para buscar sin que importen mayúsculas ni tildes ("jose" encuentra "José").
const sinTildes = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Formulario de reunión, compartido por los dos orígenes.
//
// La contabilidad está separada en la base — `reuniones` para discipulados,
// `reuniones_ministerio` para ministerios, cada una con su tabla de asistencias
// y su RPC transaccional (decisión de producto, ver 0025). La UI, en cambio, NO
// se duplica: son los mismos campos, así que esta pantalla se comparte y
// ramifica por el parámetro `origen`; lo único que cambia es de dónde sale el
// roster y qué hook de mutación se llama.
//
// Params:
//   * alta       — `origen=discipulado&discipuladoId=…` (el default histórico)
//                  o `origen=ministerio&ministerioId=…`
//   * edición    — `reunionId=…` + `origen`. El grupo/ministerio lo manda la
//                  reunión guardada, no la navegación (ver 0023/0025).
export default function NuevaReunion() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    origen?: string;
    discipuladoId?: string;
    ministerioId?: string;
    reunionId?: string;
  }>();
  const origen: Origen = params.origen === "ministerio" ? "ministerio" : "discipulado";
  const esMinisterio = origen === "ministerio";
  const editandoId = params.reunionId ? String(params.reunionId) : null;

  /* ---------- Datos de la reunión que se edita (uno u otro origen) ---------- */
  const reunionDisc = useReunion(!esMinisterio && editandoId ? editandoId : "");
  const reunionMin = useReunionMinisterio(esMinisterio && editandoId ? editandoId : "");
  const cargandoReunion = esMinisterio ? reunionMin.isLoading : reunionDisc.isLoading;
  const reunion = esMinisterio ? reunionMin.data : reunionDisc.data;

  // Al editar, el dueño de la reunión lo manda la reunión guardada.
  const grupoId = esMinisterio
    ? editandoId
      ? reunionMin.data?.ministerio_id ?? ""
      : String(params.ministerioId ?? "")
    : editandoId
      ? reunionDisc.data?.discipulado_id ?? ""
      : String(params.discipuladoId ?? "");

  /* ---------- Roster ---------- */
  // Discipulado: `participaciones` embebe al miembro (la RLS deja al líder leer
  // su gente). Ministerio: va por RPC, porque un líder de ministerio puede ser
  // `miembro` y la RLS de `miembros` no le deja leer el padrón (0024).
  const participaciones = useParticipaciones(!esMinisterio ? grupoId : "");
  const integrantes = useIntegrantesMinisterio(grupoId, esMinisterio);
  const { data: discipulado } = useDiscipulado(!esMinisterio ? grupoId : "");
  const { data: ministerio } = useMinisterio(esMinisterio ? grupoId : "");

  /* ---------- Fechas ya ocupadas ---------- */
  // Una reunión por día y por dueño. En el alta, el backend hace upsert por
  // (dueño, fecha): guardar sobre una fecha ocupada REEMPLAZA tema, ofrenda y
  // notas de la que estaba con lo que haya en este formulario —que arranca
  // vacío—, así que se puede borrar una ofrenda ya cargada sin notarlo. Por eso
  // no se deja guardar: se ofrece abrir esa reunión en modo edición. Al editar,
  // mover la fecha a una ocupada lo rechaza el backend; acá se avisa antes.
  const reunionesDisc = useReuniones(!esMinisterio ? grupoId : "");
  const reunionesMin = useReunionesMinisterio(grupoId, esMinisterio);
  const fechasOcupadas = useMemo(() => {
    const fuente = esMinisterio ? reunionesMin.data ?? [] : reunionesDisc.data ?? [];
    return new Map(fuente.filter((r) => r.id !== editandoId).map((r) => [r.fecha, r.id]));
  }, [esMinisterio, reunionesMin.data, reunionesDisc.data, editandoId]);

  const registrarDisc = useRegistrarReunion();
  const registrarMin = useRegistrarReunionMinisterio();
  const guardando = esMinisterio ? registrarMin.isPending : registrarDisc.isPending;


  const [fecha, setFecha] = useState(todayISO());
  const [showPicker, setShowPicker] = useState(false);
  const [tema, setTema] = useState("");
  const [modalidad, setModalidad] = useState<Modalidad>("presencial");
  // La ofrenda se carga separada (0036): lo que entró en mano y lo que entró
  // por transferencia. El total es la suma y lo calcula el backend.
  const [ofrendaPresencial, setOfrendaPresencial] = useState("");
  const [ofrendaVirtual, setOfrendaVirtual] = useState("");
  // Reunión cargada antes del desglose: solo tiene total. Se lo pone en una de
  // las dos casillas para no perderlo, pero se avisa que hay que revisarlo.
  const [sinDesglose, setSinDesglose] = useState(false);
  const [notas, setNotas] = useState("");
  // Junior (0063): lo que ven los maestros va aparte de las notas internas.
  const [contenido, setContenido] = useState("");
  const conZonas = esMinisterio && ministerio?.tiene_zonas === true;
  const [presentes, setPresentes] = useState<Record<string, boolean>>({});
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroAsistencia>("todos");
  // Si el usuario tocó algún dato (fuera de la fecha, que se compara aparte):
  // salir sin guardar pide confirmación. Marcar la asistencia de un grupo
  // grande lleva su rato y un "atrás" sin querer lo perdía entero.
  const [tocado, setTocado] = useState(false);
  const [fechaInicial, setFechaInicial] = useState(todayISO());

  // Dos pestañas que se deslizan de costado: los datos de la reunión y la
  // asistencia, que con grupos grandes es larga y conviene tenerla aparte.
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pager = useRef<ScrollViewInstance>(null);
  const datos = useRef<ScrollViewInstance>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const [pestana, setPestana] = useState(0);
  const irA = (i: number) => {
    setPestana(i);
    pager.current?.scrollTo({ x: i * width, animated: true });
  };
  // Override de modalidad por miembro; si no hay, se usa el default según la
  // modalidad de la reunión (presencial/ambos → presencial, virtual → virtual).
  const [modalidadesMiembro, setModalidadesMiembro] = useState<Record<string, ModalidadMiembro>>({});

  // Valores iniciales, una sola vez: al editar salen de la reunión guardada; al
  // dar de alta, la modalidad por defecto es la configurada en el grupo. Las
  // reuniones de ministerio son siempre presenciales: no se elige modalidad ni
  // por reunión ni por persona, y al editar una vieja se normaliza a presencial.
  // `cargado` guarda PARA QUÉ reunión se cargó ("alta" o su id): "Editar esa
  // reunión" reemplaza la ruta por la misma pantalla con otro `reunionId`, y si
  // la navegación reusa el componente hay que volver a cargar los datos.
  const cargado = useRef<string | null>(null);
  useEffect(() => {
    const clave = editandoId ?? "alta";
    if (cargado.current === clave) return;
    if (editandoId) {
      if (!reunion || reunion.id !== editandoId) return;
      setFecha(reunion.fecha);
      setFechaInicial(reunion.fecha);
      setTema(reunion.tema ?? "");
      if (!esMinisterio) setModalidad(reunion.modalidad_usada ?? "presencial");
      const aTexto = (n: number | null | undefined) => (Number(n ?? 0) ? String(Number(n)) : "");
      setOfrendaPresencial("");
      setOfrendaVirtual("");
      setSinDesglose(false);
      if (reunion.ofrenda_presencial != null || reunion.ofrenda_virtual != null) {
        setOfrendaPresencial(aTexto(reunion.ofrenda_presencial));
        setOfrendaVirtual(aTexto(reunion.ofrenda_virtual));
      } else if (Number(reunion.ofrenda_total ?? 0)) {
        if (reunion.modalidad_usada === "virtual") setOfrendaVirtual(aTexto(reunion.ofrenda_total));
        else setOfrendaPresencial(aTexto(reunion.ofrenda_total));
        setSinDesglose(true);
      }
      setNotas(reunion.notas ?? "");
      setContenido(("contenido" in reunion && reunion.contenido) || "");
      const pres: Record<string, boolean> = {};
      const mods: Record<string, ModalidadMiembro> = {};
      for (const a of reunion.asistencias ?? []) {
        pres[a.miembro_id] = a.presente;
        if (!esMinisterio && (a.modalidad === "presencial" || a.modalidad === "virtual")) {
          mods[a.miembro_id] = a.modalidad;
        }
      }
      setPresentes(pres);
      setModalidadesMiembro(mods);
      setTocado(false);
      cargado.current = clave;
    } else if (!esMinisterio && discipulado?.modalidad) {
      setModalidad(discipulado.modalidad);
      cargado.current = clave;
    }
  }, [editandoId, reunion, esMinisterio, discipulado?.modalidad]);

  /* ---------- Salir sin guardar ---------- */
  const hayCambios = tocado || fecha !== fechaInicial;
  const dejarSalir = usePreventRemove(hayCambios, ({ repeat }) => {
    Alert.alert(
      "¿Descartar los cambios?",
      "Si salís ahora se pierde lo que cargaste en esta reunión.",
      [
        { text: "Seguir editando", style: "cancel" },
        {
          text: "Descartar",
          style: "destructive",
          onPress: () => {
            setTocado(false);
            setFechaInicial(fecha);
            repeat();
          },
        },
      ]
    );
  });

  // Lista de asistencia: los integrantes activos más, al editar, quienes
  // figuran en la reunión aunque ya no estén. Sacarlos sería reescribir el
  // historial — y como el backend borra las asistencias que no vengan en el
  // payload, directamente los perdería.
  const roster = useMemo<FilaAsistencia[]>(() => {
    const filas = new Map<string, FilaAsistencia>();

    if (esMinisterio) {
      // El RPC devuelve también a los dados de baja del roster, justamente para
      // poder ponerle nombre a quien figura en una reunión vieja.
      const porId = new Map((integrantes.data ?? []).map((i) => [i.miembro_id, i]));
      for (const i of integrantes.data ?? []) {
        if (i.activo) {
          filas.set(i.miembro_id, {
            miembro_id: i.miembro_id,
            nombre: i.nombre,
            apellido: i.apellido,
            enGrupo: true,
            bajaIglesia: i.miembro_activo === false,
          });
        }
      }
      for (const a of reunion?.asistencias ?? []) {
        if (filas.has(a.miembro_id)) continue;
        const i = porId.get(a.miembro_id);
        filas.set(a.miembro_id, {
          miembro_id: a.miembro_id,
          nombre: i?.nombre ?? "Sin nombre",
          apellido: i?.apellido ?? null,
          enGrupo: false,
        });
      }
    } else {
      for (const p of participaciones.data ?? []) {
        filas.set(p.miembro_id, {
          miembro_id: p.miembro_id,
          nombre: p.miembro?.nombre ?? "Sin nombre",
          apellido: p.miembro?.apellido ?? null,
          enGrupo: true,
        });
      }
      for (const a of (reunionDisc.data?.asistencias ?? [])) {
        if (filas.has(a.miembro_id)) continue;
        filas.set(a.miembro_id, {
          miembro_id: a.miembro_id,
          nombre: a.miembro?.nombre ?? "Sin nombre",
          apellido: a.miembro?.apellido ?? null,
          enGrupo: false,
        });
      }
    }

    return [...filas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [esMinisterio, integrantes.data, participaciones.data, reunion, reunionDisc.data]);

  // En el alta todos arrancan presentes. Al editar manda lo registrado: quien
  // no tiene asistencia (se sumó después) arranca ausente.
  const presenteDe = (mid: string) => presentes[mid] ?? !editandoId;
  const toggle = (mid: string) => {
    if (!presenteDe(mid)) {
      pulsoSeleccion();
      setSuspension(null);
    }
    setTocado(true);
    setPresentes((p) => ({ ...p, [mid]: !presenteDe(mid) }));
  };
  // En bloque, sobre todo el roster (no solo lo filtrado): se arranca del
  // extremo más cercano y se corrige a los pocos que difieren.
  const marcarTodos = (presente: boolean) => {
    if (presente && roster.some(f => !presenteDe(f.miembro_id))) pulsoSeleccion();
    setTocado(true);
    setSuspension(null);
    setPresentes(Object.fromEntries(roster.map((f) => [f.miembro_id, presente])));
  };

  // Reunión suspendida (solo discipulados): todos ausentes de un toque y, si el
  // tema está vacío, queda escrito para que se distinga en el historial. No es
  // un estado en la base: se guarda como una reunión con todos ausentes. Se
  // recuerda lo que había antes para poder deshacerlo sin perder lo marcado.
  const [suspension, setSuspension] = useState<{
    presentes: Record<string, boolean>;
    tema: string;
  } | null>(null);
  const suspender = () => {
    pulsoSeleccion();
    setSuspension({ presentes, tema });
    setTocado(true);
    setPresentes(Object.fromEntries(roster.map((f) => [f.miembro_id, false])));
    if (!tema.trim()) setTema("Reunión suspendida");
  };
  const deshacerSuspension = () => {
    if (!suspension) return;
    setPresentes(suspension.presentes);
    if (tema === "Reunión suspendida") setTema(suspension.tema);
    setSuspension(null);
  };

  const modalidadPorDefecto: ModalidadMiembro = modalidad === "virtual" ? "virtual" : "presencial";
  const modalidadDe = (mid: string): ModalidadMiembro => modalidadesMiembro[mid] ?? modalidadPorDefecto;
  const setModalidadMiembro = (mid: string, m: ModalidadMiembro) => {
    setTocado(true);
    setModalidadesMiembro((prev) => ({ ...prev, [mid]: m }));
  };
  // Solo para presencial/ambos ofrecemos elegir quién estuvo online vs presencial.
  const permiteElegirModalidad = !esMinisterio && modalidad !== "virtual";

  // Cambiar la modalidad de la reunión resetea los overrides por miembro para
  // que todos vuelvan al default de esa modalidad.
  const cambiarNotas = (t: string) => {
    setTocado(true);
    setNotas(t);
  };
  const cambiarContenido = (t: string) => {
    setTocado(true);
    setContenido(t);
  };
  // Las notas anteriores a 0063 quedaron internas: el líder las revisa en el
  // editor del contenido antes de guardar y puede dejar algo como interno.
  const pasarNotasAContenido = () => {
    cambiarContenido(notas.trim());
    setNotas("");
  };

  const elegirModalidad = (m: Modalidad) => {
    setTocado(true);
    setModalidad(m);
    setModalidadesMiembro({});
  };

  // El buscador y el filtro solo cambian lo que se ve: el contador y lo que se
  // guarda siguen siendo el roster entero.
  const visibles = useMemo(() => {
    const t = sinTildes(busqueda.trim());
    return roster.filter((f) => {
      if (filtro !== "todos" && presenteDe(f.miembro_id) !== (filtro === "presentes")) return false;
      return !t || sinTildes(`${f.nombre} ${f.apellido ?? ""}`).includes(t);
    });
  }, [roster, busqueda, filtro, presentes, editandoId]);

  const totalPresentes = useMemo(
    () => roster.filter((f) => presenteDe(f.miembro_id)).length,
    [roster, presentes, editandoId]
  );

  // La reunión que ya ocupa la fecha elegida (alta: hay que editarla a ella;
  // edición: hay que elegir otra fecha).
  const idPisado = fechasOcupadas.get(fecha) ?? null;
  const hoy = todayISO();
  // Una reunión no puede ser futura (0042). Al editar se perdona la fecha que
  // ya tenía guardada, para poder corregir una vieja sin tener que moverla.
  const esFutura = fecha > hoy && fecha !== (editandoId ? reunion?.fecha : undefined);

  // Abrir en modo edición la reunión que ya tiene esa fecha, con sus datos.
  const editarReunionPisada = () => {
    if (!idPisado) return;
    const ir = () => {
      setTocado(false);
      dejarSalir();
      router.replace({ pathname: "/reunion/nueva", params: { origen, reunionId: idPisado } });
    };
    if (!tocado) return ir();
    Alert.alert(
      "Abrir la reunión de esa fecha",
      "Lo que cargaste en este formulario se descarta y se abre la reunión ya registrada para editarla.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Abrir", onPress: ir },
      ]
    );
  };

  // Montos como se escriben acá: "1.500,50", "1500,5", "1.500" (mil
  // quinientos, no uno coma cinco) o "1500.5". NaN si no es un monto.
  const aMonto = (t: string) => {
    const limpio = t.trim().replace(/[\s$]/g, "");
    if (!limpio) return 0;
    const normal = limpio.includes(",")
      ? limpio.replace(/\./g, "").replace(",", ".")
      : /^\d{1,3}(\.\d{3})+$/.test(limpio)
        ? limpio.replace(/\./g, "")
        : limpio;
    return Number(normal);
  };
  const montoPresencial = aMonto(ofrendaPresencial);
  const montoVirtual = aMonto(ofrendaVirtual);
  const errorMonto = (n: number) => !Number.isFinite(n) || n < 0 ? "Usá un monto como 1500,50" : undefined;
  // Junior (0055): la ofrenda de las zonas se suma sola a la reunión; acá se
  // carga solo lo de la reunión y el total la muestra incluida.
  const ofrendaZonas = esMinisterio ? Number((reunion as { ofrenda_zonas?: number } | null | undefined)?.ofrenda_zonas ?? 0) : 0;
  const ofrendaTotal =
    (Number.isFinite(montoPresencial) ? montoPresencial : 0) +
    (Number.isFinite(montoVirtual) ? montoVirtual : 0) +
    ofrendaZonas;

  const onSubmit = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      Alert.alert("Fecha inválida", "Usá el formato AAAA-MM-DD.");
      return;
    }
    // Fecha futura, fecha ocupada y montos mal escritos ya se explican junto a
    // su campo, en la pestaña Datos: se vuelve ahí en vez de abrir un diálogo.
    const montoInvalido =
      !Number.isFinite(montoPresencial) ||
      !Number.isFinite(montoVirtual) ||
      montoPresencial < 0 ||
      montoVirtual < 0;
    if (esFutura || idPisado || montoInvalido) {
      irA(0);
      datos.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (!grupoId) {
      Alert.alert(
        "Error",
        esMinisterio
          ? "No se pudo determinar el ministerio de la reunión."
          : "No se pudo determinar el discipulado de la reunión."
      );
      return;
    }
    // Sin el ministerio no se sabe si lleva contenido: se perdería al guardar.
    if (esMinisterio && !ministerio) {
      Alert.alert("Todavía no se cargó el ministerio", "Revisá la conexión y volvé a guardar en un momento.");
      return;
    }
    const asistencias: AsistenciaInput[] = roster.map((f) => ({
      miembro_id: f.miembro_id,
      presente: presenteDe(f.miembro_id),
      modalidad: presenteDe(f.miembro_id) ? modalidadDe(f.miembro_id) : null,
    }));
    try {
      if (esMinisterio) {
        await registrarMin.mutateAsync({
          reunion_id: editandoId,
          ministerio_id: grupoId,
          fecha,
          tema: tema.trim() || null,
          modalidad,
          ofrenda_presencial: montoPresencial,
          ofrenda_virtual: montoVirtual,
          notas: estaVacio(notas) ? null : notas.trim(),
          ...(conZonas ? { contenido: estaVacio(contenido) ? null : contenido.trim() } : {}),
          asistencias,
        });
      } else {
        await registrarDisc.mutateAsync({
          reunion_id: editandoId,
          discipulado_id: grupoId,
          fecha,
          tema: tema.trim() || null,
          material_url: null,
          modalidad,
          ofrenda_presencial: montoPresencial,
          ofrenda_virtual: montoVirtual,
          notas: estaVacio(notas) ? null : notas.trim(),
          asistencias,
        });
      }
      confirmarGuardado(editandoId ? "Cambios guardados" : "Reunión registrada");
      setTocado(false);
      dejarSalir();
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar la reunión.");
    }
  };

  if (editandoId && cargandoReunion) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Editar reunión" }} />
        <View className="p-4 pt-6">
          <Skeleton width={70} height={11} />
          <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
          <Skeleton width={110} height={11} style={{ marginTop: 22 }} />
          <Skeleton height={50} radius={12} style={{ marginTop: 8 }} />
          <Skeleton width={80} height={11} style={{ marginTop: 22 }} />
          <View className="mt-2 flex-row gap-3">
            <Skeleton height={50} radius={12} style={{ flex: 1 }} />
            <Skeleton height={50} radius={12} style={{ flex: 1 }} />
          </View>
        </View>
      </Screen>
    );
  }

  if (editandoId && !reunion) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Editar reunión" }} />
        <View className="p-4 pt-6">
          {(esMinisterio ? reunionMin.isError : reunionDisc.isError) ? (
            <EstadoVacio
              icono="cloud-offline-outline"
              titulo="No pudimos cargar la reunión"
              detalle="Revisá tu conexión y volvé a intentar."
              accion={{
                texto: "Reintentar",
                ejecutar: () => void (esMinisterio ? reunionMin.refetch() : reunionDisc.refetch()),
              }}
            />
          ) : (
            <EstadoVacio
              icono="calendar-clear-outline"
              titulo="No encontramos la reunión"
              detalle="Puede que la hayan borrado o que ya no tengas acceso a este grupo."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  const cargandoRoster =
    (esMinisterio ? integrantes.isLoading : participaciones.isLoading) && roster.length === 0;
  const nombreDueno = esMinisterio
    ? ministerio?.nombre
    : discipulado?.nombre ?? discipulado?.descripcion_etaria;

  const pestanas = [
    { titulo: "Datos", extra: null },
    { titulo: "Asistencia", extra: roster.length ? `${totalPresentes}/${roster.length}` : null },
  ];

  return (
    <Screen>
      <Stack.Screen options={{ title: editandoId ? "Editar reunión" : "Registrar reunión" }} />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "android" ? "padding" : undefined}>
        {/* Pestañas: tocar salta, deslizar también; la raya dorada sigue al dedo */}
        <View className="border-b border-black/10">
          <View className="flex-row">
            {pestanas.map((t, i) => {
              const activa = pestana === i;
              return (
                <Pulsable
                  key={t.titulo}
                  tipo="boton"
                  onPress={() => {
                    if (!activa) pulsoSeleccion();
                    irA(i);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activa }}
                  className="flex-1 flex-row items-center justify-center gap-1.5 py-3"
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
          {/* Animated.* va con style: NativeWind no le traduce className */}
          <Animated.View
            style={{
              height: 2,
              backgroundColor: colors.tertiary,
              width: width / pestanas.length,
              transform: [{ translateX: Animated.divide(scrollX, pestanas.length) }],
            }}
          />
        </View>

        <Animated.ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
            useNativeDriver: true,
          })}
          onMomentumScrollEnd={(e) => setPestana(Math.round(e.nativeEvent.contentOffset.x / width))}
          style={{ flex: 1 }}
        >
          <ScrollView
            ref={datos}
            style={{ width }}
            contentContainerStyle={{ flexGrow: 1, padding: 16, paddingBottom: 24 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
          >
          {nombreDueno ? (
            <View className="mb-4 flex-row items-center gap-1.5">
              <Ionicons
                name={esMinisterio ? "sparkles-outline" : "people-outline"}
                size={14}
                color={colors.tertiary}
              />
              <Muted numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>{nombreDueno}</Muted>
            </View>
          ) : null}

          <Label className="mb-1.5">Fecha</Label>
            <View className="mb-4 flex-row items-center gap-2">
              <Pulsable
                tipo="boton"
                onPress={() => setShowPicker(true)}
                accessibilityRole="button"
                accessibilityLabel={`Fecha: ${fechaLabel(fecha)}. Tocá para cambiarla.`}
                className="flex-1 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5"
              >
                <Body className="capitalize text-ink">{fechaLabel(fecha)}</Body>
                <Ionicons name="calendar-outline" size={18} color={colors.outline} />
              </Pulsable>
              <Button title="Hoy" variant="outline" size="sm" onPress={() => setFecha(todayISO())} />
            </View>
            {showPicker && (
              <DateTimePicker
                value={fechaToDate(fecha)}
                maximumDate={fechaToDate(hoy)}
                mode="date"
                display={Platform.OS === "ios" ? "inline" : "default"}
                onChange={(event, selected) => {
                  // Android cierra el diálogo con cada acción; iOS queda inline.
                  if (Platform.OS !== "ios") setShowPicker(false);
                  if (event.type === "set" && selected) setFecha(dateToFecha(selected));
                }}
              />
            )}

            {/* Solo una reunión por día: no se carga otra encima */}
            {idPisado && (
              <View className="mb-4 rounded-lg bg-gold-container p-3">
                <View className="flex-row items-start gap-2">
                  <Ionicons name="alert-circle-outline" size={16} color={colors.onTertiaryContainer} />
                  <Muted className="flex-1" style={{ color: colors.onTertiaryContainer }}>
                    {editandoId
                      ? "Esa fecha ya tiene otra reunión registrada. Elegí otra fecha para guardar."
                      : "Esa fecha ya tiene una reunión registrada. Abrila para corregirla con sus datos, o elegí otra fecha."}
                  </Muted>
                </View>
                {!editandoId && (
                  <View className="mt-2.5 self-start">
                    <Button title="Editar esa reunión" variant="outline" size="sm" onPress={editarReunionPisada} />
                  </View>
                )}
              </View>
            )}

            {esFutura && (
              <View className="mb-4 flex-row items-start gap-2 rounded-lg bg-gold-container p-3">
                <Ionicons name="alert-circle-outline" size={16} color={colors.onTertiaryContainer} />
                <Muted className="flex-1" style={{ color: colors.onTertiaryContainer }}>
                  Es una fecha futura: solo se registran reuniones que ya ocurrieron.
                </Muted>
              </View>
            )}

            <Field
              label="Tema / lección"
              value={tema}
              onChangeText={(t) => {
                setTocado(true);
                setTema(t);
              }}
              placeholder="Tema dado en la reunión"
              multiline
            />
            {conZonas && (
              <>
                <Muted className="-mt-2 mb-4 px-1">Lo ven todos los integrantes del ministerio.</Muted>
                <View className="mb-5">
                  <RichTextEditor
                    label="Contenido de la clase"
                    valor={contenido}
                    onChange={cambiarContenido}
                    placeholder="Lo que dan todas las zonas (opcional)"
                    ayuda="Lo ven los maestros de todas las zonas, quien cubra una hoy, los líderes y administración. No nombres a los chicos ni a sus familias."
                  />
                </View>
              </>
            )}

            {!esMinisterio && (
              <>
                <Label className="mb-1.5">Modalidad</Label>
                <View className="mb-4 flex-row gap-2" accessibilityRole="radiogroup">
                  {MODALIDADES.map((m) => (
                    <View key={m} className="flex-1">
                      <Button
                        title={m === "presencial" ? "Presencial" : m === "virtual" ? "Virtual" : "Ambos"}
                        variant={modalidad === m ? "primary" : "outline"}
                        size="sm"
                        onPress={() => {
                          if (modalidad !== m) pulsoSeleccion();
                          elegirModalidad(m);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: modalidad === m }}
                      />
                    </View>
                  ))}
                </View>
              </>
            )}

            <View className="mb-1.5 flex-row items-center justify-between">
              <Label>Ofrenda</Label>
              <Text style={{ fontFamily: fonts.serifBold, fontSize: 15, color: colors.primary }}>
                Total {formatMoneda(ofrendaTotal)}
              </Text>
            </View>
            {ofrendaZonas > 0 ? (
              <Muted className="mb-2">Incluye {formatMoneda(ofrendaZonas)} de las zonas, que se cargan al tomar lista.</Muted>
            ) : null}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Field
                  label="Presencial"
                  value={ofrendaPresencial}
                  error={errorMonto(montoPresencial)}
                  onChangeText={(t) => {
                    setTocado(true);
                    setOfrendaPresencial(t);
                    setSinDesglose(false);
                  }}
                  placeholder="0"
                  keyboardType="decimal-pad"
                />
              </View>
              <View className="flex-1">
                <Field
                  label="Virtual"
                  value={ofrendaVirtual}
                  error={errorMonto(montoVirtual)}
                  onChangeText={(t) => {
                    setTocado(true);
                    setOfrendaVirtual(t);
                    setSinDesglose(false);
                  }}
                  placeholder="0"
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            {sinDesglose && (
              <View className="mb-4 flex-row items-start gap-2 rounded-lg bg-gold-container p-3">
                <Ionicons name="alert-circle-outline" size={16} color={colors.onTertiaryContainer} />
                <Muted className="flex-1" style={{ color: colors.onTertiaryContainer }}>
                  Esta reunión se cargó con la ofrenda total, sin separar. La pusimos en
                  {reunion?.modalidad_usada === "virtual" ? " virtual" : " presencial"}: si
                  parte entró por el otro lado, repartila antes de guardar.
                </Muted>
              </View>
            )}

            {/* Texto con formato en los dos libros. Las notas viejas de
                discipulado son texto plano, que el editor y RichTextView
                muestran tal cual. */}
            <View className="mt-5">
              <RichTextEditor
                label={conZonas ? "Notas internas" : "Notas"}
                valor={notas}
                onChange={cambiarNotas}
                placeholder="Observaciones (opcional)"
                ayuda={conZonas ? "Solo las ven los líderes del ministerio y administración. Los maestros no." : undefined}
              />
              {conZonas && editandoId && !estaVacio(notas) && estaVacio(contenido) && (
                <View className="mt-3">
                  <Muted className="mb-2 px-1">
                    ¿Estas notas son el contenido de la clase? Pasalas y revisalas antes de guardar: recién ahí las ven los maestros.
                  </Muted>
                  <View className="self-start">
                    <Button title="Pasar a contenido" icon="arrow-up-outline" variant="outline" size="sm" onPress={pasarNotasAContenido} />
                  </View>
                </View>
              )}
            </View>

            {/* La asistencia vive en la otra pestaña: el resumen queda a la vista
                acá, antes de guardar, para no guardar con todos presentes sin querer */}
            {roster.length > 0 && (
              <Pulsable
                onPress={() => irA(1)}
                accessibilityRole="button"
                accessibilityLabel={`Asistencia: ${totalPresentes} de ${roster.length} presentes. Tocá para revisarla.`}
                className="mt-2 flex-row items-center gap-3 rounded-lg border border-black/10 bg-surface px-4 py-3.5"
              >
                <Ionicons name="people-outline" size={18} color={colors.outline} />
                <View className="flex-1">
                  <Label>Asistencia</Label>
                  <Body className="text-ink">
                    {totalPresentes} de {roster.length} presentes
                  </Body>
                </View>
                <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 13, color: colors.primary }}>Revisar</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.tertiary} />
              </Pulsable>
            )}

            {!esMinisterio && roster.length > 0 && (
              suspension ? (
                <Motion.View
                  entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
                  accessibilityLiveRegion="polite"
                  style={{ marginTop: 12 }}
                >
                  <View className="flex-row items-center gap-2 rounded-lg bg-gold-container p-3">
                  <Ionicons name="pause-circle-outline" size={18} color={colors.onTertiaryContainer} />
                  <Muted className="flex-1" style={{ color: colors.onTertiaryContainer }}>
                    Reunión suspendida: todos quedan ausentes.
                  </Muted>
                  <Pulsable
                    tipo="boton"
                    onPress={deshacerSuspension}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Deshacer reunión suspendida"
                  >
                    <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 13, color: colors.onTertiaryContainer }} className="underline">
                      Deshacer
                    </Text>
                  </Pulsable>
                  </View>
                </Motion.View>
              ) : (
                <View className="mt-3">
                  <Button
                    title="Reunión suspendida"
                    variant="outline"
                    size="sm"
                    onPress={suspender}
                    accessibilityHint="Marca a todos los discípulos como ausentes"
                  />
                </View>
              )
            )}

          </ScrollView>

          <ScrollView
            style={{ width }}
            contentContainerStyle={{ flexGrow: 1, padding: 16, paddingBottom: 24 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
          >
            <View className="mb-2.5 flex-row items-center justify-between">
              <Label>Asistencia</Label>
              <Motion.View
                key={totalPresentes}
                entering={FadeIn.duration(140).reduceMotion(ReduceMotion.System)}
                accessibilityLiveRegion="polite"
              >
                <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 13, color: colors.primary }}>
                  {totalPresentes} de {roster.length} presentes
                </Text>
              </Motion.View>
            </View>

            {cargandoRoster ? (
              <Card className="px-3.5 py-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <View key={i} className="flex-row items-center gap-3 py-3">
                    <Skeleton width={34} height={34} radius={17} />
                    <Skeleton width="50%" height={13} />
                  </View>
                ))}
              </Card>
            ) : roster.length === 0 ? (
              <EstadoVacio
                icono="people-outline"
                titulo={esMinisterio ? "El ministerio no tiene integrantes" : "El grupo no tiene discípulos"}
                detalle={
                  esMinisterio
                    ? "Sumalos desde el detalle del ministerio, en Integrantes, y volvé a registrar la reunión."
                    : "Agregalos desde el detalle del discipulado, en Discípulos, y volvé a registrar la reunión."
                }
              />
            ) : (
              <>
                <Field
                  icon="search-outline"
                  placeholder="Buscar por nombre"
                  value={busqueda}
                  onChangeText={setBusqueda}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                />

                <View className="mb-3 flex-row flex-wrap items-center justify-between gap-y-2">
                  <View className="flex-row gap-1.5">
                    {FILTROS.map(({ valor, titulo }) => {
                      const sel = filtro === valor;
                      return (
                        <Pulsable
                          key={valor}
                          tipo="boton"
                          onPress={() => {
                            if (!sel) pulsoSeleccion();
                            setFiltro(valor);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: sel }}
                          className={`rounded-full px-3 py-1.5 ${sel ? "bg-navy" : "bg-surface-mid"}`}
                        >
                          <Text
                            style={{ fontFamily: fonts.sansSemibold }}
                            className={`text-xs ${sel ? "text-white" : "text-ink-variant"}`}
                          >
                            {titulo}
                          </Text>
                        </Pulsable>
                      );
                    })}
                  </View>
                  <View className="flex-row gap-4">
                    <Pulsable tipo="boton" onPress={() => marcarTodos(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Marcar a todos presentes">
                      <Text style={{ fontFamily: fonts.sansSemibold }} className="text-[13px] text-navy underline">
                        Marcar todos
                      </Text>
                    </Pulsable>
                    <Pulsable tipo="boton" onPress={() => marcarTodos(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Marcar a todos ausentes">
                      <Text style={{ fontFamily: fonts.sansSemibold }} className="text-[13px] text-navy underline">
                        Ninguno
                      </Text>
                    </Pulsable>
                  </View>
                </View>

                {visibles.length === 0 ? (
                  <EstadoVacio
                    icono={busqueda.trim() ? "search-outline" : "people-outline"}
                    titulo={
                      busqueda.trim()
                        ? "Sin coincidencias"
                        : filtro === "presentes"
                          ? "Nadie marcado como presente"
                          : "No hay ausentes"
                    }
                    detalle={
                      busqueda.trim()
                        ? `Nadie de la lista coincide con «${busqueda.trim()}».`
                        : "El contador y lo que se guarda siguen contando a toda la lista."
                    }
                    accion={{
                      texto: "Ver a todos",
                      ejecutar: () => {
                        setBusqueda("");
                        setFiltro("todos");
                      },
                    }}
                  />
                ) : (
                  <View className="overflow-hidden rounded-lg border border-black/10 bg-surface">
                    {visibles.map((f, i) => {
                      const presente = presenteDe(f.miembro_id);
                      const mod = modalidadDe(f.miembro_id);
                      return (
                        <View
                          key={f.miembro_id}
                          className={`flex-row items-center pr-3 ${i > 0 ? "border-t border-black/5" : ""} ${
                            presente ? "bg-navy/5" : ""
                          }`}
                        >
                          <Pulsable
                            onPress={() => toggle(f.miembro_id)}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: presente }}
                            accessibilityLabel={`${f.nombre} ${f.apellido ?? ""}`.trim()}
                            className="flex-1 flex-row items-center gap-3 py-3 pl-3.5"
                          >
                            <MarcaAsistencia presente={presente} nombre={f.nombre} />
                            <View className="flex-1">
                              <Body className="text-ink" numberOfLines={1}>
                                {f.nombre} {f.apellido ?? ""}
                              </Body>
                              {!f.enGrupo ? (
                                <Muted>{esMinisterio ? "Ya no está en el ministerio" : "Ya no está en el grupo"}</Muted>
                              ) : f.bajaIglesia ? (
                                <Muted>Dado de baja de la iglesia</Muted>
                              ) : null}
                            </View>
                          </Pulsable>

                          {/* Presencial vs. virtual por persona (discipulado presencial/ambos): un toque alterna */}
                          {presente && permiteElegirModalidad && (
                            <Pulsable
                              tipo="boton"
                              onPress={() =>
                                setModalidadMiembro(f.miembro_id, mod === "virtual" ? "presencial" : "virtual")
                              }
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`${f.nombre}: ${mod === "virtual" ? "virtual" : "presencial"}, tocá para cambiar`}
                              className="flex-row items-center gap-1 rounded-full bg-surface-mid px-2.5 py-1"
                            >
                              <Ionicons
                                name={mod === "virtual" ? "videocam-outline" : "business-outline"}
                                size={13}
                                color={colors.outline}
                              />
                              <Text style={{ fontFamily: fonts.sansSemibold }} className="text-xs text-ink-variant">
                                {mod === "virtual" ? "Virtual" : "Presencial"}
                              </Text>
                            </Pulsable>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </>
            )}

          </ScrollView>
        </Animated.ScrollView>

        {/* Guardar queda fijo abajo: se llega desde cualquiera de las dos pestañas */}
        <View
          className="border-t border-black/10 bg-cream px-4 pt-3"
          style={{ paddingBottom: insets.bottom + 12 }}
        >
          <Button
            title={editandoId ? "Guardar cambios" : "Guardar reunión"}
            onPress={onSubmit}
            loading={guardando}
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

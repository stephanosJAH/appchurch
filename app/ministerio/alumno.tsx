import { EliminarDuplicadoJunior } from "../../components/EliminarDuplicadoJunior";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { BarraSolapas } from "../../components/BarraSolapas";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Dato } from "../../components/Dato";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { AccionFila, BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { Paneles } from "../../components/Paneles";
import { Button, Card, Chip, KeyboardScrollView, Label, LinkAction, Muted, Screen, SwitchField, Title } from "../../components/ui";
import { llamar } from "../../lib/contacto";
import { calcularEdad, dateToFecha, fechaToDate, formatCumple } from "../../lib/date";
import {
  useContactosAlumno,
  useCuidadosAlumno,
  useFichaAlumno,
  useGuardarImagen,
  useGustosAlumno,
  useImagenAlumno,
} from "../../lib/queries/fichaAlumno";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  PREMIOS,
  cicloActual,
  fueraDeRango,
  hoyJunior,
  nombrePersona,
  rangoZona,
  useMoverAlumno,
  usePermisoZonas,
  usePersonasZonas,
  useQuitarAlumno,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// La ficha de un alumno (0052, 0057, 0064, 0065): asistencia del ciclo, historial, gustos,
// contactos, cuidados y uso de imagen, pasarlo a otra zona o darlo de baja. Los contactos y cuidados son
// reservados (titular de su zona y líderes) y solo se ven acá. El cambio de zona es a mano (decisión de producto): la edad y el
// rango de cada zona quedan a la vista para decidir. Solo líderes hacen traslados.

const SOLAPAS = [
  { id: "ficha", titulo: "Ficha" },
  { id: "gustos", titulo: "Gustos" },
  { id: "alergias", titulo: "Alergias" },
  { id: "responsables", titulo: "Responsables" },
];

const QUIEN_VE = "Lo ven solo el maestro titular de su zona y los líderes del ministerio.";

const fechaConAnio = (iso: string) =>
  fechaToDate(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });

// "3 meses", "1 año y 2 meses", "Menos de un mes".
function antiguedad(desde: string) {
  const [a, m, d] = desde.split("-").map(Number);
  const [ha, hm, hd] = hoyJunior().split("-").map(Number);
  const meses = (ha - a) * 12 + (hm - m) - (hd < d ? 1 : 0);
  if (meses < 1) return "Menos de un mes";
  const anios = Math.floor(meses / 12);
  const resto = meses % 12;
  return [
    anios ? `${anios} ${anios === 1 ? "año" : "años"}` : "",
    resto ? `${resto} ${resto === 1 ? "mes" : "meses"}` : "",
  ].filter(Boolean).join(" y ");
}

export default function AlumnoZona() {
  const { ministerioId: mid, zonaId: zid, miembroId: aid } = useLocalSearchParams<{
    ministerioId: string;
    zonaId: string;
    miembroId: string;
  }>();
  const ministerioId = String(mid);
  const zonaId = String(zid);
  const miembroId = String(aid);
  const router = useRouter();
  const [solapa, setSolapa] = useState(0);
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);
  const gestiona = permiso.gestiona(zonaId);

  const { data: zonas = [], isPending } = useZonas(ministerioId, permiso.puedeVer);
  const { data: personas = [] } = usePersonasZonas(ministerioId, permiso.puedeVer);
  const mover = useMoverAlumno(ministerioId);
  const quitar = useQuitarAlumno(ministerioId);

  const qFicha = useFichaAlumno(ministerioId, miembroId, gestiona);
  const qContactos = useContactosAlumno(ministerioId, miembroId, gestiona);
  const qCuidados = useCuidadosAlumno(ministerioId, miembroId, gestiona);
  const qGustos = useGustosAlumno(ministerioId, miembroId, gestiona);
  const qImagen = useImagenAlumno(ministerioId, miembroId, gestiona);
  const guardarImagen = useGuardarImagen(ministerioId, miembroId);
  const ficha = qFicha.data;
  const cuidados = qCuidados.data;
  const clases = ficha ? ficha.presentes + ficha.ausentes : 0;

  const persona = personas.find((p) => p.miembro_id === miembroId && p.zona_id === zonaId);
  const nombre = nombrePersona(persona);
  const edad = calcularEdad(persona?.fecha_nacimiento);
  const zona = zonas.find((z) => z.id === zonaId);
  const otras = permiso.esLider ? zonas.filter((z) => z.activa && z.id !== zonaId) : [];

  const onMover = (destinoId: string, destinoNombre: string) =>
    Alert.alert("Pasar de zona", `¿Pasar a ${nombre} a ${destinoNombre}? Su asistencia anterior queda en ${zona?.nombre ?? "esta zona"}.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Pasar",
        onPress: () =>
          mover.mutate(
            { miembroId, zonaId: destinoId },
            {
              onSuccess: () => {
                confirmarGuardado(`Pasado a ${destinoNombre}`);
                router.back();
              },
              onError: (e: any) => Alert.alert("No se pudo pasar", e.message ?? "Probá de nuevo."),
            }
          ),
      },
    ]);

  const guardarAutorizacion = (autorizado: boolean) =>
    guardarImagen.mutate(autorizado, {
      onSuccess: () => confirmarGuardado(autorizado ? "Autorización guardada" : "Autorización retirada"),
      onError: (e: any) => Alert.alert("No se pudo guardar", e.message ?? "Revisá la conexión y volvé a intentar."),
    });

  // Habilitar pide confirmación; retirar el permiso, no: es lo que protege al chico.
  const onImagen = (autorizado: boolean) => {
    if (!autorizado) return guardarAutorizacion(false);
    Alert.alert(
      "Autorizar fotos y videos",
      `¿La familia de ${nombre} autorizó a sacarle fotos y videos y a publicarlos en redes?`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Sí, autorizó", onPress: () => guardarAutorizacion(true) },
      ]
    );
  };

  const onQuitar = () =>
    Alert.alert(
      "Dar de baja de la clase",
      `¿Sacar a ${nombre} de ${zona?.nombre ?? "la zona"}? Su ficha de Junior, su asistencia, sus gustos, sus contactos, sus cuidados y su autorización de imagen se conservan por si vuelve.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Dar de baja",
          style: "destructive",
          onPress: () =>
            quitar.mutate(miembroId, {
              onSuccess: () => {
                confirmarGuardado("Alumno dado de baja");
                router.back();
              },
              onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo dar de baja."),
            }),
        },
      ]
    );

  if (!gestiona || !zona || !persona) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Alumno" }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || isPending ? (
            <FilasCargando filas={3} avatar={false} />
          ) : (
            <EstadoVacio
              icono={gestiona ? "help-circle-outline" : "lock-closed-outline"}
              titulo={gestiona ? "No encontramos a este alumno" : "Solo para el maestro de la zona"}
              detalle={gestiona ? "Puede que ya lo hayan pasado de zona o dado de baja." : "A los alumnos los gestionan sus maestros y los líderes."}
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Alumno" }} />
      <View className="px-1">
        <Title>{nombre}</Title>
        <Muted className="mt-1">
          {edad != null ? `${edad} ${edad === 1 ? "año" : "años"}` : "Sin fecha de nacimiento"} · {zona.nombre}
          {rangoZona(zona) ? ` (${rangoZona(zona)})` : ""}
        </Muted>
        {fueraDeRango(zona, edad) ? (
          <View className="mt-2">
            <Chip tone="gold">Fuera del rango de su zona</Chip>
          </View>
        ) : null}
        {/* A la vista en todas las solapas: no puede depender de abrir «Alergias». */}
        {cuidados?.alergias || cuidados?.cuidados ? (
          <View className="mt-2">
            <Chip tone="danger">{cuidados.alergias ? "Tiene alergias" : "Necesita cuidados"}</Chip>
          </View>
        ) : null}
        {permiso.esLider && (
          <View className="mt-3">
            <Button title="Editar alumno" variant="outline" size="sm" icon="create-outline"
              onPress={() => router.push({
                pathname: "/ministerio/alumno-editar",
                params: { ministerioId, zonaId, miembroId },
              })} />
          </View>
        )}
      </View>

      <BarraSolapas
        solapas={SOLAPAS}
        activa={SOLAPAS[solapa].id}
        onCambiar={(id) => setSolapa(SOLAPAS.findIndex((s) => s.id === id))}
      />
      {/* De borde a borde: <Paneles> mide el ancho de la pantalla. */}
      <View className="-mx-4">
        <Paneles index={solapa} onIndexChange={setSolapa} altoVariable>
          {/* Un hijo por solapa, en el orden de SOLAPAS. */}
          <View className="px-4 pt-5">
          {qFicha.isError ? (
            <ErrorCarga reintentar={() => void qFicha.refetch()} />
          ) : !ficha ? (
            <FilasCargando filas={3} avatar={false} />
          ) : (
            <>
              <View className="flex-row gap-2">
                <Dato valor={ficha.presentes} titulo="Presentes" detalle={`Ciclo ${cicloActual()}`} />
                <Dato valor={ficha.ausentes} titulo="Ausentes" detalle={`Ciclo ${cicloActual()}`} />
                <Dato
                  valor={clases ? Math.round((ficha.presentes * 100) / clases) : null}
                  formato="porcentaje"
                  titulo="Asistencia"
                  detalle={clases ? `${clases} ${clases === 1 ? "clase" : "clases"}` : "Sin clases"}
                />
              </View>
              <Muted className="mb-6 mt-2 px-1">Cuenta solo las clases con lista desde que está inscripto.</Muted>

              <BloqueLista>
                <FilaLista
                  primero
                  titulo="Cumpleaños"
                  detalle={formatCumple(persona.fecha_nacimiento) ?? "Sin fecha de nacimiento"}
                />
                <FilaLista
                  titulo="Antigüedad"
                  detalle={ficha.desde ? `${antiguedad(ficha.desde)} · desde el ${fechaConAnio(ficha.desde)}` : "Sin registro"}
                />
                <FilaLista
                  titulo="Última asistencia"
                  detalle={ficha.ultima_asistencia ? fechaConAnio(ficha.ultima_asistencia) : "Todavía no asistió"}
                />
              </BloqueLista>
            </>
          )}

          <View className="mb-2 mt-6 px-1">
            <Label>Uso de imagen</Label>
          </View>
          {qImagen.isError ? (
            <ErrorCarga reintentar={() => void qImagen.refetch()} />
          ) : qImagen.isPending ? (
            <FilasCargando filas={1} avatar={false} />
          ) : (
            <Card className="px-4 pb-0 pt-3.5">
              <SwitchField
                label="Autoriza fotos y videos"
                description={[
                  "Para sacarle fotos y videos y publicarlos en redes o videos de la iglesia.",
                  qImagen.data
                    ? `${qImagen.data.autorizado ? "Autorizado" : "No autorizado"} desde el ${fechaConAnio(dateToFecha(new Date(qImagen.data.updated_at)))}.`
                    : "Todavía sin autorización de la familia.",
                ].join(" ")}
                value={guardarImagen.isPending ? guardarImagen.variables : qImagen.data?.autorizado ?? false}
                onValueChange={onImagen}
                disabled={guardarImagen.isPending}
              />
            </Card>
          )}
          <Muted className="mt-2 px-1">{QUIEN_VE}</Muted>

          {ficha ? (
            <>
              <View className="mb-2 mt-6 px-1">
                <Label>Historial de zonas</Label>
              </View>
              <BloqueLista>
                {ficha.zonas.map((z, i) => (
                  <FilaLista
                    key={z.id}
                    primero={i === 0}
                    titulo={z.zona}
                    detalle={z.hasta ? `${fechaConAnio(z.desde)} – ${fechaConAnio(z.hasta)}` : `Desde el ${fechaConAnio(z.desde)}`}
                  />
                ))}
              </BloqueLista>

              <View className="mb-2 mt-6 px-1">
                <Label>Premios</Label>
              </View>
              {ficha.premios.length === 0 ? (
                <Muted className="px-1">Todavía no recibió premios.</Muted>
              ) : (
                <BloqueLista>
                  {ficha.premios.map((p, i) => (
                    <FilaLista
                      key={`${p.anio}-${p.tipo}-${p.zona}`}
                      primero={i === 0}
                      inicio={<Ionicons name="trophy-outline" size={20} color={colors.tertiary} />}
                      titulo={PREMIOS.find((x) => x.tipo === p.tipo)?.titulo ?? "Premio"}
                      detalle={`${p.anio} · ${p.zona}`}
                    />
                  ))}
                </BloqueLista>
              )}
            </>
          ) : null}

          {/* Es una acción, no un dato de la ficha: va en dorado para no confundirla
              con las listas de arriba. */}
          <Card className="mt-10 px-4 pb-1 pt-4" style={{ backgroundColor: colors.tertiaryContainer }}>
            <View className="flex-row items-center gap-3 pb-3">
              <Ionicons name="swap-horizontal" size={24} color={colors.onTertiaryContainer} />
              <View className="flex-1">
                <Title>Pasar a otra zona</Title>
                <Muted className="mt-0.5" style={{ color: colors.onTertiaryContainer }}>
                  {!permiso.esLider
                    ? `Hoy está en ${zona.nombre}. Pedile a un líder del ministerio que lo pase de zona.`
                    : otras.length === 0
                      ? `Hoy está en ${zona.nombre}. No hay otras zonas activas.`
                      : `Hoy está en ${zona.nombre}. Elegí la zona nueva; te pedimos confirmación antes de pasarlo.`}
                </Muted>
              </View>
            </View>
            {otras.map((z) => {
              const corresponde = edad != null && (z.edad_desde != null || z.edad_hasta != null) && !fueraDeRango(z, edad);
              return (
                <FilaLista
                  key={z.id}
                  titulo={z.nombre}
                  detalle={rangoZona(z) || undefined}
                  pie={
                    corresponde ? (
                      <View className="mt-1.5">
                        <Chip>Le corresponde por edad</Chip>
                      </View>
                    ) : undefined
                  }
                  onPress={() => onMover(z.id, z.nombre)}
                  accessibilityHint={`Pasa a ${nombre} a ${z.nombre}`}
                />
              );
            })}
          </Card>

          <View className="mt-8">
            <Button title="Dar de baja de la clase" variant="danger" onPress={onQuitar} loading={quitar.isPending} />
          </View>
          {permiso.esLider && (edad == null || edad < 13) && (
            <View className="mt-4">
              <EliminarDuplicadoJunior ministerioId={ministerioId} miembroId={miembroId}
                nombre={nombre} alEliminar={() => router.back()} />
            </View>
          )}
          </View>
          <View className="px-4">
          <View className="mb-2 mt-6 px-1">
            <Label>Hobbies y gustos</Label>
          </View>
          {qGustos.isError ? (
            <ErrorCarga reintentar={() => void qGustos.refetch()} />
          ) : qGustos.isPending ? (
            <FilasCargando filas={1} avatar={false} />
          ) : (
            <BloqueLista>
              <FilaLista
                primero
                inicio={<Ionicons name="happy-outline" size={20} color={colors.primary} />}
                titulo={qGustos.data ? "Le gusta" : "Sin cargar"}
                detalle={
                  <Muted className="mt-0.5">{qGustos.data ?? "Preguntale qué hobby o actividad le gusta y cargalo acá."}</Muted>
                }
                onPress={() =>
                  router.push({ pathname: "/ministerio/alumno-gustos", params: { ministerioId, zonaId, miembroId } })
                }
                accessibilityHint="Edita los hobbies y las actividades que le gustan"
              />
            </BloqueLista>
          )}
          <Muted className="mt-2 px-1">{QUIEN_VE}</Muted>
          </View>
          <View className="px-4">
          <View className="mb-2 mt-6 px-1">
            <Label>Alergias y cuidados</Label>
          </View>
          {qCuidados.isError ? (
            <ErrorCarga reintentar={() => void qCuidados.refetch()} />
          ) : qCuidados.isPending ? (
            <FilasCargando filas={1} avatar={false} />
          ) : (
            <BloqueLista>
              <FilaLista
                primero
                inicio={<Ionicons name="medkit-outline" size={20} color={cuidados?.alergias ? colors.error : colors.primary} />}
                titulo={!cuidados ? "Sin cargar" : cuidados.alergias || cuidados.cuidados ? "Tener en cuenta" : "Sin alergias ni cuidados informados"}
                // Texto completo, sin recorte: es información de salud.
                detalle={
                  <View className="mt-0.5">
                    {!cuidados ? <Muted>Preguntale a la familia y cargalo acá.</Muted> : null}
                    {cuidados?.alergias ? <Muted>Alergias: {cuidados.alergias}</Muted> : null}
                    {cuidados?.cuidados ? <Muted>Cuidados: {cuidados.cuidados}</Muted> : null}
                  </View>
                }
                onPress={() =>
                  router.push({ pathname: "/ministerio/alumno-cuidados", params: { ministerioId, zonaId, miembroId } })
                }
                accessibilityHint="Edita las alergias y los cuidados"
              />
            </BloqueLista>
          )}
          <Muted className="mt-2 px-1">{QUIEN_VE}</Muted>
          </View>
          <View className="px-4">
          <View className="mb-2 mt-6 flex-row items-center justify-between px-1">
            <Label>Responsables y contactos</Label>
            <LinkAction
              title="Agregar"
              onPress={() =>
                router.push({ pathname: "/ministerio/alumno-contacto", params: { ministerioId, zonaId, miembroId } })
              }
            />
          </View>
          {qContactos.isError ? (
            <ErrorCarga reintentar={() => void qContactos.refetch()} />
          ) : qContactos.isPending ? (
            <FilasCargando filas={2} avatar={false} />
          ) : qContactos.data.length === 0 ? (
            <Muted className="px-1">Todavía no hay responsables, contacto de emergencia ni autorizados a retirar.</Muted>
          ) : (
            <BloqueLista>
              {qContactos.data.map((c, i) => (
                <FilaLista
                  key={c.id}
                  primero={i === 0}
                  titulo={c.nombre}
                  detalle={[c.vinculo, c.telefono].filter(Boolean).join(" · ") || undefined}
                  pie={
                    <View className="mt-1.5 flex-row flex-wrap gap-1.5">
                      {c.es_responsable ? <Chip>Responsable</Chip> : null}
                      {c.es_emergencia ? <Chip tone="danger">Emergencia</Chip> : null}
                      {c.puede_retirar ? <Chip tone="success">Puede retirar</Chip> : null}
                    </View>
                  }
                  onPress={() =>
                    router.push({
                      pathname: "/ministerio/alumno-contacto",
                      params: { ministerioId, zonaId, miembroId, id: c.id },
                    })
                  }
                  accessibilityHint="Edita el contacto"
                  fin={
                    c.telefono ? (
                      <AccionFila icono="call-outline" etiqueta={`Llamar a ${c.nombre}`} onPress={() => llamar(c.telefono!)} />
                    ) : undefined
                  }
                />
              ))}
            </BloqueLista>
          )}
          <Muted className="mt-2 px-1">{QUIEN_VE}</Muted>
          </View>
        </Paneles>
      </View>
    </KeyboardScrollView>
  );
}

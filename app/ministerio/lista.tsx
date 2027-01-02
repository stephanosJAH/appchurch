import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista, FilasCargando } from "../../components/FilaLista";
import { RichTextEditor } from "../../components/RichTextEditor";
import { Body, Button, Card, Field, KeyboardScrollView, Label, LinkAction, Muted, Screen, Title } from "../../components/ui";
import { formatFechaLarga } from "../../lib/date";
import { estaVacio } from "../../lib/richText";
import { useMinisterio, useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  aMonto,
  cicloDe,
  maestrosDe,
  nombrePersona,
  useClases,
  useHoyJunior,
  useNominaZona,
  usePermisoZonas,
  usePersonasZonas,
  useRegistrarClase,
  useZonas,
} from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Registro de clase de una zona: lista, quién la dio, ofrenda y notas de cómo
// fue (0062). Las notas son de la zona; el tema y el contenido para todas están en
// la reunión. Cuelga de la reunión del domingo (0055). Primero los
// maestros se reúnen y un líder registra esa reunión (tema + asistentes); la
// lista de cada zona cuelga de ella, con la ofrenda de la zona, que se suma a
// la de la reunión. Las clases son simultáneas: cada guardado toca solo su
// zona. Registrar quién dio clase no concede permisos.
//
// Los alumnos son los inscriptos en la fecha de la reunión (0061), no los
// actuales. Quien ya figura en otra zona ese día se muestra sin poder marcarlo.
//
// Sin `reunionId` abre solo la de hoy, nunca la anterior (UPA-33): las fechas
// pasadas se corrigen entrando desde el Historial, y solo un líder.
//
// Lo que se ve al guardar es lo que queda (RPC `registrar_clase_zona`).

export default function TomarLista() {
  const { ministerioId: mid, zonaId: zid, reunionId: rid } = useLocalSearchParams<{
    ministerioId: string;
    zonaId?: string;
    reunionId?: string;
  }>();
  const ministerioId = String(mid);
  const router = useRouter();
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);

  const { data: ministerio } = useMinisterio(ministerioId);
  const habilitado = permiso.puedeVer && ministerio?.tiene_zonas === true && ministerio.activo !== false;
  const qZonas = useZonas(ministerioId, habilitado);
  const qPersonas = usePersonasZonas(ministerioId, habilitado);
  const qClases = useClases(ministerioId, habilitado);
  const { data: zonas = [], isPending: cargandoZonas } = qZonas;
  const { data: personas = [] } = qPersonas;
  const { isPending: cargandoClases } = qClases;
  const hoy = useHoyJunior();
  const clases = (qClases.data ?? []).filter((c) => permiso.esLider || c.fecha === hoy);
  const registrar = useRegistrarClase(ministerioId);

  const activas = zonas.filter((z) => z.activa && (permiso.gestiona(z.id) || permiso.cobertura(z.id)));
  const [zonaId, setZonaId] = useState<string>(zid ? String(zid) : "");
  const reunionId = rid ? String(rid) : clases.find((c) => c.fecha === hoy)?.id ?? "";
  const [presentes, setPresentes] = useState<Set<string>>(new Set());
  const [maestros, setMaestros] = useState<Set<string>>(new Set());
  const [verTodos, setVerTodos] = useState(false);
  const [ofrenda, setOfrenda] = useState("");
  const [notas, setNotas] = useState("");
  const [cargadoPara, setCargadoPara] = useState("");
  // Si se tocó algo: salir o cambiar de zona sin guardar pide confirmación.
  const [tocado, setTocado] = useState(false);

  // Sin zona elegida: la primera propia, o la primera activa.
  useEffect(() => {
    if (zonaId || activas.length === 0) return;
    setZonaId(activas.find((z) => permiso.propias.has(z.id))?.id ?? activas[0].id);
  }, [zonaId, activas, permiso.propias]);

  const zona = activas.find((z) => z.id === zonaId);
  const clase = clases.find((c) => c.id === reunionId);
  const editable = !!zona && !!clase && permiso.puedeTomar(zona.id, clase);
  const fecha = clase?.fecha ?? "";
  const lista = clase?.zonas.find((z) => z.zona_id === zonaId);
  const qNomina = useNominaZona(ministerioId, zonaId, reunionId, editable);

  const alumnos = useMemo(
    () =>
      (qNomina.data ?? [])
        .map((a) => ({ id: a.miembro_id, nombre: nombrePersona(a), otraZona: a.otra_zona }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [qNomina.data]
  );
  // Los de otra zona no se cuentan ni se envían: la base rechazaría la lista.
  const propios = alumnos.filter((a) => !a.otraZona);
  const cantPresentes = propios.filter((a) => presentes.has(a.id)).length;
  const enOtraZona = alumnos.length - propios.length;

  // Precarga al cambiar de zona o de reunión, una vez que llegaron los datos.
  const clave = `${zonaId}|${reunionId}`;
  useEffect(() => {
    if (!zona || !clase || cargandoClases || cargadoPara === clave) return;
    if (lista) {
      setPresentes(new Set(lista.asistencias.filter((a) => a.presente).map((a) => a.miembro_id)));
      setMaestros(new Set(lista.maestros.map((m) => m.miembro_id)));
      setOfrenda(lista.ofrenda != null ? String(Number(lista.ofrenda)).replace(".", ",") : "");
      setNotas(lista.notas ?? "");
    } else {
      setPresentes(new Set());
      setMaestros(new Set(maestrosDe(zona, cicloDe(fecha))));
      setOfrenda("");
      setNotas("");
    }
    setTocado(false);
    setVerTodos(false);
    setCargadoPara(clave);
  }, [clave, zona, clase, lista, cargandoClases, cargadoPara, fecha]);

  const integrantes = useMemo(
    () =>
      personas
        .filter((p) => p.es_integrante)
        .map((p) => ({ id: p.miembro_id, nombre: nombrePersona(p) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [personas]
  );
  // Los maestros del ciclo de ESA fecha: una lista vieja propone a los de su año.
  const fijos = new Set(zona && fecha ? maestrosDe(zona, cicloDe(fecha)) : []);
  // Por defecto, los fijos y quien esté marcado; el resto, al pedir un reemplazo.
  const opcionesMaestro = verTodos
    ? integrantes
    : integrantes.filter((i) => fijos.has(i.id) || maestros.has(i.id));

  const alternar = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => {
    const nuevo = new Set(set);
    if (nuevo.has(id)) nuevo.delete(id);
    else nuevo.add(id);
    setter(nuevo);
    setTocado(true);
  };

  const confirmarDescarte = (descartar: () => void) =>
    Alert.alert("¿Descartar los cambios?", "Se pierde lo que cargaste en esta clase.", [
      { text: "Seguir editando", style: "cancel" },
      {
        text: "Descartar",
        style: "destructive",
        onPress: () => {
          setTocado(false);
          descartar();
        },
      },
    ]);
  const dejarSalir = usePreventRemove(tocado, ({ repeat }) => confirmarDescarte(repeat));
  const cambiarZona = (id: string) => {
    if (id === zonaId || registrar.isPending) return;
    if (tocado) confirmarDescarte(() => setZonaId(id));
    else setZonaId(id);
  };

  const monto = aMonto(ofrenda);
  const montoInvalido = monto != null && (!Number.isFinite(monto) || monto < 0);

  const listo = editable && cargadoPara === clave && !!qNomina.data;

  const onGuardar = async () => {
    if (!zona || !clase || !listo || montoInvalido) return;
    try {
      await registrar.mutateAsync({
        zonaId: zona.id,
        reunionId: clase.id,
        asistencias: propios.map((a) => ({ miembro_id: a.id, presente: presentes.has(a.id) })),
        maestros: [...maestros],
        ofrenda: monto,
        notas: estaVacio(notas) ? null : notas.trim(),
      });
      setTocado(false);
      dejarSalir();
      confirmarGuardado(lista ? "Clase corregida" : "Clase guardada");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar la clase.");
    }
  };

  if (habilitado && [qZonas, qClases, qPersonas].some((q) => q.isError)) {
    return <Screen><ErrorCarga reintentar={() => {
      qZonas.refetch(); qClases.refetch(); qPersonas.refetch();
    }} /></Screen>;
  }
  if (habilitado && (cargandoZonas || cargandoClases || qPersonas.isPending)) {
    return <Screen><FilasCargando filas={5} /></Screen>;
  }
  if (!habilitado || (!cargandoZonas && activas.length === 0)) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Registro de clase" }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || !ministerio || (habilitado && cargandoZonas) ? (
            <FilasCargando filas={4} avatar={false} />
          ) : (
            <EstadoVacio
              icono={habilitado ? "school-outline" : "lock-closed-outline"}
              titulo={habilitado ? "No hay zonas activas" : "Solo para líderes y maestros"}
              detalle={
                habilitado
                  ? "Los líderes del ministerio tienen que armar las zonas primero."
                  : "La lista de cada clase la toman sus maestros y los líderes del ministerio."
              }
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  // Sin la reunión de hoy no hay a qué colgar la lista.
  if (!reunionId) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Registro de clase" }} />
        <View className="p-4 pt-5">
          <EstadoVacio
            icono="people-outline"
            titulo="Falta la reunión de hoy"
            detalle={
              permiso.esLider
                ? "Registrala con el tema y quiénes vinieron. Después cada zona toma su lista. Para corregir otra fecha, entrá al historial."
                : "Un líder tiene que registrarla antes de la clase. Después vas a poder tomar la lista de tu zona."
            }
            accion={
              permiso.esLider
                ? {
                    texto: "Registrar la reunión",
                    ejecutar: () =>
                      router.replace({ pathname: "/reunion/nueva", params: { origen: "ministerio", ministerioId } }),
                  }
                : { texto: qClases.isFetching ? "Actualizando…" : "Actualizar", ejecutar: () => void qClases.refetch() }
            }
          />
          {permiso.esLider && (
            <View className="mt-4 items-center">
              <LinkAction
                title="Ver historial"
                onPress={() => router.replace({ pathname: "/ministerio/clases", params: { id: ministerioId } })}
              />
            </View>
          )}
        </View>
      </Screen>
    );
  }

  if ((zonaId && !zona) || (reunionId && !clase) || (zona && clase && !editable)) {
    return (
      <Screen>
        <EstadoVacio icono="lock-closed-outline" titulo="Lista fuera de tu permiso"
          detalle="Podés cargar la clase de hoy de tu zona o una cobertura autorizada. Para corregir otra fecha, hablá con un líder."
          accion={{ texto: "Volver", ejecutar: () => router.back() }} />
      </Screen>
    );
  }
  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: "Registro de clase" }} />

      <Label className="mb-1.5">Zona</Label>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4" contentContainerStyle={{ gap: 8 }}>
        {activas.map((z) => (
          <Button
            key={z.id}
            title={permiso.propias.has(z.id) ? `${z.nombre} ★` : z.nombre}
            variant={z.id === zonaId ? "primary" : "outline"}
            size="sm"
            onPress={() => cambiarZona(z.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: z.id === zonaId }}
          />
        ))}
      </ScrollView>

      {clase ? (
        <View className="mb-4 px-1">
          <Muted>{fecha === hoy ? "Clase de hoy" : "Corregís una clase anterior"}</Muted>
          <Title>{formatFechaLarga(fecha)}</Title>
        </View>
      ) : null}

      {clase ? (
        <Card className="mb-4">
          <Muted>Tema</Muted>
          <Body className="mt-0.5">{clase.tema || "Sin tema cargado en la reunión"}</Body>
        </Card>
      ) : null}
      {lista ? (
        <Muted className="mb-4 px-1">Esta clase ya se registró: estás corrigiéndola.</Muted>
      ) : null}

      {fecha && fecha !== hoy ? (
        <Muted className="mb-4 px-1">Figuran los alumnos que estaban en la zona ese día.</Muted>
      ) : null}
      {enOtraZona > 0 ? (
        <Card className="mb-4" style={{ backgroundColor: colors.tertiaryContainer }}>
          <Muted style={{ color: colors.onTertiaryContainer }}>
            {enOtraZona === 1 ? "Un alumno ya figura" : `${enOtraZona} alumnos ya figuran`} en la lista de otra zona en
            esta reunión. Su asistencia se corrige en esa lista.
          </Muted>
        </Card>
      ) : null}

      {qNomina.isError && !qNomina.data ? (
        <ErrorCarga reintentar={() => void qNomina.refetch()} />
      ) : !listo ? (
        <FilasCargando filas={5} avatar={false} />
      ) : (
        <>
          <View className="mb-2 flex-row items-center justify-between px-1">
            <Label>
              Presentes · {cantPresentes} de {propios.length}
            </Label>
            {propios.length > 0 && (
              <LinkAction
                title={cantPresentes === propios.length ? "Ninguno" : "Todos"}
                onPress={() => {
                  setPresentes(cantPresentes === propios.length ? new Set() : new Set(propios.map((a) => a.id)));
                  setTocado(true);
                }}
              />
            )}
          </View>
          {alumnos.length === 0 ? (
            <EstadoVacio
              icono="happy-outline"
              titulo={fecha === hoy ? "La zona no tiene alumnos" : "La zona no tenía alumnos ese día"}
              detalle={
                fecha === hoy
                  ? "Sumá a los chicos desde la zona y después tomá lista."
                  : "Quien se inscribió después no figura en esta lista."
              }
            />
          ) : (
            <BloqueLista>
              {alumnos.map((a, i) => {
                if (a.otraZona) {
                  return (
                    <FilaLista
                      key={a.id}
                      primero={i === 0}
                      inicio={<Ionicons name="swap-horizontal" size={22} color={colors.outline} />}
                      titulo={a.nombre}
                      detalle={`Ya figura en ${a.otraZona}`}
                    />
                  );
                }
                const sel = presentes.has(a.id);
                return (
                  <FilaLista
                    key={a.id}
                    primero={i === 0}
                    inicio={
                      <Ionicons
                        name={sel ? "checkbox" : "square-outline"}
                        size={22}
                        color={sel ? colors.primary : colors.outline}
                      />
                    }
                    titulo={a.nombre}
                    onPress={() => alternar(presentes, setPresentes, a.id)}
                    accessibilityLabel={`${a.nombre}, ${sel ? "presente" : "ausente"}`}
                    accessibilityHint={sel ? "Lo marca ausente" : "Lo marca presente"}
                  />
                );
              })}
            </BloqueLista>
          )}

          <View className="mb-2 mt-6 flex-row items-center justify-between px-1">
            <Label>Dieron la clase · {maestros.size}</Label>
            {!verTodos && integrantes.length > opcionesMaestro.length && (
              <LinkAction title="Ver integrantes" onPress={() => setVerTodos(true)} />
            )}
          </View>
          {opcionesMaestro.length === 0 ? (
            <Muted className="px-1">
              La zona no tiene maestros fijos. Tocá «Ver integrantes» para anotar quién dio la clase.
            </Muted>
          ) : (
            <BloqueLista>
              {opcionesMaestro.map((m, i) => {
                const sel = maestros.has(m.id);
                return (
                  <FilaLista
                    key={m.id}
                    primero={i === 0}
                    inicio={
                      <Ionicons
                        name={sel ? "checkbox" : "square-outline"}
                        size={22}
                        color={sel ? colors.primary : colors.outline}
                      />
                    }
                    titulo={m.nombre}
                    detalle={fijos.has(m.id) ? "Maestro de la zona" : sel ? "Reemplazo" : undefined}
                    onPress={() => alternar(maestros, setMaestros, m.id)}
                    accessibilityLabel={`${m.nombre}, ${sel ? "dio la clase" : "no dio la clase"}`}
                  />
                );
              })}
            </BloqueLista>
          )}

          <View className="mb-2 mt-6 px-1">
            <Label>Ofrenda de la zona</Label>
          </View>
          <Field
            label="Monto"
            value={ofrenda}
            onChangeText={(t) => {
              setOfrenda(t);
              setTocado(true);
            }}
            placeholder="Vacío si no se juntó"
            keyboardType="decimal-pad"
            error={montoInvalido ? "Usá un monto como 1500,50" : undefined}
          />
          <Muted className="-mt-1 px-1">Lo que juntó esta zona. Cada zona carga la suya.</Muted>

          <View className="mt-6">
            <RichTextEditor
              label="Notas de la clase"
              valor={notas}
              onChange={(t) => {
                setNotas(t);
                setTocado(true);
              }}
              placeholder="Cómo fue la clase, qué quedó pendiente (opcional)"
            />
            <Muted className="-mt-2 px-1">Las ven los maestros de esta zona, quien la cubra hoy y los líderes.</Muted>
          </View>

          <View className="mt-6">
            <Button title="Guardar clase" onPress={onGuardar} loading={registrar.isPending} disabled={!listo} />
          </View>
        </>
      )}
    </KeyboardScrollView>
  );
}

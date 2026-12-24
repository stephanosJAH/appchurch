import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ComponentRef, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BotonFlotante } from "../../components/BotonFlotante";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { GrillaAsistencia } from "../../components/GrillaAsistencia";
import { SeccionDesplegable } from "../../components/SeccionDesplegable";
import { BuscadorPersonas } from "../../components/SelectorPersonas";
import {
  Button,
  Card,
  Field,
  KeyboardScrollView,
  Label,
  LinkAction,
  Muted,
  Screen,
  Skeleton,
  Title,
} from "../../components/ui";
import { useAuth } from "../../lib/auth";
import {
  useAgregarIntegrante,
  useCandidatosMinisterio,
  useCrearIntegranteMinisterio,
  useIntegrantesMinisterio,
  useMinisterio,
  useQuitarIntegrante,
  useReunionesMinisterioConAsistencia,
  useSoyLiderDe,
} from "../../lib/queries/ministerios";
import { colors } from "../../lib/theme";
import { IntegranteMinisterio, Sexo } from "../../lib/types";

// Roster de un ministerio, con la misma grilla de asistencia que los
// discípulos de un discipulado: quién viene a las reuniones, sumar gente del
// padrón, crear la ficha de quien todavía no está, y dar de baja a quien dejó
// de participar. El alta se abre solo con el botón flotante, como en
// discipulado/discipulos.tsx.
//
// Buscar en el padrón va por RPC (`candidatos_para_ministerio`) y no por una
// consulta a `miembros`: desde 0014 la RLS del padrón solo deja leer al admin y
// al discipulador de esa persona, y un líder de ministerio puede ser `miembro`.
// El `directorio` tampoco sirve como atajo — desde 0017 excluye a los menores
// de 18, justo la población de adolescentes y jóvenes.

function nombreCompleto(p: { nombre: string; apellido: string | null }): string {
  return `${p.nombre} ${p.apellido ?? ""}`.trim();
}

// Silueta de la grilla mientras llega el roster.
function Cargando() {
  return (
    <Card className="px-3.5 py-4">
      <Skeleton width="40%" height={18} />
      <Skeleton width="30%" height={11} style={{ marginTop: 8, marginBottom: 16 }} />
      {[0, 1, 2, 3].map((i) => (
        <View key={i} className="flex-row items-center gap-3 py-2.5">
          <Skeleton width={36} height={36} radius={18} />
          <Skeleton width="45%" height={13} />
        </View>
      ))}
    </Card>
  );
}

export default function IntegrantesMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ministerioId = String(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAdmin } = useAuth();
  const { soyLider, isLoading: cargandoPermiso } = useSoyLiderDe(ministerioId);
  const puedeGestionar = isAdmin || soyLider;

  const { data: ministerio } = useMinisterio(ministerioId);
  const {
    data: integrantes = [],
    isPending: cargandoRoster,
    isError: errorRoster,
    refetch: refetchRoster,
  } = useIntegrantesMinisterio(ministerioId, puedeGestionar);
  const { data: reuniones = [] } = useReunionesMinisterioConAsistencia(
    ministerioId,
    puedeGestionar
  );
  const agregar = useAgregarIntegrante(ministerioId);
  const crear = useCrearIntegranteMinisterio(ministerioId);
  const quitar = useQuitarIntegrante(ministerioId);

  const [busqueda, setBusqueda] = useState("");
  const {
    data: candidatos = [],
    isFetching,
    isPending,
    error: errorBusqueda,
  } = useCandidatosMinisterio(ministerioId, busqueda);
  // `isPending` además de `isFetching`, como en discipulado/discipulos.tsx: con
  // una key nueva la query todavía no arrancó en el primer render y, sin esto,
  // asomaba un frame de "no encontramos a nadie".
  const buscando = isFetching || (isPending && !errorBusqueda);

  // Agregar es primero buscar en el padrón y recién después crear, como en
  // discipulado/discipulos.tsx (0028): si la persona ya tiene ficha (otro
  // ministerio, un discipulado, su cuenta aprobada), crear otra la duplica y le
  // parte el historial. La ficha nueva se ofrece solo cuando la búsqueda de
  // verdad no encontró a nadie (la RPC filtra por umbral desde 0043), o si
  // quien carga dice explícitamente que no es ninguno de los que aparecieron.
  const [showAgregar, setShowAgregar] = useState(false);
  const [crearManual, setCrearManual] = useState(false);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [telefono, setTelefono] = useState("");
  // Sin valor por defecto: el ministerio no tiene un sexo del que tomarlo, y
  // uno precargado mal pasa desapercibido en la ficha del padrón.
  const [sexo, setSexo] = useState<Sexo | null>(null);
  const [nombreTocado, setNombreTocado] = useState(false);
  const [errores, setErrores] = useState<{ nombre?: string; sexo?: string }>({});

  const textoBuscado = busqueda.trim();
  // "No está en el padrón" solo si la búsqueda contestó. Si falló no se sabe
  // nada, y ofrecer el alta ahí es empujar al duplicado a ciegas.
  const sinCoincidencias =
    textoBuscado.length >= 2 && !buscando && !errorBusqueda && candidatos.length === 0;
  const mostrarAlta = (crearManual || sinCoincidencias) && !errorBusqueda;

  // Mientras nadie toque los campos, la ficha se llama como lo buscado: la
  // primera palabra es el nombre; el resto, el apellido.
  useEffect(() => {
    if (nombreTocado) return;
    const [n = "", ...resto] = textoBuscado.replace(/\s+/g, " ").split(" ");
    setNombre(n);
    setApellido(resto.join(" "));
  }, [textoBuscado, nombreTocado]);

  const activos = integrantes.filter((i) => i.activo);
  const salieron = integrantes.length - activos.length;

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const conBoton = puedeGestionar && !showAgregar;
  // El alta se arma arriba de todo: si se abre con la lista desplazada, se
  // vuelve arriba para que el buscador quede a la vista.
  const abrirAlta = () => {
    setShowAgregar(true);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  const cerrarAgregar = () => {
    setShowAgregar(false);
    setCrearManual(false);
    setBusqueda("");
    setNombre("");
    setApellido("");
    setTelefono("");
    setSexo(null);
    setNombreTocado(false);
    setErrores({});
  };

  const onAgregar = async (miembroId: string) => {
    try {
      await agregar.mutateAsync(miembroId);
      cerrarAgregar();
      confirmarGuardado("Integrante sumado");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo sumar a esta persona.");
    }
  };

  const onQuitar = (i: IntegranteMinisterio) => {
    Alert.alert(
      "Quitar del ministerio",
      `¿Sacar a ${nombreCompleto(i)} de ${ministerio?.nombre ?? "este ministerio"}? Su historial de asistencia se conserva y podés volver a sumarlo.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Quitar",
          style: "destructive",
          onPress: () =>
            quitar.mutate(i.miembro_id, {
              onSuccess: () => confirmarGuardado("Quitado del ministerio"),
              onError: (e: any) =>
                Alert.alert("Error", e.message ?? "No se pudo quitar del ministerio."),
            }),
        },
      ]
    );
  };

  const onCrear = async () => {
    const faltan = {
      nombre: nombre.trim() ? undefined : "Ingresá al menos el nombre.",
      sexo: sexo ? undefined : "Elegí masculino o femenino para crear la ficha.",
    };
    setErrores(faltan);
    if (faltan.nombre || faltan.sexo || !sexo) return;
    try {
      await crear.mutateAsync({
        nombre: nombre.trim(),
        apellido: apellido.trim() || null,
        sexo,
        telefono: telefono.trim() || null,
      });
      cerrarAgregar();
      confirmarGuardado("Integrante agregado");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo crear la ficha.");
    }
  };

  if (!puedeGestionar) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Integrantes" }} />
        <View className="p-4 pt-5">
          {cargandoPermiso ? (
            <Cargando />
          ) : (
            <EstadoVacio
              icono="lock-closed-outline"
              titulo="Solo para sus líderes"
              detalle="El roster de un ministerio lo gestionan sus líderes."
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <View className="flex-1">
      <Stack.Screen options={{ title: ministerio?.nombre ?? "Integrantes" }} />
      <KeyboardScrollView
        ref={scroll}
        contentContainerStyle={{ paddingTop: 20, paddingBottom: insets.bottom + (conBoton ? 96 : 32) }}
      >
        {showAgregar && (
          <Animated.View
            entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
            exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
            style={{ marginBottom: 24 }}
          >
            <View className="mb-3 flex-row items-end justify-between px-1">
              <Title style={{ fontSize: 18, lineHeight: 24 }}>Agregar integrante</Title>
              <LinkAction title="Cancelar" onPress={cerrarAgregar} />
            </View>
            <BuscadorPersonas
              busqueda={busqueda}
              onBusqueda={(t) => {
                setBusqueda(t);
                setCrearManual(false);
              }}
              candidatos={candidatos.map((c) => ({
                id: c.id,
                nombre: nombreCompleto(c),
                detalle: c.telefono_parcial,
              }))}
              onAgregar={(p) => onAgregar(p.id)}
              placeholder="Buscar en el padrón por nombre o teléfono"
              minCaracteres={2}
              ayuda="Escribí al menos dos letras. Si la persona ya está en el padrón, sumala desde acá: conserva su ficha y su historial."
              buscando={buscando}
              error={
                errorBusqueda
                  ? `No se pudo buscar en el padrón: ${errorBusqueda.message}. Probá de nuevo antes de crear una ficha; si la persona ya existe, una nueva la duplica.`
                  : null
              }
              agregando={agregar.isPending}
              sinResultados={`Nadie activo del padrón coincide con «${textoBuscado}» (quien ya está en el ministerio no aparece, y quien fue dado de baja de la iglesia tampoco).`}
              autoFocus
            >
              {candidatos.length > 0 && !crearManual && (
                <View className="mb-3">
                  <Button
                    title="No es ninguno: crear ficha nueva"
                    variant="ghost"
                    size="sm"
                    onPress={() => setCrearManual(true)}
                  />
                </View>
              )}

              {/* Alta de una ficha nueva: solo si la búsqueda no la encontró */}
              <SeccionDesplegable abierta={mostrarAlta}>
                <Card>
                  <Muted className="mb-3">Se crea una ficha nueva en el padrón:</Muted>
                  <Field
                    label="Nombre"
                    value={nombre}
                    onChangeText={(t) => {
                      setNombreTocado(true);
                      setNombre(t);
                      if (t.trim()) setErrores((e) => ({ ...e, nombre: undefined }));
                    }}
                    autoCapitalize="words"
                    error={errores.nombre}
                  />
                  <Field
                    label="Apellido"
                    value={apellido}
                    onChangeText={(t) => {
                      setNombreTocado(true);
                      setApellido(t);
                    }}
                    placeholder="Opcional"
                    autoCapitalize="words"
                  />
                  <Field
                    label="Teléfono"
                    value={telefono}
                    onChangeText={setTelefono}
                    placeholder="Opcional"
                    keyboardType="phone-pad"
                  />
                  <Label className="mb-1.5">Sexo</Label>
                  <View className="flex-row gap-2" accessibilityRole="radiogroup">
                    {(["M", "F"] as Sexo[]).map((s) => (
                      <View key={s} className="flex-1">
                        <Button
                          title={s === "M" ? "Masculino" : "Femenino"}
                          variant={sexo === s ? "primary" : "outline"}
                          size="sm"
                          onPress={() => {
                            setSexo(s);
                            setErrores((e) => ({ ...e, sexo: undefined }));
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: sexo === s }}
                        />
                      </View>
                    ))}
                  </View>
                  {errores.sexo ? (
                    <Animated.View
                      entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}
                      exiting={FadeOut.duration(100).reduceMotion(ReduceMotion.System)}
                    >
                      <Muted className="mt-1.5" style={{ color: colors.error }} accessibilityLiveRegion="polite">
                        {errores.sexo}
                      </Muted>
                    </Animated.View>
                  ) : null}
                  <Muted className="mb-3 mt-4">
                    Se crea una ficha en el padrón de la iglesia y se suma al ministerio. El
                    resto de los datos los completa después un admin, su discipulador, o
                    la persona desde «Mis datos».
                  </Muted>
                  <Button title="Crear y sumar" onPress={onCrear} loading={crear.isPending} />
                </Card>
              </SeccionDesplegable>
            </BuscadorPersonas>
          </Animated.View>
        )}

        <View className="mb-2 px-1">
          <Label>Integrantes · {activos.length}</Label>
        </View>

        {/* Roster actual, con su asistencia */}
        {cargandoRoster ? (
          <Cargando />
        ) : errorRoster && integrantes.length === 0 ? (
          <ErrorCarga reintentar={() => void refetchRoster()} />
        ) : activos.length === 0 ? (
          <EstadoVacio
            icono="people-outline"
            titulo="Todavía no hay integrantes"
            detalle="Sumá a quienes participan del ministerio para registrar su asistencia en cada reunión."
            accion={!showAgregar ? { texto: "Agregar integrante", ejecutar: abrirAlta } : undefined}
          />
        ) : (
          <GrillaAsistencia
            reuniones={reuniones}
            encabezado="Integrante"
            filas={activos.map((i) => ({
              key: i.miembro_id,
              miembroId: i.miembro_id,
              nombre: i.nombre,
              apellido: i.apellido,
              aviso: i.miembro_activo === false ? "Dado de baja de la iglesia" : null,
            }))}
            // La ficha completa solo la puede leer el admin (RLS de `miembros`,
            // 0014); a un líder `miembro` lo llevaría a una pantalla vacía.
            onPress={
              isAdmin
                ? (f) => router.push({ pathname: "/miembro/[id]", params: { id: f.miembroId } })
                : undefined
            }
            onQuitar={(f) => {
              const i = activos.find((a) => a.miembro_id === f.miembroId);
              if (i) onQuitar(i);
            }}
          />
        )}

        {salieron > 0 ? (
          <Muted className="mt-3 px-1">
            {salieron} {salieron === 1 ? "persona salió" : "personas salieron"} del ministerio.
            Siguen figurando en las reuniones donde estuvieron; podés volver a sumarlas con el
            botón de agregar.
          </Muted>
        ) : null}

        <View className="mt-6 flex-row items-start gap-2 rounded-lg bg-surface-low p-3">
          <Ionicons name="lock-closed-outline" size={15} color={colors.outline} />
          <Muted className="flex-1">
            Del padrón solo ves nombre, apellido y —si la persona lo permitió— su
            teléfono. La ficha completa la ve su discipulador o un admin.
          </Muted>
        </View>
      </KeyboardScrollView>
      {conBoton && (
        <BotonFlotante etiqueta="Agregar integrante" icono="person-add-outline" onPress={abrirAlta} />
      )}
    </View>
  );
}

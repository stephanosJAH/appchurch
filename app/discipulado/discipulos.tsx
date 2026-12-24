import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ComponentRef, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { useAuth } from "../../lib/auth";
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
  Skeleton,
  Title,
} from "../../components/ui";
import { diasHastaCumple, etiquetaCumple } from "../../lib/date";
import { colors } from "../../lib/theme";
import { Sexo } from "../../lib/types";
import { useDiscipulado } from "../../lib/queries/discipulados";
import {
  useAgregarDiscipuloNuevo,
  useAgregarParticipacion,
  useCandidatosDiscipulado,
  useDesasociarParticipacion,
  useParticipaciones,
} from "../../lib/queries/participaciones";
import { useReunionesConAsistencia } from "../../lib/queries/reuniones";

// Roster completo de un discipulado: quién viene a las reuniones, alta
// (buscando primero en el padrón) y baja. Se llega desde el resumen del grupo
// (discipulado/[id]), con `agregar=1` cuando se tocó "Agregar" para abrir
// directo el buscador. El alta se abre solo con el botón flotante.
export default function DiscipulosDelGrupo() {
  const { id, agregar: abrirAgregar } = useLocalSearchParams<{ id: string; agregar?: string }>();
  const router = useRouter();
  const { isAdmin, profile } = useAuth();
  const discipuladoId = String(id);

  const { data: discipulado } = useDiscipulado(discipuladoId);
  // Puede gestionar el grupo el admin o el discipulador a cargo del mismo.
  const canManage = isAdmin || (!!profile && profile.id === discipulado?.discipulador_id);
  const {
    data: participaciones = [],
    isPending: cargandoRoster,
    isError: errorRoster,
    refetch: refetchRoster,
  } = useParticipaciones(discipuladoId);
  const { data: reuniones = [] } = useReunionesConAsistencia(discipuladoId);
  const agregar = useAgregarDiscipuloNuevo(discipuladoId);
  const sumar = useAgregarParticipacion(discipuladoId);
  const desasociar = useDesasociarParticipacion();

  // Baja lógica (`participaciones.activo = false`): la ficha y el historial de
  // asistencia quedan, y se la puede volver a sumar desde «+ Agregar». Es la
  // misma acción que el botón «Quitar» de la ficha del miembro.
  const onQuitar = (participacionId: string, nombreCompleto: string) => {
    Alert.alert(
      "Quitar del discipulado",
      `¿Sacar a ${nombreCompleto} del grupo? Su historial de asistencia se conserva y podés volver a sumarlo.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Quitar",
          style: "destructive",
          onPress: () =>
            desasociar.mutate(participacionId, {
              onSuccess: () => confirmarGuardado("Quitado del grupo"),
              onError: (e: any) =>
                Alert.alert("Error", e.message ?? "No se pudo quitar del discipulado."),
            }),
        },
      ]
    );
  };

  // Agregar un discípulo es primero buscarlo en el padrón y recién después
  // crearlo: si la persona ya tiene ficha (otro grupo, un ministerio, su
  // cuenta aprobada), crear una nueva la duplica y le parte el historial.
  const [showForm, setShowForm] = useState(abrirAgregar === "1");
  const [busqueda, setBusqueda] = useState("");
  const [crearManual, setCrearManual] = useState(false);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo>("M");
  const [nombreTocado, setNombreTocado] = useState(false);
  const [errorNombre, setErrorNombre] = useState<string | undefined>();

  const {
    data: candidatos = [],
    isFetching,
    isPending,
    error: errorBusqueda,
  } = useCandidatosDiscipulado(discipuladoId, busqueda);
  const textoBuscado = busqueda.trim();
  // `isPending` además de `isFetching`: con una key nueva (cada tecla lo es) la
  // query todavía no arrancó en el primer render, y sin esto el alta aparecía
  // un frame como si no hubiera coincidencias.
  const buscando = isFetching || (isPending && !errorBusqueda);
  // "No está en el padrón" solo si la búsqueda de verdad contestó. Si falló, no
  // se sabe nada: ofrecer el alta ahí es empujar al duplicado a ciegas.
  const sinCoincidencias =
    textoBuscado.length >= 2 && !buscando && !errorBusqueda && candidatos.length === 0;
  const mostrarAlta = (crearManual || sinCoincidencias) && !errorBusqueda;

  // Mientras nadie toque los campos, la ficha a crear se llama como lo tipeado
  // en el buscador: "no está en el padrón" y "cargala con ese nombre" son el
  // mismo gesto. La primera palabra es el nombre; el resto, el apellido.
  useEffect(() => {
    if (nombreTocado) return;
    const [n = "", ...resto] = textoBuscado.replace(/\s+/g, " ").split(" ");
    setNombre(n);
    setApellido(resto.join(" "));
  }, [textoBuscado, nombreTocado]);

  const cerrarAgregar = () => {
    setShowForm(false);
    setBusqueda("");
    setCrearManual(false);
    setNombre("");
    setApellido("");
    setSexo("M");
    setNombreTocado(false);
    setErrorNombre(undefined);
  };

  // Ya está en el padrón: solo se suma la participación, la ficha no se toca.
  const onSumar = async (miembroId: string) => {
    try {
      await sumar.mutateAsync(miembroId);
      cerrarAgregar();
      confirmarGuardado("Discípulo sumado al grupo");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo sumar a esta persona.");
    }
  };

  const onAgregar = async () => {
    if (!nombre.trim()) {
      setErrorNombre("Ingresá al menos el nombre.");
      return;
    }
    try {
      await agregar.mutateAsync({ nombre: nombre.trim(), apellido: apellido.trim() || null, sexo });
      cerrarAgregar();
      confirmarGuardado("Discípulo agregado");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo agregar el discípulo.");
    }
  };

  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const conBoton = canManage && !showForm;
  // El alta se arma arriba de todo: si se abre con la lista desplazada, se
  // vuelve arriba para que el buscador quede a la vista.
  const abrirAlta = () => {
    setShowForm(true);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const silueta = (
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

  return (
    <View className="flex-1">
    <KeyboardScrollView
      ref={scroll}
      contentContainerStyle={{ paddingTop: 20, paddingBottom: insets.bottom + (conBoton ? 96 : 32) }}
    >
      {canManage && showForm && (
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(120).reduceMotion(ReduceMotion.System)}
          style={{ marginBottom: 24 }}
        >
          <View className="mb-3 flex-row items-end justify-between px-1">
            <Title style={{ fontSize: 18, lineHeight: 24 }}>Agregar discípulo</Title>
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
              nombre: `${c.nombre} ${c.apellido ?? ""}`.trim(),
              detalle: c.telefono_parcial,
              yaEsta: c.ya_participa,
            }))}
            onAgregar={(p) => onSumar(p.id)}
            placeholder="Buscar en el padrón por nombre o teléfono"
            minCaracteres={2}
            ayuda="Escribí al menos dos letras. Si la persona ya está en el padrón, sumala desde acá: conserva su ficha y su historial."
            buscando={buscando}
            error={
              errorBusqueda
                ? `No se pudo buscar en el padrón: ${errorBusqueda.message}. Probá de nuevo antes de crear una ficha; si la persona ya existe, una nueva la duplica.`
                : null
            }
            agregando={sumar.isPending}
            sinResultados={`Nadie activo del padrón coincide con «${textoBuscado}» (quien ya está en el grupo aparece marcado, y quien fue dado de baja de la iglesia no aparece).`}
            autoFocus={abrirAgregar === "1"}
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

            <SeccionDesplegable abierta={mostrarAlta}>
              <Card>
                <Muted className="mb-3">Se crea una ficha nueva en el padrón:</Muted>
                <Field
                  label="Nombre"
                  value={nombre}
                  onChangeText={(t) => {
                    setNombreTocado(true);
                    setNombre(t);
                    if (t.trim()) setErrorNombre(undefined);
                  }}
                  placeholder="Nombre"
                  autoCapitalize="words"
                  error={errorNombre}
                />
                <Field
                  label="Apellido"
                  value={apellido}
                  onChangeText={(t) => {
                    setNombreTocado(true);
                    setApellido(t);
                  }}
                  placeholder="Apellido (opcional)"
                  autoCapitalize="words"
                />
                <Label className="mb-1.5">Sexo</Label>
                <View className="mb-4 flex-row gap-2" accessibilityRole="radiogroup">
                  {(["M", "F"] as Sexo[]).map((s) => (
                    <View key={s} className="flex-1">
                      <Button
                        title={s === "M" ? "Masculino" : "Femenino"}
                        variant={sexo === s ? "primary" : "outline"}
                        size="sm"
                        onPress={() => setSexo(s)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sexo === s }}
                      />
                    </View>
                  ))}
                </View>
                <Button title="Guardar discípulo" onPress={onAgregar} loading={agregar.isPending} />
              </Card>
            </SeccionDesplegable>
          </BuscadorPersonas>
        </Animated.View>
      )}

      <View className="mb-2 px-1">
        <Label>Discípulos · {participaciones.length}</Label>
      </View>

      {cargandoRoster ? (
        silueta
      ) : errorRoster && participaciones.length === 0 ? (
        <ErrorCarga reintentar={() => void refetchRoster()} />
      ) : participaciones.length === 0 ? (
        <EstadoVacio
          icono="people-outline"
          titulo="Todavía no hay discípulos"
          detalle={
            canManage
              ? "Sumá a quienes vienen al grupo para registrar su asistencia en cada reunión."
              : "Cuando se sumen personas al grupo, vas a ver acá su asistencia."
          }
          accion={canManage && !showForm ? { texto: "Agregar discípulo", ejecutar: abrirAlta } : undefined}
        />
      ) : (
        <GrillaAsistencia
          reuniones={reuniones}
          encabezado="Discípulo"
          filas={participaciones.map((p) => {
            const diasCumple = diasHastaCumple(p.miembro?.fecha_nacimiento);
            const cumpleProximo = diasCumple != null && diasCumple <= 14;
            return {
              key: p.id,
              miembroId: p.miembro_id,
              nombre: p.miembro?.nombre,
              apellido: p.miembro?.apellido,
              icono: cumpleProximo ? (
                <Ionicons name="gift-outline" size={14} color={colors.cumple} />
              ) : null,
              accesibilidad: cumpleProximo && diasCumple != null
                ? `cumple ${etiquetaCumple(diasCumple).toLowerCase()}`
                : null,
            };
          })}
          onPress={(f) => router.push({ pathname: "/miembro/[id]", params: { id: f.miembroId } })}
          onQuitar={
            canManage
              ? (f) =>
                  onQuitar(
                    f.key,
                    `${f.nombre ?? ""} ${f.apellido ?? ""}`.trim() || "esta persona"
                  )
              : undefined
          }
        />
      )}
    </KeyboardScrollView>
    {conBoton && (
      <BotonFlotante etiqueta="Agregar discípulo" icono="person-add-outline" onPress={abrirAlta} />
    )}
    </View>
  );
}

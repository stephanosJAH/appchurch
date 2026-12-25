import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useEffect, useMemo, useState } from "react";
import { Alert, BackHandler, Platform, ScrollView, Text, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmarGuardado } from "../components/Confirmacion";
import { ErrorCarga, EstadoVacio, SinResultados } from "../components/EstadoVacio";
import { Pulsable } from "../components/Movimiento";
import {
  Avatar,
  Body,
  Button,
  Card,
  Field,
  KeyboardScrollView,
  Label,
  Muted,
  Screen,
  Skeleton,
  Title,
} from "../components/ui";
import { dateToFecha, fechaLabel, fechaToDate, formatFechaCorta } from "../lib/date";
import {
  useBuscarPadronParaAprobar,
  useCandidatosParaPerfil,
  usePendientes,
  useResolverIdentidad,
} from "../lib/queries/profiles";
import { cardShadow, colors, fonts } from "../lib/theme";
import { Profile, Sexo } from "../lib/types";

// Aprobación de cuentas pendientes. Accesible para obreros y admins (RLS).
//
// La aprobación ES la resolución de identidad (0018), no un simple toggle:
// la mayoría de quienes se registran ya están en el padrón (los cargó su
// discipulador antes de que existiera el login), así que activar sin
// enlazar terminaba creando una ficha duplicada la primera vez que la
// persona autoeditaba sus datos (app/mis-datos.tsx). Acá el obrero, que conoce a la
// persona, la enlaza a su ficha existente o carga una nueva — nunca hay un
// camino para habilitar sin resolver quién es.

const entrada = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

// Para buscar sin que importen mayúsculas ni tildes ("jose" encuentra "José").
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Los pasos (lista → candidatos → ficha nueva) viven en la misma ruta: el botón
// atrás de Android vuelve al paso anterior en vez de salir de la pantalla.
function useVolverConAtras(volver: () => void) {
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      volver();
      return true;
    });
    return () => sub.remove();
  }, [volver]);
}

function Volver({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pulsable
      tipo="boton"
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      className="mb-4 flex-row items-center gap-1 self-start py-1"
    >
      <Ionicons name="chevron-back" size={18} color={colors.primary} />
      <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 14, color: colors.primary }}>{texto}</Text>
    </Pulsable>
  );
}

// Filas fantasma dentro de una superficie, como el listado real.
function FilasCargando({ cantidad = 3 }: { cantidad?: number }) {
  return (
    <Card className="px-4 py-0">
      {Array.from({ length: cantidad }, (_, i) => (
        <View
          key={i}
          className="flex-row items-center gap-3 py-3.5"
          style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
        >
          <Skeleton width={42} height={42} radius={21} />
          <View className="flex-1">
            <Skeleton width="55%" height={13} />
            <Skeleton width="35%" height={11} style={{ marginTop: 8 }} />
          </View>
        </View>
      ))}
    </Card>
  );
}

// Encabezado de la cuenta que se está resolviendo, compartido por los dos pasos.
function CuentaPendiente({ profile }: { profile: Profile }) {
  return (
    <Card className="flex-row items-center gap-3" style={cardShadow}>
      <Avatar name={profile.nombre_completo} size={48} tone="gold" />
      <View className="flex-1">
        <Title numberOfLines={1} style={{ fontSize: 18, lineHeight: 24 }}>
          {profile.nombre_completo ?? "Sin nombre"}
        </Title>
        <Muted numberOfLines={1}>
          {profile.username ? `@${profile.username}` : "Sin usuario"} · se registró el{" "}
          {formatFechaCorta(profile.created_at.slice(0, 10))}
        </Muted>
      </View>
    </Card>
  );
}

export default function Aprobaciones() {
  const insets = useSafeAreaInsets();
  const { data: pendientes = [], isPending, isError, refetch } = usePendientes();
  const [resolviendo, setResolviendo] = useState<Profile | null>(null);
  // La búsqueda queda puesta al volver de identificar a alguien.
  const [busqueda, setBusqueda] = useState("");
  const visibles = useMemo(() => {
    const t = sinTildes(busqueda.trim());
    if (!t) return pendientes;
    return pendientes.filter((p) =>
      sinTildes(`${p.nombre_completo ?? ""} ${p.username ?? ""}`).includes(t)
    );
  }, [pendientes, busqueda]);

  if (resolviendo) {
    return <ResolverIdentidad profile={resolviendo} onVolver={() => setResolviendo(null)} />;
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View className="mb-2 px-1">
          <Label>Cuentas pendientes{isPending ? "" : ` · ${pendientes.length}`}</Label>
        </View>

        {isPending ? (
          <FilasCargando />
        ) : isError && pendientes.length === 0 ? (
          <ErrorCarga reintentar={() => void refetch()} />
        ) : pendientes.length === 0 ? (
          <EstadoVacio
            icono="checkmark-done-outline"
            titulo="No hay cuentas esperando"
            detalle="Cuando alguien se registre, vas a poder identificarlo y habilitarlo desde acá."
          />
        ) : (
          <>
            <Muted className="mb-3 px-1">
              Tocá una cuenta para identificar a la persona y habilitarla.
            </Muted>
            <Field
              icon="search-outline"
              placeholder="Buscar por nombre o usuario"
              value={busqueda}
              onChangeText={setBusqueda}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel="Buscar cuentas pendientes por nombre o usuario"
              rightIcon={busqueda ? "close-circle" : undefined}
              onRightIconPress={() => setBusqueda("")}
            />
            {visibles.length === 0 ? (
              <SinResultados limpiar={() => setBusqueda("")} />
            ) : (
            <Card className="px-4 py-0">
              {visibles.map((p, i) => (
                <Pulsable
                  key={p.id}
                  onPress={() => setResolviendo(p)}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.nombre_completo ?? "Sin nombre"}, ${p.username ?? "sin usuario"}`}
                  accessibilityHint="Abre los candidatos del padrón"
                  className="flex-row items-center gap-3 py-3.5"
                  style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
                >
                  <Avatar name={p.nombre_completo} size={42} tone="gold" />
                  <View className="flex-1">
                    <Body className="text-ink" numberOfLines={1}>
                      {p.nombre_completo ?? "Sin nombre"}
                    </Body>
                    <Muted numberOfLines={1}>
                      {p.username ? `@${p.username}` : "Sin usuario"} ·{" "}
                      {formatFechaCorta(p.created_at.slice(0, 10))}
                    </Muted>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.tertiary} />
                </Pulsable>
              ))}
            </Card>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

// Una ficha del padrón que puede ser la de esta cuenta: viene de los
// candidatos automáticos o de la búsqueda.
type FichaPadron = {
  id: string;
  nombre: string;
  apellido: string | null;
  telefono_parcial: string | null;
  activo?: boolean;
};

function FilaFicha({
  ficha,
  primera,
  cargando,
  bloqueada,
  onEnlazar,
}: {
  ficha: FichaPadron;
  primera: boolean;
  cargando: boolean;
  bloqueada: boolean;
  onEnlazar: () => void;
}) {
  const nombre = `${ficha.nombre} ${ficha.apellido ?? ""}`.trim();
  return (
    <View
      className="flex-row items-center gap-3 py-3.5"
      style={primera ? undefined : { borderTopWidth: 1, borderTopColor: colors.hairline }}
    >
      <Avatar name={ficha.nombre} size={38} tone={ficha.activo === false ? "gold" : "navy"} />
      <View className="flex-1">
        <Body className="text-ink" numberOfLines={1}>
          {nombre}
        </Body>
        {ficha.telefono_parcial ? (
          <View className="mt-0.5 flex-row items-center gap-1">
            <Ionicons name="call-outline" size={13} color={colors.outline} />
            <Muted>{ficha.telefono_parcial}</Muted>
          </View>
        ) : null}
        {/* Se muestra igual (0022/0049): si volvió, se enlaza y un admin la reactiva */}
        {ficha.activo === false ? <Muted>Dado de baja de la iglesia</Muted> : null}
      </View>
      <Button
        title="Es esta persona"
        size="sm"
        variant="outline"
        onPress={onEnlazar}
        loading={cargando}
        disabled={bloqueada}
        accessibilityLabel={`Es ${nombre}: enlazar y habilitar`}
      />
    </View>
  );
}

// Candidatos del padrón para una cuenta pendiente, búsqueda libre en el padrón
// (por si la ficha no salió entre los candidatos) y fallback de ficha nueva.
function ResolverIdentidad({ profile, onVolver }: { profile: Profile; onVolver: () => void }) {
  const insets = useSafeAreaInsets();
  const sugeridos = useCandidatosParaPerfil(profile.id);
  const [busqueda, setBusqueda] = useState("");
  const texto = busqueda.trim();
  const buscando = texto.length >= 2;
  const resultados = useBuscarPadronParaAprobar(busqueda);
  const resolver = useResolverIdentidad();
  const [creandoFicha, setCreandoFicha] = useState(false);
  useVolverConAtras(creandoFicha ? () => setCreandoFicha(false) : onVolver);

  const enlazar = (c: FichaPadron) => {
    const nombreCompleto = `${c.nombre} ${c.apellido ?? ""}`.trim();
    Alert.alert(
      "Confirmar identidad",
      `¿${profile.nombre_completo ?? "Esta cuenta"} es ${nombreCompleto}? Vas a enlazar su cuenta a esa ficha del padrón y habilitarla.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Sí, es esta persona",
          onPress: async () => {
            try {
              await resolver.mutateAsync({ profileId: profile.id, miembroId: c.id });
              confirmarGuardado("Cuenta habilitada");
              onVolver();
            } catch (e: any) {
              Alert.alert("Error", e.message ?? "No se pudo enlazar la cuenta.");
            }
          },
        },
      ]
    );
  };

  if (creandoFicha) {
    return (
      <CrearFichaYActivar profile={profile} onCancelar={() => setCreandoFicha(false)} onListo={onVolver} />
    );
  }

  // Qué candidato se está enlazando, para mostrar la carga solo en su fila.
  const enlazandoId =
    resolver.isPending && resolver.variables && "miembroId" in resolver.variables
      ? resolver.variables.miembroId
      : null;

  // Con texto escrito manda la búsqueda; sin texto, los candidatos automáticos.
  const consulta = buscando ? resultados : sugeridos;
  const lista: FichaPadron[] = consulta.data ?? [];
  const cargando = consulta.isPending && !consulta.isError;

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 12, paddingBottom: insets.bottom + 32 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Volver texto="Volver a la lista" onPress={onVolver} />
        <CuentaPendiente profile={profile} />

        <View className="mb-2 mt-6 px-1">
          <Label>{buscando ? "Búsqueda en el padrón" : "Candidatos del padrón"}</Label>
        </View>

        <Field
          icon="search-outline"
          placeholder="Buscar en el padrón por nombre o teléfono"
          value={busqueda}
          onChangeText={setBusqueda}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar en el padrón por nombre o teléfono"
          rightIcon={busqueda ? "close-circle" : undefined}
          onRightIconPress={() => setBusqueda("")}
        />

        {cargando ? (
          <FilasCargando cantidad={2} />
        ) : consulta.isError ? (
          // Sin respuesta del padrón no se ofrece crear la ficha: sería empujar
          // a duplicar a alguien que quizá ya está cargado.
          <ErrorCarga reintentar={() => void consulta.refetch()} />
        ) : (
          <Animated.View key={buscando ? "busqueda" : "sugeridos"} entering={entrada}>
            {lista.length > 0 ? (
              <>
                <Muted className="mb-3 px-1">
                  {buscando
                    ? `Fichas que coinciden con «${texto}». Quien ya tiene cuenta no aparece.`
                    : "¿Es alguna de estas personas? Si no la ves, buscala por nombre o teléfono."}
                </Muted>
                <Card className="px-4 py-0" style={consulta.isFetching ? { opacity: 0.6 } : undefined}>
                  {lista.map((c, i) => (
                    <FilaFicha
                      key={c.id}
                      ficha={c}
                      primera={i === 0}
                      cargando={enlazandoId === c.id}
                      bloqueada={resolver.isPending}
                      onEnlazar={() => enlazar(c)}
                    />
                  ))}
                </Card>
              </>
            ) : buscando ? (
              <EstadoVacio
                icono="search-outline"
                titulo="Sin coincidencias"
                detalle={`Nadie del padrón sin cuenta coincide con «${texto}». Probá con el apellido o el teléfono, o cargá su ficha nueva.`}
                accion={{ texto: "Ver los candidatos sugeridos", ejecutar: () => setBusqueda("") }}
              />
            ) : (
              <EstadoVacio
                icono="search-outline"
                titulo="Sin candidatos sugeridos"
                detalle="No encontramos a nadie parecido al nombre con que se registró. Buscala arriba por nombre o teléfono antes de cargar una ficha nueva."
              />
            )}

            {/* El alta de ficha es la otra mitad de la resolución de identidad,
                no un escape secundario: cuando el padrón no tiene a nadie
                parecido es LA acción de la pantalla, y se muestra como tal.
                Mientras la búsqueda corre, o si falló, no aparece — ofrecer
                "crear" antes de saber si ya existe es justo cómo se llega a la
                ficha duplicada que 0018 vino a evitar. */}
            <View className="mt-6">
              {lista.length > 0 ? (
                <Muted className="mb-2 px-1">¿No es ninguna de estas personas?</Muted>
              ) : null}
              <Button
                title="Crear ficha nueva"
                variant={lista.length > 0 ? "outline" : "primary"}
                icon="person-add-outline"
                onPress={() => setCreandoFicha(true)}
                disabled={resolver.isPending}
              />
              <Muted className="mt-2 px-1">
                Se carga en el padrón y la cuenta queda enlazada a esa ficha.
              </Muted>
            </View>
          </Animated.View>
        )}
      </ScrollView>
    </Screen>
  );
}

// Fallback: la persona de verdad no está en el padrón. Se carga la ficha
// mínima (mismos campos editables que app/mis-datos.tsx) y se enlaza+activa
// en el mismo paso (resolver_identidad_pendiente con p_miembro_id = null).
function CrearFichaYActivar({
  profile,
  onCancelar,
  onListo,
}: {
  profile: Profile;
  onCancelar: () => void;
  onListo: () => void;
}) {
  const insets = useSafeAreaInsets();
  const resolver = useResolverIdentidad();
  const [nombre, setNombre] = useState(profile.nombre_completo ?? "");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo>("M");
  const [nacimiento, setNacimiento] = useState(""); // "YYYY-MM-DD" | ""
  const [telefono, setTelefono] = useState("");
  const [showPicker, setShowPicker] = useState(false);

  const [validarNombre, setValidarNombre] = useState(false);
  const onCrear = async () => {
    setValidarNombre(true);
    if (!nombre.trim()) return;
    try {
      await resolver.mutateAsync({
        profileId: profile.id,
        nuevaFicha: {
          nombre: nombre.trim(),
          apellido: apellido.trim() || null,
          sexo,
          fecha_nacimiento: nacimiento || null,
          telefono: telefono.trim() || null,
        },
      });
      confirmarGuardado("Ficha creada y cuenta habilitada");
      onListo();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo crear la ficha.");
    }
  };

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 12, paddingBottom: insets.bottom + 32 }}>
      <Volver texto="Volver a los candidatos" onPress={onCancelar} />
      <CuentaPendiente profile={profile} />

      <View className="mb-2 mt-6 px-1">
        <Label>Ficha nueva del padrón</Label>
      </View>
      <Card>
        <Field
          label="Nombre"
          value={nombre}
          error={validarNombre && !nombre.trim() ? "Ingresá el nombre." : undefined}
          onChangeText={setNombre}
          autoCapitalize="words"
        />
        <Field
          label="Apellido"
          value={apellido}
          onChangeText={setApellido}
          autoCapitalize="words"
          placeholder="Opcional"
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

        <Label className="mb-1.5">Cumpleaños</Label>
        <View className="mb-4 flex-row items-center gap-2">
          <Pulsable
            tipo="boton"
            onPress={() => setShowPicker(true)}
            accessibilityRole="button"
            accessibilityLabel={`Cumpleaños: ${nacimiento ? fechaLabel(nacimiento) : "sin cargar"}. Tocá para elegirlo.`}
            className="flex-1 flex-row items-center justify-between rounded-lg border border-black/10 bg-surface px-4 py-3.5"
          >
            <Body className={nacimiento ? "capitalize text-ink" : "text-outline"}>
              {nacimiento ? fechaLabel(nacimiento) : "Opcional"}
            </Body>
            <Ionicons name="calendar-outline" size={18} color={colors.outline} />
          </Pulsable>
          {nacimiento ? <Button title="Quitar" variant="ghost" size="sm" onPress={() => setNacimiento("")} /> : null}
        </View>
        {showPicker && (
          <DateTimePicker
            value={fechaToDate(nacimiento)}
            mode="date"
            maximumDate={new Date()}
            display={Platform.OS === "ios" ? "inline" : "default"}
            onChange={(event, selected) => {
              if (Platform.OS !== "ios") setShowPicker(false);
              if (event.type === "set" && selected) setNacimiento(dateToFecha(selected));
            }}
          />
        )}

        <Field
          label="Teléfono"
          value={telefono}
          onChangeText={setTelefono}
          keyboardType="phone-pad"
          placeholder="Opcional"
        />

        <Button title="Crear ficha y habilitar" onPress={onCrear} loading={resolver.isPending} />
      </Card>
    </KeyboardScrollView>
  );
}

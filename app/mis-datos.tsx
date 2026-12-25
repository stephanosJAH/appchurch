import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import { ComponentRef, PropsWithChildren, useEffect, useRef, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import Animated, { FadeIn, FadeOut, ReduceMotion } from "react-native-reanimated";
import { confirmarGuardado } from "../components/Confirmacion";
import { EliminarCuentaFila } from "../components/EliminarCuenta";
import { ErrorCarga, EstadoVacio } from "../components/EstadoVacio";
import { Pulsable, pulsoSeleccion } from "../components/Movimiento";
import { SeccionDesplegable } from "../components/SeccionDesplegable";
import {
  Body,
  Button,
  Card,
  Field,
  KeyboardScrollView,
  Label,
  Muted,
  Screen,
  Skeleton,
  SwitchField,
} from "../components/ui";
import { calcularEdad, dateToFecha, fechaLabel, fechaToDate } from "../lib/date";
import { passwordProblem, useCambiarPassword } from "../lib/password";
import { colors, fonts } from "../lib/theme";
import { Sexo } from "../lib/types";
import { useGuardarMisDatos, useMisDatos } from "../lib/queries/misDatos";

const entra = FadeIn.duration(160).reduceMotion(ReduceMotion.System);
const sale = FadeOut.duration(100).reduceMotion(ReduceMotion.System);

// Rótulo fuera del bloque, como en Perfil.
function Seccion({ titulo, children }: PropsWithChildren<{ titulo: string }>) {
  return (
    <View className="mb-6">
      <Label className="mb-2 px-1">{titulo}</Label>
      {children}
    </View>
  );
}

function ErrorEnLinea({ mensaje }: { mensaje?: string | null }) {
  if (!mensaje) return null;
  return (
    <Animated.View entering={entra} exiting={sale} accessibilityLiveRegion="polite">
      <Muted className="mb-3 text-danger">{mensaje}</Muted>
    </Animated.View>
  );
}

// Cambio de contraseña, plegado dentro de "Mis datos": casi todo el mundo entra
// acá a corregir un teléfono, no a tocar la clave. Estado propio para que tipear
// la contraseña no re-renderice el formulario de datos personales.
function CambiarPassword() {
  const cambiar = useCambiarPassword();
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ver, setVer] = useState(false);
  // Los errores aparecen recién al intentar cambiarla, junto al campo.
  const [validar, setValidar] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const cerrar = () => {
    setAbierto(false);
    setActual("");
    setNueva("");
    setRepetir("");
    setVer(false);
    setValidar(false);
    setErrorServidor(null);
  };

  const errorActual = validar && !actual ? "Ingresá tu contraseña actual." : undefined;
  const errorNueva = !validar
    ? undefined
    : !nueva ? "Ingresá la contraseña nueva." : passwordProblem(nueva) ?? undefined;
  const errorRepetir = validar && nueva && nueva !== repetir
    ? "No coincide con la contraseña nueva."
    : undefined;

  const onCambiar = async () => {
    setValidar(true);
    setErrorServidor(null);
    if (!actual || !nueva || passwordProblem(nueva) || nueva !== repetir) return;
    try {
      await cambiar.mutateAsync({ actual, nueva });
      cerrar();
      confirmarGuardado("Contraseña actualizada");
    } catch (e: any) {
      setErrorServidor(e?.message ?? "No se pudo cambiar la contraseña. Probá de nuevo.");
    }
  };

  const ojo = {
    rightIcon: (ver ? "eye-off-outline" : "eye-outline") as keyof typeof Ionicons.glyphMap,
    onRightIconPress: () => setVer((v) => !v),
    secureTextEntry: !ver,
    autoCapitalize: "none" as const,
    autoCorrect: false,
  };

  return (
    <Card className="px-4 py-0">
      <Pulsable
        onPress={() => (abierto ? cerrar() : setAbierto(true))}
        accessibilityRole="button"
        accessibilityState={{ expanded: abierto }}
        accessibilityLabel="Cambiar contraseña"
        className="flex-row items-center gap-3 py-4"
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-gold-container">
          <Ionicons name="lock-closed-outline" size={18} color={colors.primary} />
        </View>
        <Body className="flex-1 text-ink">Cambiar contraseña</Body>
        <Ionicons name={abierto ? "chevron-up" : "chevron-down"} size={18} color={colors.outline} />
      </Pulsable>

      <SeccionDesplegable abierta={abierto}>
        <View className="pb-4 pt-4" style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
          <Field
            label="Contraseña actual"
            icon="lock-closed-outline"
            value={actual}
            onChangeText={setActual}
            placeholder="••••••••"
            error={errorActual}
            {...ojo}
          />
          <Field
            label="Contraseña nueva"
            icon="key-outline"
            value={nueva}
            onChangeText={setNueva}
            placeholder="••••••••"
            error={errorNueva}
            {...ojo}
          />
          <Field
            label="Repetir la nueva"
            icon="key-outline"
            value={repetir}
            onChangeText={setRepetir}
            placeholder="••••••••"
            error={errorRepetir}
            {...ojo}
          />
          <Muted className="-mt-2 mb-4">Mínimo 8 caracteres, no solo números.</Muted>
          <ErrorEnLinea mensaje={errorServidor} />
          <Button title="Cambiar contraseña" onPress={onCambiar} loading={cambiar.isPending} />
          <View className="mt-2">
            <Button title="Cancelar" variant="ghost" onPress={cerrar} disabled={cambiar.isPending} />
          </View>
        </View>
      </SeccionDesplegable>
    </Card>
  );
}

function Cargando() {
  return (
    <Screen>
      <View className="p-4">
        <Skeleton width={90} height={11} />
        <Skeleton height={290} radius={16} style={{ marginTop: 8 }} />
        <Skeleton width={70} height={11} style={{ marginTop: 24 }} />
        <Skeleton height={170} radius={16} style={{ marginTop: 8 }} />
        <Skeleton width={80} height={11} style={{ marginTop: 24 }} />
        <Skeleton height={68} radius={16} style={{ marginTop: 8 }} />
      </View>
    </Screen>
  );
}

const SEXOS: { valor: Sexo; texto: string }[] = [
  { valor: "M", texto: "Masculino" },
  { valor: "F", texto: "Femenino" },
];

export default function MisDatos() {
  const router = useRouter();
  const { data: datos, isPending, isError, refetch } = useMisDatos();
  const guardar = useGuardarMisDatos();

  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo>("M");
  const [nacimiento, setNacimiento] = useState(""); // "YYYY-MM-DD" | ""
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  // Consentimiento para publicar el teléfono en el directorio. Arranca en
  // true igual que el default de la columna (0020): si la ficha todavía no
  // cargó, el form no muestra un "no" que la persona nunca eligió.
  const [mostrarContacto, setMostrarContacto] = useState(true);
  const [showPicker, setShowPicker] = useState(false);
  const [validarNombre, setValidarNombre] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  // Precargar el formulario con la ficha propia cuando llega.
  useEffect(() => {
    if (!datos) return;
    setNombre(datos.nombre);
    setApellido(datos.apellido ?? "");
    setSexo(datos.sexo);
    setNacimiento(datos.fecha_nacimiento ?? "");
    setTelefono(datos.telefono ?? "");
    setEmail(datos.email ?? "");
    setMostrarContacto(datos.mostrar_contacto ?? true);
  }, [datos]);

  const edad = calcularEdad(nacimiento);

  const onGuardar = async () => {
    setValidarNombre(true);
    setErrorGuardar(null);
    if (!nombre.trim()) {
      // El error queda junto al campo, arriba de todo: llevar la vista hasta ahí.
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    try {
      await guardar.mutateAsync({
        nombre: nombre.trim(),
        apellido: apellido.trim() || null,
        sexo,
        fecha_nacimiento: nacimiento || null,
        telefono: telefono.trim() || null,
        email: email.trim() || null,
        mostrar_contacto: mostrarContacto,
      });
      confirmarGuardado("Datos actualizados");
      router.back();
    } catch (e: any) {
      setErrorGuardar(e?.message ?? "No se pudieron guardar los cambios. Probá de nuevo.");
    }
  };

  if (isPending) return <Cargando />;

  if (isError) {
    return (
      <Screen>
        <View className="p-4 pt-6">
          <ErrorCarga reintentar={() => void refetch()} />
        </View>
      </Screen>
    );
  }

  // La cuenta existe pero todavía no tiene ficha enlazada en el padrón: no hay
  // nada que editar. Igual puede cambiar la contraseña o borrar la cuenta.
  if (!datos) {
    return (
      <KeyboardScrollView>
        <View className="mb-6 pt-2">
          <EstadoVacio
            icono="id-card-outline"
            titulo="Todavía no tenés ficha"
            detalle="Tus datos personales aparecen cuando un líder vincula tu cuenta con el padrón de la iglesia."
          />
        </View>
        <Seccion titulo="Seguridad">
          <CambiarPassword />
          <EliminarCuentaFila />
        </Seccion>
      </KeyboardScrollView>
    );
  }

  return (
    <KeyboardScrollView ref={scroll}>
      <Seccion titulo="Tus datos">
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
          <View accessibilityRole="radiogroup" className="mb-4 flex-row gap-2">
            {SEXOS.map(({ valor, texto }) => {
              const activo = sexo === valor;
              return (
                <Pulsable
                  key={valor}
                  tipo="boton"
                  accessibilityRole="radio"
                  accessibilityState={{ checked: activo }}
                  onPress={() => {
                    if (activo) return;
                    pulsoSeleccion();
                    setSexo(valor);
                  }}
                  className="flex-1 items-center rounded-lg py-3"
                  style={{
                    borderWidth: 1,
                    borderColor: activo ? colors.primary : colors.hairline,
                    backgroundColor: activo ? colors.primary : colors.surfaceContainerLowest,
                  }}
                >
                  <Body style={{ fontFamily: fonts.sansSemibold, color: activo ? colors.onPrimary : colors.primary }}>
                    {texto}
                  </Body>
                </Pulsable>
              );
            })}
          </View>

          <Label className="mb-1.5">Cumpleaños</Label>
          <Pulsable
            tipo="boton"
            onPress={() => setShowPicker(true)}
            accessibilityRole="button"
            accessibilityLabel={`Cumpleaños: ${fechaLabel(nacimiento)}${edad != null ? `, ${edad} años` : ""}. Tocá para cambiarlo.`}
            className="flex-row items-center justify-between rounded-lg bg-surface px-4 py-3.5"
            style={{ borderWidth: 1, borderColor: "rgba(0,0,0,0.1)" }}
          >
            <Body className={nacimiento ? "capitalize text-ink" : "text-outline"}>
              {fechaLabel(nacimiento)}
            </Body>
            <View className="flex-row items-center gap-2">
              {edad != null && <Muted style={{ color: colors.onSurfaceVariant }}>{edad} años</Muted>}
              <Ionicons name="calendar-outline" size={18} color={colors.outline} />
            </View>
          </Pulsable>
          <View className="mb-2 mt-1 min-h-[8px] flex-row justify-end">
            {nacimiento ? (
              <Pulsable
                tipo="boton"
                onPress={() => setNacimiento("")}
                accessibilityRole="button"
                accessibilityLabel="Quitar la fecha de cumpleaños"
                hitSlop={6}
                className="px-1 py-1.5"
              >
                <Muted style={{ color: colors.primary, fontFamily: fonts.sansSemibold }}>Quitar fecha</Muted>
              </Pulsable>
            ) : null}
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
        </Card>
      </Seccion>

      <Seccion titulo="Contacto">
        <Card>
          <Field
            label="Teléfono"
            icon="call-outline"
            value={telefono}
            onChangeText={setTelefono}
            keyboardType="phone-pad"
            placeholder="Opcional"
          />
          <Field
            label="Email"
            icon="mail-outline"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="Opcional"
          />
          <View className="pt-4" style={{ borderTopWidth: 1, borderTopColor: colors.hairline }}>
            <SwitchField
              label="Mostrar mi teléfono en el directorio"
              description={
                mostrarContacto
                  ? "Cualquier miembro de la iglesia puede llamarte o escribirte por WhatsApp desde el directorio."
                  : "Tu teléfono queda oculto. Seguís apareciendo con tu nombre y tu cumpleaños."
              }
              value={mostrarContacto}
              onValueChange={setMostrarContacto}
            />
          </View>
        </Card>
        <Muted className="mt-2 px-1" style={{ color: colors.onSurfaceVariant }}>
          Tu discipulador y los administradores siempre ven estos datos. En el directorio de
          la iglesia se publican tu nombre y tu cumpleaños, y el teléfono solo si lo permitís.
        </Muted>
      </Seccion>

      <View className="mb-8">
        <ErrorEnLinea mensaje={errorGuardar} />
        <Button title="Guardar cambios" onPress={onGuardar} loading={guardar.isPending} />
      </View>

      <Seccion titulo="Seguridad">
        <CambiarPassword />
        <EliminarCuentaFila />
      </Seccion>
    </KeyboardScrollView>
  );
}

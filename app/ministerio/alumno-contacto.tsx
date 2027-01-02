import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { ErrorCarga, EstadoVacio } from "../../components/EstadoVacio";
import { FilasCargando } from "../../components/FilaLista";
import { Button, Field, KeyboardScrollView, Muted, Screen, SwitchField } from "../../components/ui";
import { useContactosAlumno, useEliminarContacto, useGuardarContacto } from "../../lib/queries/fichaAlumno";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import { usePermisoZonas } from "../../lib/queries/zonas";
import { colors } from "../../lib/theme";

// Alta y edición de un contacto del alumno (0057): una misma persona puede ser
// responsable, contacto de emergencia y estar autorizada a retirarlo. `id` para editar.

export default function ContactoAlumno() {
  const { ministerioId: mid, zonaId: zid, miembroId: aid, id } = useLocalSearchParams<{
    ministerioId: string;
    zonaId: string;
    miembroId: string;
    id?: string;
  }>();
  const ministerioId = String(mid);
  const miembroId = String(aid);
  const router = useRouter();
  const { soyLider, isLoading: cargandoLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);
  const gestiona = permiso.gestiona(String(zid));

  const consulta = useContactosAlumno(ministerioId, miembroId, gestiona);
  const guardar = useGuardarContacto(ministerioId, miembroId);
  const eliminar = useEliminarContacto(ministerioId, miembroId);
  const contacto = id ? consulta.data?.find((c) => c.id === id) : undefined;

  const [nombre, setNombre] = useState("");
  const [vinculo, setVinculo] = useState("");
  const [telefono, setTelefono] = useState("");
  const [responsable, setResponsable] = useState(true);
  const [emergencia, setEmergencia] = useState(false);
  const [retira, setRetira] = useState(false);
  const [validar, setValidar] = useState(false);
  const [cargado, setCargado] = useState(!id);

  useEffect(() => {
    if (cargado || !contacto) return;
    setNombre(contacto.nombre);
    setVinculo(contacto.vinculo ?? "");
    setTelefono(contacto.telefono ?? "");
    setResponsable(contacto.es_responsable);
    setEmergencia(contacto.es_emergencia);
    setRetira(contacto.puede_retirar);
    setCargado(true);
  }, [contacto, cargado]);

  const faltaNombre = !nombre.trim();
  const telefonoInvalido = telefono.trim() ? !/\d{6}/.test(telefono.replace(/\D/g, "")) : emergencia;
  const faltaRol = !responsable && !emergencia && !retira;

  const onGuardar = async () => {
    setValidar(true);
    if (faltaNombre || telefonoInvalido || faltaRol) return;
    try {
      await guardar.mutateAsync({
        id,
        nombre: nombre.trim(),
        vinculo: vinculo.trim() || null,
        telefono: telefono.trim() || null,
        es_responsable: responsable,
        es_emergencia: emergencia,
        puede_retirar: retira,
      });
      confirmarGuardado(id ? "Cambios guardados" : "Contacto agregado");
      router.back();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar el contacto.");
    }
  };

  const onEliminar = () =>
    Alert.alert("Eliminar contacto", `¿Eliminar a ${contacto?.nombre ?? "este contacto"} de la ficha?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          eliminar.mutate(id!, {
            onSuccess: () => {
              confirmarGuardado("Contacto eliminado");
              router.back();
            },
            onError: (e: any) => Alert.alert("Error", e.message ?? "No se pudo eliminar el contacto."),
          }),
      },
    ]);

  const titulo = id ? "Editar contacto" : "Nuevo contacto";

  if (!gestiona || !cargado) {
    return (
      <Screen>
        <Stack.Screen options={{ title: titulo }} />
        <View className="p-4 pt-5">
          {permiso.isLoading || cargandoLider || (gestiona && consulta.isPending) ? (
            <FilasCargando filas={3} avatar={false} />
          ) : gestiona && consulta.isError ? (
            <ErrorCarga reintentar={() => void consulta.refetch()} />
          ) : (
            <EstadoVacio
              icono={gestiona ? "help-circle-outline" : "lock-closed-outline"}
              titulo={gestiona ? "No encontramos estos datos" : "Solo para el maestro titular"}
              detalle={
                gestiona
                  ? "Puede que otra persona los haya eliminado."
                  : "Estos datos los ven el maestro titular de su zona y los líderes."
              }
              accion={{ texto: "Volver", ejecutar: () => router.back() }}
            />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: titulo }} />
      <Field
        label="Nombre y apellido"
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="words"
        maxLength={120}
        error={validar && faltaNombre ? "Ingresá el nombre." : undefined}
      />
      <Field
        label="Vínculo"
        value={vinculo}
        onChangeText={setVinculo}
        placeholder="Ej.: Mamá, abuelo, tía"
        maxLength={60}
      />
      <Field
        label="Teléfono"
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
        maxLength={40}
        error={
          validar && telefonoInvalido
            ? telefono.trim()
              ? "Revisá el número."
              : "Un contacto de emergencia necesita teléfono."
            : undefined
        }
      />
      <SwitchField label="Responsable" description="Mamá, papá o tutor." value={responsable} onValueChange={setResponsable} />
      <SwitchField label="Contacto de emergencia" description="A quién llamar si pasa algo en la clase." value={emergencia} onValueChange={setEmergencia} />
      <SwitchField label="Puede retirarlo" description="Está autorizado a llevárselo al terminar." value={retira} onValueChange={setRetira} />
      {validar && faltaRol ? (
        <Muted className="mb-2 px-1" style={{ color: colors.error }}>Elegí al menos una opción.</Muted>
      ) : null}
      <Muted className="px-1">Lo ven solo el maestro titular de su zona y los líderes del ministerio.</Muted>
      <View className="mt-6">
        <Button title="Guardar" onPress={onGuardar} loading={guardar.isPending} />
      </View>
      {id ? (
        <View className="mt-3">
          <Button title="Eliminar contacto" variant="danger" onPress={onEliminar} loading={eliminar.isPending} />
        </View>
      ) : null}
    </KeyboardScrollView>
  );
}

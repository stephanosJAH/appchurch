import { NacimientoYSexoAlumno, QUIEN_VE_ALUMNO } from "../../components/NacimientoYSexoAlumno";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { confirmarGuardado } from "../../components/Confirmacion";
import { EstadoVacio } from "../../components/EstadoVacio";
import { BuscadorPersonas } from "../../components/SelectorPersonas";
import { Button, Card, Field, KeyboardScrollView, Muted, Screen } from "../../components/ui";
import { useSoyLiderDe } from "../../lib/queries/ministerios";
import {
  nombrePersona,
  useAgregarAlumno,
  useCandidatosZona,
  useCrearAlumno,
  useMoverAlumno,
  usePermisoZonas,
  useZonas,
} from "../../lib/queries/zonas";
import { Sexo } from "../../lib/types";

export default function AlumnoNuevo() {
  const { ministerioId: mid, zonaId: zid } = useLocalSearchParams<{ ministerioId: string; zonaId: string }>();
  const ministerioId = String(mid);
  const zonaId = String(zid);
  const router = useRouter();
  const { soyLider } = useSoyLiderDe(ministerioId);
  const permiso = usePermisoZonas(ministerioId, soyLider);
  const gestiona = permiso.gestiona(zonaId);

  const { data: zonas = [] } = useZonas(ministerioId, permiso.puedeVer);
  const zona = zonas.find((z) => z.id === zonaId);
  const agregar = useAgregarAlumno(ministerioId);
  const mover = useMoverAlumno(ministerioId);
  const crear = useCrearAlumno(ministerioId);

  const [buscar, setBuscar] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const { data: candidatos = [], isFetching, isPending, error } = useCandidatosZona(
    gestiona && permiso.esLider && buscar ? zonaId : undefined,
    busqueda
  );
  const buscando = isFetching || (isPending && !error);
  const texto = busqueda.trim();
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo | null>(null);
  const [nacimiento, setNacimiento] = useState<string | null>(null);
  const [errores, setErrores] = useState<{ nombre?: string; sexo?: string }>({});

  const listo = (mensaje: string) => {
    confirmarGuardado(mensaje);
    router.back();
  };

  const onElegir = async (id: string, zonaActual: string | null) => {
    try {
      if (zonaActual && !permiso.esLider) {
        Alert.alert("Ya está en otra zona", "Pedile a un líder que lo pase de zona.");
        return;
      }
      if (zonaActual) {
        await mover.mutateAsync({ miembroId: id, zonaId });
        listo("Alumno pasado de zona");
      } else {
        await agregar.mutateAsync({ zonaId, miembroId: id });
        listo("Alumno sumado");
      }
    } catch (e: any) {
      Alert.alert("No se pudo sumar", e.message ?? "Probá de nuevo.");
    }
  };

  const onCrear = async () => {
    const faltan = {
      nombre: nombre.trim() ? undefined : "Ingresá al menos el nombre.",
      sexo: sexo ? undefined : "Elegí masculino o femenino para crear la ficha.",
    };
    setErrores(faltan);
    if (faltan.nombre || !sexo) return;
    try {
      await crear.mutateAsync({
        zonaId,
        nombre: nombre.trim(),
        apellido: apellido.trim() || null,
        sexo,
        fechaNacimiento: nacimiento,
      });
      listo("Alumno agregado");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo crear la ficha.");
    }
  };

  if (!gestiona) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Agregar alumno" }} />
        <View className="p-4 pt-5">
          <EstadoVacio
            icono="lock-closed-outline"
            titulo="Solo para el maestro de la zona"
            detalle="A los chicos de una zona los suman sus maestros y los líderes del ministerio."
            accion={{ texto: "Volver", ejecutar: () => router.back() }}
          />
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardScrollView contentContainerStyle={{ paddingTop: 20 }}>
      <Stack.Screen options={{ title: zona ? `Agregar a ${zona.nombre}` : "Agregar alumno" }} />
      {permiso.esLider && (
        <Button variant="ghost" size="sm"
          title={buscar ? "Crear alumno nuevo" : "Buscar alumno ya registrado en Junior"}
          onPress={() => setBuscar(!buscar)} />
      )}
      {buscar && permiso.esLider ? (
        <BuscadorPersonas
          busqueda={busqueda}
          onBusqueda={setBusqueda}
          candidatos={candidatos.map((c) => ({
            id: c.id,
            nombre: nombrePersona(c),
            detalle: [
              c.edad != null ? `${c.edad} años` : "Sin fecha de nacimiento",
              c.zona_actual ? (permiso.esLider ? `Está en ${c.zona_actual}: tocalo para pasarlo acá` : "En otra zona · traslado a cargo del líder") : null,
            ]
              .filter(Boolean)
              .join(" · "),
          }))}
          onAgregar={(p) => onElegir(p.id, candidatos.find((c) => c.id === p.id)?.zona_actual ?? null)}
          placeholder="Buscar en Junior"
          minCaracteres={2}
          ayuda="Buscá por nombre o apellido para recuperar una ficha o cambiarla de zona."
          buscando={buscando}
          error={error ? "No se pudo buscar en Junior. Probá de nuevo." : null}
          agregando={agregar.isPending || mover.isPending}
          sinResultados={`No encontramos alumnos de Junior para «${texto}».`}
          autoFocus
        />
      ) : (
        <Card>
          <Field
            label="Nombre"
            value={nombre}
            onChangeText={(t) => {
              setNombre(t);
              if (t.trim()) setErrores((e) => ({ ...e, nombre: undefined }));
            }}
            autoCapitalize="words"
            error={errores.nombre}
          />
          <Field
            label="Apellido"
            value={apellido}
            onChangeText={setApellido}
            placeholder="Opcional"
            autoCapitalize="words"
          />

          <NacimientoYSexoAlumno
            nacimiento={nacimiento}
            setNacimiento={setNacimiento}
            sexo={sexo}
            setSexo={(valor) => {
              setSexo(valor);
              setErrores((e) => ({ ...e, sexo: undefined }));
            }}
            errorSexo={errores.sexo}
          />
          <Muted className="mt-4">{QUIEN_VE_ALUMNO}</Muted>
          <Muted className="mb-3 mt-2">
            Podés completar los contactos desde la ficha del alumno en Junior.
          </Muted>
          <Button title="Agregar alumno" onPress={onCrear} loading={crear.isPending} />
        </Card>
      )}
    </KeyboardScrollView>
  );
}

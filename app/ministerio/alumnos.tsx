import { EliminarDuplicadoJunior } from "../../components/EliminarDuplicadoJunior";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { BotonFlotante } from "../../components/BotonFlotante";
import { Alert, SectionList, View } from "react-native";
import { ErrorCarga, EstadoVacio, SinResultados } from "../../components/EstadoVacio";
import { FilaLista, FilasCargando } from "../../components/FilaLista";
import { SelectorSimple } from "../../components/SelectorSimple";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Body, Chip, Field, Label, Muted, Screen } from "../../components/ui";
import { agruparPorApellido } from "../../lib/agruparPorApellido";
import { calcularEdad } from "../../lib/date";
import { useMinisterio, useMisMinisterios } from "../../lib/queries/ministerios";
import { fueraDeRango, nombrePersona, useAgregarAlumno, useAlumnosSinZona, usePersonasZonas, useZonas } from "../../lib/queries/zonas";

function normalizar(texto: string) {
  return texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export default function AlumnosMinisterio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const ministerio = useMinisterio(id);
  const mios = useMisMinisterios();
  const lider = mios.data?.some((m) => m.id === id && m.soy_lider) === true;
  const habilitado = lider && ministerio.data?.tiene_zonas === true;
  const zonas = useZonas(id, habilitado);
  const personas = usePersonasZonas(id, habilitado);
  const pendientes = useAlumnosSinZona(id, habilitado);
  const agregar = useAgregarAlumno(id);
  const [asignando, setAsignando] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [zonaId, setZonaId] = useState<string | null>(null);

  const alumnos = useMemo(() => {
    const porId = new Map(zonas.data?.map((z) => [z.id, z]));
    const actuales = (personas.data ?? []).filter((p) => p.zona_id && porId.has(p.zona_id));
    const inscriptos = new Set(actuales.map((p) => p.miembro_id));
    const sinZona = (pendientes.data ?? []).filter((p) => !inscriptos.has(p.miembro_id))
      .map((p) => ({ ...p, zona_id: null }));
    return [...actuales, ...sinZona].map((p) => {
      const zona = p.zona_id ? porId.get(p.zona_id) : undefined;
      const nombreCompleto = nombrePersona(p);
      const edad = calcularEdad(p.fecha_nacimiento);
      return { ...p, zona, nombreCompleto, edad, clave: normalizar(nombreCompleto) };
    });
  }, [personas.data, zonas.data, pendientes.data]);

  const activas = zonas.data?.filter((z) => z.activa) ?? [];
  const filtro = zonaId === "sin-zona" || zonas.data?.some((z) => z.id === zonaId) ? zonaId : null;
  const visibles = useMemo(() => {
    const palabras = normalizar(busqueda).trim().split(/\s+/);
    return alumnos.filter((a) => (!filtro || (a.zona?.id ?? "sin-zona") === filtro) &&
      palabras.every((palabra) => a.clave.includes(palabra)));
  }, [alumnos, busqueda, filtro]);
  const secciones = useMemo(() => agruparPorApellido(visibles), [visibles]);

  const errorAcceso = ministerio.isError || mios.isError;
  if (errorAcceso || (habilitado && (zonas.isError || personas.isError || pendientes.isError))) {
    return (
      <Screen className="p-4">
        <ErrorCarga reintentar={() => {
          if (errorAcceso) {
            void ministerio.refetch();
            void mios.refetch();
          } else {
            void zonas.refetch();
            void personas.refetch();
            void pendientes.refetch();
          }
        }} />
      </Screen>
    );
  }
  if (ministerio.isPending || mios.isPending ||
      (habilitado && (zonas.isPending || personas.isPending || pendientes.isPending))) {
    return <Screen className="p-4"><FilasCargando filas={6} avatar={false} /></Screen>;
  }
  if (!habilitado) {
    return (
      <Screen className="p-4">
        <EstadoVacio icono="lock-closed-outline" titulo="Listado restringido"
          detalle="Solo los líderes del ministerio pueden revisar todas las zonas."
          accion={{ texto: "Volver", ejecutar: () => router.back() }} />
      </Screen>
    );
  }

  const destino = activas.find((z) => z.id === filtro) ?? (activas.length === 1 ? activas[0] : null);
  function abrirAlta(zonaId: string | null) {
    if (zonaId) router.push({ pathname: "/ministerio/alumno-nuevo", params: { ministerioId: id, zonaId } });
  }

  return (
    <Screen>
      <SectionList
        sections={secciones}
        keyExtractor={(a) => a.miembro_id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 112 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        ListHeaderComponent={
          <View className="mb-3">
            <Field icon="search-outline" label="Buscar alumno" placeholder="Nombre o apellido"
              autoCorrect={false} returnKeyType="search" value={busqueda} onChangeText={setBusqueda} />
            <SelectorSimple etiqueta="Zona" valor={filtro} alElegir={setZonaId}
              opciones={[
                { id: null, nombre: "Todas las zonas" },
                { id: "sin-zona", nombre: "Sin zona" },
                ...(zonas.data ?? []).map((z) => ({ id: z.id, nombre: z.activa ? z.nombre : z.nombre + " (inactiva)" })),
              ]} />
            <Body accessibilityLiveRegion="polite">
              {visibles.length === alumnos.length
                ? `${alumnos.length} ${alumnos.length === 1 ? "alumno" : "alumnos"}`
                : `${visibles.length} de ${alumnos.length} alumnos`}
            </Body>
          </View>
        }
        renderSectionHeader={({ section }) => <Label className="mb-2 ml-2 mt-3">{section.title}</Label>}
        renderItem={({ item, index, section }) => (
          <View className={`bg-white px-4 ${index === 0 ? "rounded-t-2xl" : ""} ${index === section.data.length - 1 ? "rounded-b-2xl" : ""}`}>
            <FilaLista primero={index === 0} titulo={item.nombreCompleto}
              detalle={[
                item.zona?.nombre ?? "Sin zona · asignar",
                item.edad == null ? "Sin fecha de nacimiento" : `${item.edad} ${item.edad === 1 ? "año" : "años"}`,
                item.zona && !item.zona.activa && "Zona inactiva",
              ].filter(Boolean).join(" · ")}
              pie={item.zona && fueraDeRango(item.zona, item.edad) ? (
                <View className="mt-1"><Chip tone="gold">Fuera de rango</Chip></View>
              ) : undefined}
              onPress={() => item.zona ? router.push({
                pathname: "/ministerio/alumno",
                params: { ministerioId: id, zonaId: item.zona.id, miembroId: item.miembro_id },
              }) : setAsignando(asignando === item.miembro_id ? null : item.miembro_id)}
              accessibilityHint={item.zona ? "Abre la ficha del alumno" : "Elegir zona del alumno"} />
            {!item.zona && asignando === item.miembro_id && (activas.length ? (
              <SelectorSimple etiqueta="Asignar a una zona" opciones={activas.map(({ id, nombre }) => ({ id, nombre }))}
                valor={null} bloqueado={agregar.isPending} alElegir={(destino) => {
                  const zona = activas.find((z) => z.id === destino);
                  if (!zona) return;
                  Alert.alert("Asignar zona", `¿Sumar a ${item.nombreCompleto} a ${zona.nombre}?`, [
                    { text: "Cancelar", style: "cancel" },
                    { text: "Asignar", onPress: () => agregar.mutate({ zonaId: zona.id, miembroId: item.miembro_id }, {
                      onSuccess: () => { setAsignando(null); confirmarGuardado("Zona asignada"); },
                      onError: (e) => Alert.alert("No se pudo asignar la zona", e.message),
                    }) },
                  ]);
                }} />
            ) : <Muted className="mb-3">Primero creá una zona activa.</Muted>)}
            {!item.zona && asignando === item.miembro_id && (
              <View className="mb-3">
                <EliminarDuplicadoJunior ministerioId={id} miembroId={item.miembro_id}
                  nombre={item.nombreCompleto} alEliminar={() => setAsignando(null)} />
              </View>
            )}
          </View>
        )}
        ListEmptyComponent={alumnos.length ? (
          <SinResultados limpiar={() => { setBusqueda(""); setZonaId(null); }} />
        ) : (
          <EstadoVacio icono="school-outline" titulo="Todavía no hay alumnos"
            detalle={activas.length ? "Usá el botón de agregar alumno para inscribir al primero." : "Primero creá o activá una zona."}
            accion={activas.length ? undefined : { texto: "Ver zonas", ejecutar: () => router.push({ pathname: "/ministerio/zonas", params: { id } }) }} />
        )}
      />
      {destino ? (
        <BotonFlotante etiqueta="Agregar alumno" icono="person-add-outline" onPress={() => abrirAlta(destino.id)} />
      ) : activas.length ? (
        <SelectorSimple etiqueta="Elegí la zona del alumno" valor={null} alElegir={abrirAlta}
          opciones={activas}
          renderBoton={(abrir) => <BotonFlotante etiqueta="Agregar alumno" icono="person-add-outline" onPress={abrir} />} />
      ) : null}
    </Screen>
  );
}

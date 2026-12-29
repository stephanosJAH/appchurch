import { MarcaJunior, useMarcaJunior } from "../../components/MarcaJunior";
import { EstadoVacio, ErrorCarga, SinResultados } from "../../components/EstadoVacio";
import { SelectorSimple } from "../../components/SelectorSimple";
import Animated, { FadeIn } from "react-native-reanimated";
import { confirmarGuardado } from "../../components/Confirmacion";
import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, SectionList, Keyboard, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { Avatar, Body, Button, Card, Chip, Field, FondoDegradado, Label, Muted } from "../../components/ui";
import { urlFotoPerfil } from "../../lib/storage";
import { colors, fonts } from "../../lib/theme";
import { Miembro, Sexo } from "../../lib/types";
import { useMarcarJunior, useMiembros, useUpsertMiembro } from "../../lib/queries/miembros";
import { useOpcionesDiscipulado } from "../../lib/queries/opcionesDiscipulado";
import { useCrearMiembroEnDiscipulado, useParticipacionesPadron } from "../../lib/queries/participaciones";
import { useMiembrosConCuenta } from "../../lib/queries/profiles";
import { agruparPorApellido } from "../../lib/agruparPorApellido";

const SIN_GRUPO = "sin-grupo";

export default function AdminMiembros() {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const { data: miembros = [], isLoading, isError, refetch } = useMiembros();
  const { opciones, isPending: cargandoGrupos, isError: errorGrupos, refetch: recargarGrupos } =
    useOpcionesDiscipulado();
  const vinculos = useParticipacionesPadron();
  const [filtro, setFiltro] = useState<string | null>(null);
  const opcionesFiltro = useMemo(() => [
    { id: null, nombre: "Todos" },
    { id: SIN_GRUPO, nombre: "Sin discipulado" },
    ...opciones.filter(op => op.id !== null),
  ], [opciones]);
  const filtroActual = opcionesFiltro.some(op => op.id === filtro) ? filtro : null;
  const gruposPorMiembro = useMemo(() => {
    if (!vinculos.data || cargandoGrupos || errorGrupos || vinculos.isError) return null;
    const nombres = new Map(opciones.map(op => [op.id, op.nombre]));
    const porMiembro = new Map<string, Map<string, string>>();
    for (const { miembro_id, discipulado_id } of vinculos.data) {
      const nombreGrupo = nombres.get(discipulado_id);
      if (nombreGrupo == null) continue; // El catálogo solo incluye grupos activos.
      const grupos = porMiembro.get(miembro_id) ?? new Map<string, string>();
      grupos.set(discipulado_id, nombreGrupo);
      porMiembro.set(miembro_id, grupos);
    }
    return porMiembro;
  }, [vinculos.data, vinculos.isError, opciones, cargandoGrupos, errorGrupos]);
  const falloGrupos = errorGrupos || vinculos.isError;
  const esperandoFiltro = filtroActual !== null && !gruposPorMiembro;
  // Qué fichas ya tienen cuenta enlazada: sus datos personales los autogestiona
  // la persona (0021), así que el admin edita sabiendo que la ficha tiene dueño.
  const { data: conCuenta, isError: errorCuentas, refetch: recargarCuentas } = useMiembrosConCuenta();
  const crear = useCrearMiembroEnDiscipulado();
  const crearSuelto = useUpsertMiembro();
  const marca = useMarcaJunior();
  const derivar = useMarcarJunior();
  const guardando = crear.isPending || crearSuelto.isPending || derivar.isPending;

  // Buscador local sobre el padrón ya cargado (mismo patrón que el directorio
  // de "Nosotros"). Acá además busca por teléfono: es el otro dato con el que
  // el admin identifica una ficha.
  const [q, setQ] = useState("");
  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (esperandoFiltro) return [];
    if (!t && !filtroActual) return miembros;
    const digitos = t.replace(/\D/g, "");
    return miembros.filter((m) => {
      const grupos = gruposPorMiembro?.get(m.id);
      if (filtroActual === SIN_GRUPO && grupos?.size) return false;
      if (filtroActual && filtroActual !== SIN_GRUPO && !grupos?.has(filtroActual)) return false;
      if (!t) return true;
      if (`${m.nombre} ${m.apellido ?? ""}`.toLowerCase().includes(t)) return true;
      return digitos.length >= 3 && (m.telefono ?? "").replace(/\D/g, "").includes(digitos);
    });
  }, [miembros, q, esperandoFiltro, filtroActual, gruposPorMiembro]);

  // Sobre lo filtrado, para que el conteo no contradiga a la lista de abajo.
  const totalConCuenta = filtrados.filter((m) => conCuenta?.has(m.id)).length;

  const secciones = useMemo(() => agruparPorApellido(filtrados), [filtrados]);

  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo>("M");
  const [telefono, setTelefono] = useState("");
  const [discipuladoId, setDiscipuladoId] = useState<string | null>(null);

  const grupoVigente = opciones.some(op => op.id === discipuladoId);

  const reset = () => {
    setNombre("");
    setApellido("");
    setSexo("M");
    setTelefono("");
    setDiscipuladoId(null);
    marca.marcar(false);
    marca.elegir(null);
    setShowForm(false);
  };

  const [validarNombre, setValidarNombre] = useState(false);
  const guardar = async () => {
    setValidarNombre(true);
    if (!nombre.trim() || guardando || (!marca.manual && !grupoVigente)) return;
    try {
      if (marca.manual) {
        if (!marca.destino) return;
        await derivar.mutateAsync({ ministerioId: marca.destino.id, nombre, apellido, sexo, telefono });
        confirmarGuardado("Ficha enviada a Junior");
        reset();
        return;
      }
      if (discipuladoId) {
        // Alta + participación en el grupo elegido (RPC agregar_discipulo).
        await crear.mutateAsync({
          discipuladoId,
          nombre: nombre.trim(),
          apellido: apellido.trim() || null,
          sexo,
          telefono: telefono.trim() || null,
        });
      } else {
        // Sin grupo (no participa aún o su discipulado no existe todavía):
        // se crea solo el miembro, sin participación.
        await crearSuelto.mutateAsync({
          nombre: nombre.trim(),
          apellido: apellido.trim() || null,
          sexo,
          telefono: telefono.trim() || null,
        });
      }
      confirmarGuardado("Miembro registrado");
      reset();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "No se pudo guardar.");
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-cream"
      behavior={Platform.OS === "android" ? "padding" : undefined}
    >
      <FondoDegradado />
      <Stack.Screen options={{
        title: showForm ? "Nuevo miembro" : "Miembros",
        headerRight: () => (
          <Button
            size="sm"
            disabled={guardando}
            title={showForm ? "Cancelar" : "+ Nuevo"}
            variant={showForm ? "outline" : "primary"}
            onPress={() => {
              Keyboard.dismiss();
              setValidarNombre(false);
              if (showForm) reset(); else setShowForm(true);
            }}
          />
        ),
      }} />
      {showForm ? (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <Animated.View entering={FadeIn.duration(160)}>
            <Card className="mb-4">
              <Field label="Nombre" value={nombre} error={validarNombre && !nombre.trim() ? "Ingresá el nombre." : undefined} onChangeText={setNombre} autoCapitalize="words" />
              <Field label="Apellido" value={apellido} onChangeText={setApellido} autoCapitalize="words" />
              <Field label="Teléfono" value={telefono} onChangeText={setTelefono} keyboardType="phone-pad" />
              <Label className="mb-1.5">Sexo</Label>
              <View className="mb-4 flex-row gap-2">
                {(["M", "F"] as Sexo[]).map((s) => (
                  <View key={s} className="flex-1">
                    <Button title={s === "M" ? "Masculino" : "Femenino"} variant={sexo === s ? "primary" : "outline"} size="sm" onPress={() => setSexo(s)} />
                  </View>
                ))}
              </View>
              <MarcaJunior marca={marca} bloqueado={guardando} />
              {!marca.manual && (
                <>
                  <SelectorSimple
                    etiqueta="Discipulado (opcional)"
                    opciones={opciones}
                    valor={discipuladoId}
                    alElegir={setDiscipuladoId}
                    bloqueado={cargandoGrupos || crear.isPending || crearSuelto.isPending}
                  />
                  {cargandoGrupos && <Muted className="mb-3">Cargando discipulados…</Muted>}
                  {errorGrupos && (
                    <View className="mb-3">
                      <Muted>No se pudieron cargar los discipulados.</Muted>
                      <Button title="Reintentar" size="sm" variant="outline" onPress={() => recargarGrupos()} />
                    </View>
                  )}
                  {!grupoVigente && <Muted className="mb-3 text-danger">Ese grupo ya no está disponible. Elegí otra opción.</Muted>}
                </>
              )}
              <Button disabled={marca.manual ? !marca.destino : !grupoVigente}
                title={marca.manual ? "Guardar en Junior" : "Guardar"} onPress={guardar} loading={guardando} />
            </Card>
          </Animated.View>
        </ScrollView>
      ) : (
        <SectionList<Miembro>
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          sections={secciones}
          keyExtractor={(m) => m.id}
          ListHeaderComponent={
            <View className="mb-3">
              <View>
                <Field
                  icon="search-outline"
                  placeholder="Buscar por nombre o teléfono"
                  value={q}
                  onChangeText={setQ}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                />
              </View>
              <SelectorSimple
                etiqueta="Discipulado"
                opciones={opcionesFiltro}
                valor={filtroActual}
                alElegir={setFiltro}
                bloqueado={!gruposPorMiembro && !filtroActual}
              />
              {falloGrupos ? (
                <View className="mb-3 gap-2">
                  <Muted>No se pudieron cargar los discipulados.</Muted>
                  <Button title="Reintentar" variant="outline" size="sm"
                    onPress={() => { void recargarGrupos(); void vinculos.refetch(); }} />
                </View>
              ) : !gruposPorMiembro && <Muted className="mb-3">Cargando discipulados…</Muted>}
              {!isLoading && !isError && !esperandoFiltro && (
                <Body style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
                  {filtrados.length} {filtrados.length === 1 ? "miembro" : "miembros"}
                </Body>
              )}
              {conCuenta && !isLoading && !isError && !esperandoFiltro && (
                <Muted>{totalConCuenta} con cuenta · {filtrados.length - totalConCuenta} sin cuenta</Muted>
              )}
              {errorCuentas && (
                <Button title="Reintentar carga de cuentas" variant="outline" size="sm" onPress={() => recargarCuentas()} />
              )}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <Body accessibilityRole="header" className="mb-1.5 ml-2 mt-2"
              style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
              {section.title}
            </Body>
          )}
          renderItem={({ item, index, section }) => {
            const grupos = gruposPorMiembro?.get(item.id);
            const tieneCuenta = conCuenta?.has(item.id);
            const ultima = index === section.data.length - 1;
            const tono = item.id.charCodeAt(0) % 2 ? "gold" : "navy";
            return (
              <Pulsable
                accessibilityRole="button"
                onPress={() => router.push({ pathname: "/miembro/[id]", params: { id: item.id } })}
                className={`bg-white px-4 active:opacity-70 ${index === 0 ? "rounded-t-2xl" : ""} ${ultima ? "rounded-b-2xl" : ""}`}
              >
                <View className="flex-row items-center gap-3 py-3">
                  <Avatar name={item.nombre} foto={urlFotoPerfil(conCuenta?.get(item.id))} size={44} tone={tono} />
                  <View className="flex-1">
                    <View className="flex-row items-center gap-2">
                      <Body className="shrink" style={{ fontFamily: fonts.sansBold, color: colors.primary, lineHeight: 22 }}>
                        {item.nombre} {item.apellido}
                      </Body>
                      <Chip tone="neutral">{item.sexo}</Chip>
                    </View>
                    {gruposPorMiembro && (
                      <View className="my-0.5 flex-row items-start gap-1.5">
                        <Ionicons name="people-outline" size={15}
                          style={{ marginTop: 2 }} color={grupos?.size ? colors.tertiary : colors.outline} />
                        <Muted className="flex-1" style={{ color: grupos?.size ? colors.primary : colors.onSurfaceVariant }}>
                          {grupos?.size ? [...grupos.values()].join(" · ") : "Sin discipulado"}
                        </Muted>
                      </View>
                    )}
                    <View className="flex-row flex-wrap items-center gap-x-3">
                      {tieneCuenta !== undefined && (
                        <View className="flex-row items-center gap-1.5">
                          <View className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: tieneCuenta ? colors.success : colors.outlineVariant }} />
                          <Muted style={{ color: colors.onSurfaceVariant }}>
                            {tieneCuenta ? "Con cuenta" : "Sin cuenta"}
                          </Muted>
                        </View>
                      )}
                      {item.telefono ? (
                        <Muted style={{ color: colors.onSurfaceVariant }}>
                          <Ionicons name="call-outline" size={12} /> {item.telefono}
                        </Muted>
                      ) : null}
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.outline} />
                </View>
                {!ultima && <View className="ml-14 h-px bg-black/5" />}
              </Pulsable>
            );
          }}
          ListEmptyComponent={
            isLoading ? <ActivityIndicator color={colors.primary} /> : isError ? (
              <ErrorCarga reintentar={() => void refetch()} />
            ) : esperandoFiltro ? undefined : q.trim() || filtroActual ? (
              <SinResultados limpiar={() => { setQ(""); setFiltro(null); Keyboard.dismiss(); }} />
            ) : (
              <EstadoVacio icono="people-outline" titulo="Tu primer miembro"
                detalle="Agregá una ficha para empezar a organizar el padrón de la iglesia."
                accion={{ texto: "Nuevo miembro", ejecutar: () => { setValidarNombre(false); setShowForm(true); } }} />
            )
          }
        />
      )}
    </KeyboardAvoidingView>
  );
}

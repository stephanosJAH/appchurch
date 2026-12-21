import { Pulsable } from "../../components/Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, SectionList, KeyboardAvoidingView, Platform, View } from "react-native";
import { Avatar, Body, Button, Card, Chip, Field, FondoDegradado, Label, Muted } from "../../components/ui";
import { formatHora } from "../../lib/date";
import { urlFotoPerfil } from "../../lib/storage";
import { colors, fonts } from "../../lib/theme";
import { DIAS_SEMANA, Miembro, Sexo } from "../../lib/types";
import { useMiembros, useUpsertMiembro } from "../../lib/queries/miembros";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { useCrearMiembroEnDiscipulado } from "../../lib/queries/participaciones";
import { useMiembrosConCuenta } from "../../lib/queries/profiles";
import { agruparPorApellido } from "../../lib/agruparPorApellido";

export default function AdminMiembros() {
  const router = useRouter();
  const { data: miembros = [], isLoading, isError, refetch } = useMiembros();
  const { data: discipulados = [] } = useDiscipulados();
  // Qué fichas ya tienen cuenta enlazada: sus datos personales los autogestiona
  // la persona (0021), así que el admin edita sabiendo que la ficha tiene dueño.
  const { data: conCuenta, isError: errorCuentas, refetch: recargarCuentas } = useMiembrosConCuenta();
  const crear = useCrearMiembroEnDiscipulado();
  const crearSuelto = useUpsertMiembro();

  // Buscador local sobre el padrón ya cargado (mismo patrón que el directorio
  // de "Nosotros"). Acá además busca por teléfono: es el otro dato con el que
  // el admin identifica una ficha.
  const [q, setQ] = useState("");
  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return miembros;
    const digitos = t.replace(/\D/g, "");
    return miembros.filter((m) => {
      if (`${m.nombre} ${m.apellido ?? ""}`.toLowerCase().includes(t)) return true;
      return digitos.length >= 3 && (m.telefono ?? "").replace(/\D/g, "").includes(digitos);
    });
  }, [miembros, q]);

  // Sobre lo filtrado, para que el conteo no contradiga a la lista de abajo.
  const totalConCuenta = filtrados.filter((m) => conCuenta?.has(m.id)).length;

  const lista = useRef<SectionList<Miembro>>(null);
  const secciones = useMemo(() => agruparPorApellido(filtrados), [filtrados]);

  const [showForm, setShowForm] = useState(false);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [sexo, setSexo] = useState<Sexo>("M");
  const [telefono, setTelefono] = useState("");
  const [discipuladoId, setDiscipuladoId] = useState<string | null>(null);

  const reset = () => {
    setNombre("");
    setApellido("");
    setSexo("M");
    setTelefono("");
    setDiscipuladoId(null);
    setShowForm(false);
  };

  const guardar = async () => {
    if (!nombre.trim()) {
      Alert.alert("Falta el nombre", "Ingresá al menos el nombre.");
      return;
    }
    try {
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
        headerRight: () => (
          <Button
            size="sm"
            title={showForm ? "Cancelar" : "+ Nuevo"}
            variant={showForm ? "outline" : "primary"}
            onPress={() => {
              lista.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
              setShowForm((v) => !v);
            }}
          />
        ),
      }} />
      <SectionList<Miembro>
        ref={lista}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        sections={secciones}
        keyExtractor={(m) => m.id}
        ListHeaderComponent={
          <View className="mb-3">
            {showForm && (
              <Card className="mb-4">
                <Field label="Nombre" value={nombre} onChangeText={setNombre} autoCapitalize="words" />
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
                <Label className="mb-1.5">Discipulado (opcional)</Label>
                <Muted className="mb-2">
                  Si todavía no participa de un grupo o su discipulado aún no existe, dejalo sin asignar.
                </Muted>
                <View className="mb-4 gap-2">
                  <Pulsable
                    onPress={() => setDiscipuladoId(null)}
                    className={`flex-row items-center gap-2 rounded-xl border p-3 active:opacity-70 ${
                      discipuladoId === null ? "border-navy bg-navy/5" : "border-black/10 bg-surface"
                    }`}
                  >
                    <Ionicons
                      name={discipuladoId === null ? "radio-button-on" : "radio-button-off"}
                      size={18}
                      color={discipuladoId === null ? colors.primary : colors.outline}
                    />
                    <Body className="text-ink">Sin discipulado por ahora</Body>
                  </Pulsable>
                  {discipulados.map((d) => {
                    const activo = discipuladoId === d.id;
                    return (
                      <Pulsable
                        key={d.id}
                        onPress={() => setDiscipuladoId(d.id)}
                        className={`flex-row items-center gap-2 rounded-xl border p-3 active:opacity-70 ${
                          activo ? "border-navy bg-navy/5" : "border-black/10 bg-surface"
                        }`}
                      >
                        <Ionicons
                          name={activo ? "radio-button-on" : "radio-button-off"}
                          size={18}
                          color={activo ? colors.primary : colors.outline}
                        />
                        <View className="flex-1">
                          <Body className="text-ink">
                            {d.nombre ?? d.descripcion_etaria ?? "Discipulado"}
                          </Body>
                          <Muted className="text-gold">
                            {DIAS_SEMANA[d.dia_semana]} · {formatHora(d.hora_inicio)}
                          </Muted>
                        </View>
                      </Pulsable>
                    );
                  })}
                </View>
                <Button title="Guardar" onPress={guardar} loading={crear.isPending || crearSuelto.isPending} />
              </Card>
            )}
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
            {!isLoading && !isError && (
              <Body style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
                {filtrados.length} {filtrados.length === 1 ? "miembro" : "miembros"}
              </Body>
            )}
            {conCuenta && !isLoading && !isError && (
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
            <Card>
              <Muted className="mb-3">No se pudieron cargar los miembros.</Muted>
              <Button title="Reintentar" onPress={() => refetch()} />
            </Card>
          ) : (
            <Card>
              <Muted>{q.trim() ? "Nadie coincide con la búsqueda." : "No hay miembros cargados."}</Muted>
            </Card>
          )
        }
      />
    </KeyboardAvoidingView>
  );
}

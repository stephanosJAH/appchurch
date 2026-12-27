import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { ErrorCarga, EstadoVacio, SinResultados } from "../../components/EstadoVacio";
import { BloqueLista, FilasCargando } from "../../components/FilaLista";
import { Pulsable, pulsoSeleccion } from "../../components/Movimiento";
import { Avatar, Body, Chip, Field, Label, Muted, Screen } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { useBlanquearPassword } from "../../lib/password";
import { urlFotoPerfil } from "../../lib/storage";
import { colors, fonts } from "../../lib/theme";
import { Profile, RolApp } from "../../lib/types";
import { useDiscipulados } from "../../lib/queries/discipulados";
import { nombreDePerfil, useProfiles, useUpdateRol } from "../../lib/queries/profiles";

const ROLES: { rol: RolApp; texto: string }[] = [
  { rol: "miembro", texto: "Miembro" },
  { rol: "obrero", texto: "Obrero" },
  { rol: "admin", texto: "Admin" },
];

function sinTildes(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Selector de rol: tres opciones de radio. La activa en azul; admin, en dorado
// claro con tinta oscura (nunca texto dorado sobre blanco).
function SelectorRol({ actual, bloqueado, cambiando, onElegir }: {
  actual: RolApp;
  bloqueado: boolean;
  cambiando: RolApp | null;
  onElegir: (rol: RolApp) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" className="mt-3 flex-row gap-2">
      {ROLES.map(({ rol, texto }) => {
        const activo = (cambiando ?? actual) === rol;
        const fondo = !activo
          ? colors.surfaceContainerLowest
          : rol === "admin" ? colors.tertiaryContainer : colors.primary;
        const tinta = !activo
          ? colors.primary
          : rol === "admin" ? colors.onTertiaryContainer : colors.onPrimary;
        return (
          <Pulsable
            key={rol}
            tipo="boton"
            disabled={bloqueado}
            accessibilityRole="radio"
            accessibilityLabel={texto}
            accessibilityState={{ checked: activo, disabled: bloqueado }}
            onPress={() => onElegir(rol)}
            className="flex-1 items-center rounded-lg py-2"
            style={{
              borderWidth: 1,
              borderColor: activo ? fondo : colors.hairline,
              backgroundColor: fondo,
              opacity: bloqueado && !activo ? 0.5 : 1,
            }}
          >
            <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 14, color: tinta }}>{texto}</Text>
          </Pulsable>
        );
      })}
    </View>
  );
}

export default function AdminUsuarios() {
  const router = useRouter();
  const { profile: yo } = useAuth();
  const consulta = useProfiles();
  const profiles = consulta.data ?? [];
  const { data: discipulados = [] } = useDiscipulados();
  const updateRol = useUpdateRol();
  const blanquear = useBlanquearPassword();
  // La temporal solo existe en la respuesta de la RPC: se muestra acá, junto a
  // la cuenta, para que el admin la dicte. Al salir de la pantalla se pierde.
  const [temporal, setTemporal] = useState<{ id: string; pw: string } | null>(null);
  const [errorBlanqueoDe, setErrorBlanqueoDe] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [errorDe, setErrorDe] = useState<string | null>(null);

  const pendientesCount = profiles.filter((p) => p.rol === "pendiente").length;
  const activos = useMemo(
    () =>
      profiles
        .filter((p) => p.rol !== "pendiente")
        .sort((a, b) => (nombreDePerfil(a) ?? "").localeCompare(nombreDePerfil(b) ?? "")),
    [profiles]
  );
  const busqueda = sinTildes(q.trim());
  const visibles = useMemo(
    () =>
      !busqueda
        ? activos
        : activos.filter((p) =>
            sinTildes(`${nombreDePerfil(p) ?? ""} ${p.username ?? ""}`).includes(busqueda)
          ),
    [activos, busqueda]
  );

  // profileId -> nombre del grupo que lidera
  const grupoDe = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of discipulados) {
      if (d.discipulador_id) m.set(d.discipulador_id, d.nombre ?? d.descripcion_etaria ?? "un grupo");
    }
    return m;
  }, [discipulados]);

  const cambiarRol = (p: Profile, rol: RolApp) => {
    if (p.rol === rol || updateRol.isPending) return;
    const accion = () => {
      pulsoSeleccion();
      setErrorDe(null);
      updateRol.mutate({ id: p.id, rol }, { onError: () => setErrorDe(p.id) });
    };
    if (rol === "admin") {
      Alert.alert(
        "Hacer administrador",
        `${nombreDePerfil(p) ?? "Este usuario"} va a tener acceso total: crear discipulados y gestionar todo.`,
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Hacer administrador", onPress: accion },
        ]
      );
    } else {
      accion();
    }
  };

  const blanquearPassword = (p: Profile) => {
    if (blanquear.isPending) return;
    const nombre = nombreDePerfil(p) ?? "Esta persona";
    Alert.alert(
      "Blanquear contraseña",
      `${nombre} va a tener una contraseña temporal para entrar, y al hacerlo tendrá que elegir una nueva. Se cierra su sesión en los teléfonos donde la tenga abierta.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Blanquear",
          style: "destructive",
          onPress: () => {
            setErrorBlanqueoDe(null);
            setTemporal(null);
            blanquear.mutate(p.id, {
              onSuccess: (pw) => setTemporal({ id: p.id, pw }),
              onError: () => setErrorBlanqueoDe(p.id),
            });
          },
        },
      ]
    );
  };

  let lista;
  if (consulta.isPending) {
    lista = <FilasCargando />;
  } else if (consulta.isError && !consulta.data) {
    lista = <ErrorCarga reintentar={() => void consulta.refetch()} />;
  } else if (activos.length === 0) {
    lista = (
      <EstadoVacio
        icono="person-circle-outline"
        titulo="Todavía no hay usuarios"
        detalle="Cada persona aparece acá cuando crea su cuenta y un líder la habilita."
      />
    );
  } else if (visibles.length === 0) {
    lista = <SinResultados limpiar={() => setQ("")} />;
  } else {
    lista = (
      <BloqueLista>
        {visibles.map((p, i) => {
          const esYo = p.id === yo?.id;
          const grupo = grupoDe.get(p.id);
          const nombre = nombreDePerfil(p) ?? "Sin nombre";
          const cambiando =
            updateRol.isPending && updateRol.variables?.id === p.id ? updateRol.variables.rol : null;
          return (
            <View
              key={p.id}
              className="py-3.5"
              style={i ? { borderTopWidth: 1, borderTopColor: colors.hairline } : undefined}
            >
              <View className="flex-row items-center gap-3">
                <Avatar name={nombre} foto={urlFotoPerfil(p.foto_path)} size={44} tone={p.rol === "admin" ? "gold" : "navy"} />
                <View className="flex-1">
                  <View className="flex-row items-center gap-2">
                    <Body className="shrink text-ink" numberOfLines={1} style={{ fontFamily: fonts.sansSemibold }}>
                      {nombre}
                    </Body>
                    {esYo && <Chip tone="neutral">Vos</Chip>}
                  </View>
                  <Muted numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>
                    {p.username ? `@${p.username} · ` : ""}
                    {grupo ? `Lidera «${grupo}»` : "Sin grupo a cargo"}
                  </Muted>
                </View>
              </View>
              <SelectorRol
                actual={p.rol}
                bloqueado={esYo || updateRol.isPending}
                cambiando={cambiando}
                onElegir={(rol) => cambiarRol(p, rol)}
              />
              {esYo ? (
                <Muted className="mt-1.5" style={{ color: colors.onSurfaceVariant }}>
                  No podés cambiar tu propio rol.
                </Muted>
              ) : errorDe === p.id ? (
                <Muted className="mt-1.5 text-danger" accessibilityLiveRegion="polite">
                  No se pudo cambiar el rol. Probá de nuevo.
                </Muted>
              ) : null}
              {!esYo && temporal?.id === p.id ? (
                <View
                  className="mt-3 rounded-xl bg-gold-container px-4 py-3"
                  accessible
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={`Contraseña temporal: ${temporal.pw.split("").join(" ")}. Dictásela; al entrar va a elegir una nueva.`}
                >
                  <Muted style={{ color: colors.onTertiaryContainer }}>Contraseña temporal</Muted>
                  <Text
                    selectable
                    style={{ fontFamily: fonts.sansBold, fontSize: 22, letterSpacing: 2, color: colors.onTertiaryContainer }}
                  >
                    {temporal.pw}
                  </Text>
                  <Muted className="mt-1" style={{ color: colors.onTertiaryContainer }}>
                    Dictásela en persona o por un medio privado. Al entrar va a elegir una nueva; no se vuelve a mostrar.
                  </Muted>
                </View>
              ) : !esYo ? (
                <Pulsable
                  onPress={() => blanquearPassword(p)}
                  disabled={blanquear.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={`Blanquear contraseña de ${nombre}`}
                  hitSlop={8}
                  className="mt-3 flex-row items-center gap-1.5 self-start"
                >
                  <Ionicons name="key-outline" size={16} color={colors.primary} />
                  <Text style={{ fontFamily: fonts.sansSemibold, fontSize: 14, color: colors.primary }}>
                    {blanquear.isPending && blanquear.variables === p.id ? "Blanqueando…" : "Blanquear contraseña"}
                  </Text>
                </Pulsable>
              ) : null}
              {errorBlanqueoDe === p.id ? (
                <Muted className="mt-1.5 text-danger" accessibilityLiveRegion="polite">
                  No se pudo blanquear la contraseña. Probá de nuevo.
                </Muted>
              ) : null}
            </View>
          );
        })}
      </BloqueLista>
    );
  }

  return (
    <Screen>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={consulta.isRefetching} onRefresh={() => void consulta.refetch()} />
        }
      >
        {pendientesCount > 0 && (
          <Pulsable
            onPress={() => router.push("/aprobaciones")}
            accessibilityRole="button"
            accessibilityLabel={`${pendientesCount} ${pendientesCount === 1 ? "cuenta pendiente" : "cuentas pendientes"}. Revisar y habilitar`}
            className="mb-5 flex-row items-center gap-3 rounded-2xl bg-gold-container px-4 py-3.5"
          >
            <View className="h-9 w-9 items-center justify-center rounded-full bg-white">
              <Ionicons name="person-add-outline" size={18} color={colors.primary} />
            </View>
            <View className="flex-1">
              <Body style={{ fontFamily: fonts.sansSemibold, color: colors.onTertiaryContainer }}>
                {pendientesCount} {pendientesCount === 1 ? "cuenta pendiente" : "cuentas pendientes"}
              </Body>
              <Muted style={{ color: colors.onTertiaryContainer }}>Revisar y habilitar</Muted>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onTertiaryContainer} />
          </Pulsable>
        )}

        {activos.length > 0 && (
          <Field
            icon="search-outline"
            placeholder="Buscar por nombre o usuario"
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            rightIcon={q ? "close-circle" : undefined}
            onRightIconPress={() => setQ("")}
          />
        )}

        {!consulta.isPending && activos.length > 0 && (
          <Label className="mb-2 px-1">
            {busqueda ? `Coincidencias · ${visibles.length}` : `Usuarios habilitados · ${activos.length}`}
          </Label>
        )}
        {lista}
      </ScrollView>
    </Screen>
  );
}

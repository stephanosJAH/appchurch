import { Pulsable } from "./Movimiento";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { SectionList, type SectionListRenderItem, Linking, View } from "react-native";
import { agruparPorApellido } from "../lib/agruparPorApellido";
import { diasHastaCumple, formatCumple } from "../lib/date";
import { useDirectorio } from "../lib/queries/directorio";
import { urlFotoPerfil } from "../lib/storage";
import { acuarela, colors, fonts } from "../lib/theme";
import { DirectorioEntry } from "../lib/types";
import { Avatar, Body, Button, Card, Field, Muted, SkeletonRows } from "./ui";

const soloDigitos = (tel: string) => tel.replace(/\D/g, "");

// Lista del directorio: nombre, cumpleaños y contacto (llamar / WhatsApp).
// Visible para todo miembro activo (RLS de la vista `directorio`). Se usa tanto
// en la ruta standalone (/directorio) como en la pestaña "Nosotros" del feed.
export function DirectorioList({ sobreAzul = false }: { sobreAzul?: boolean }) {
  const { data: personas = [], isLoading, isError, refetch } = useDirectorio();
  const [q, setQ] = useState("");

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return personas;
    return personas.filter((p) => `${p.nombre} ${p.apellido ?? ""}`.toLowerCase().includes(t));
  }, [personas, q]);

  const secciones = useMemo(() => agruparPorApellido(filtradas), [filtradas]);

  const llamar = (tel: string) => Linking.openURL(`tel:${tel}`).catch(() => {});
  const whatsapp = (tel: string) => Linking.openURL(`https://wa.me/${soloDigitos(tel)}`).catch(() => {});

  const renderItem: SectionListRenderItem<DirectorioEntry> = ({ item: p, index, section }) => {
    const ultima = index === section.data.length - 1;
    const nombre = `${p.nombre} ${p.apellido ?? ""}`.trim();
    const cumpleHoy = diasHastaCumple(p.fecha_nacimiento) === 0;
    return (
      <View className={`bg-white px-4 ${index === 0 ? "rounded-t-2xl" : ""} ${ultima ? "rounded-b-2xl" : ""}`}>
        <View className="flex-row items-center gap-3 py-3">
          <Avatar name={nombre} foto={urlFotoPerfil(p.foto_path)} size={44} tone={p.id.charCodeAt(0) % 2 ? "gold" : "navy"} />
          <View className="flex-1">
            <Body style={{ fontFamily: fonts.sansBold, color: colors.primary, lineHeight: 22 }}>
              {nombre}
            </Body>
            {p.fecha_nacimiento ? (
              <View className="mt-0.5 flex-row items-center gap-1">
                <Ionicons name="gift-outline" size={13} color={cumpleHoy ? colors.cumple : colors.outline} />
                <Muted className="capitalize" style={cumpleHoy ? { color: colors.cumple } : undefined}>
                  {formatCumple(p.fecha_nacimiento)}
                </Muted>
              </View>
            ) : null}
          </View>
          {p.telefono ? (
            <View className="flex-row gap-2">
              <Pulsable
                accessibilityRole="button"
                accessibilityLabel={`Enviar WhatsApp a ${nombre}`}
                onPress={() => whatsapp(p.telefono!)}
                hitSlop={6}
                className="h-10 w-10 items-center justify-center rounded-full bg-surface-mid active:opacity-70"
              >
                <Ionicons name="logo-whatsapp" size={19} color={colors.primary} />
              </Pulsable>
              <Pulsable
                accessibilityRole="button"
                accessibilityLabel={`Llamar a ${nombre}`}
                onPress={() => llamar(p.telefono!)}
                hitSlop={6}
                className="h-10 w-10 items-center justify-center rounded-full bg-surface-mid active:opacity-70"
              >
                <Ionicons name="call-outline" size={18} color={colors.primary} />
              </Pulsable>
            </View>
          ) : null}
        </View>
        {!ultima && <View className="ml-14 h-px bg-black/5" />}
      </View>
    );
  };

  // Sin fondo propio: la lista se embebe en la pestaña "Nosotros" del feed y
  // también es la pantalla `app/directorio.tsx`; el degradado lo pone quien la
  // contiene.
  return (
    <View className="flex-1">
      <View className="px-4 pt-3">
        {sobreAzul && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute", top: 0, left: 0, right: 0, height: "50%",
              backgroundColor: acuarela.medianoche,
            }}
          />
        )}
        <Field
          icon="search-outline"
          placeholder="Buscar por nombre"
          value={q}
          onChangeText={setQ}
          autoCapitalize="none"
        />
      </View>
      <SectionList<DirectorioEntry>
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
        sections={secciones}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          !isLoading && !isError ? (
            <Body className="mb-3" style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
              Directorio ({filtradas.length})
            </Body>
          ) : undefined
        }
        renderSectionHeader={({ section }) => (
          <Body accessibilityRole="header" className="mb-1.5 ml-2 mt-2"
            style={{ fontFamily: fonts.sansBold, color: colors.primary }}>
            {section.title}
          </Body>
        )}
        ListEmptyComponent={
          isLoading ? (
            // Filas fantasma con la silueta de la ficha (avatar, nombre,
            // cumpleaños y los botones de contacto a la derecha).
            <SkeletonRows count={6} accesorio={88} />
          ) : isError ? (
            <Card>
              <Muted className="mb-3">No se pudo cargar el directorio.</Muted>
              <Button title="Reintentar" onPress={() => refetch()} />
            </Card>
          ) : (
            <Card>
              <Muted>{q.trim() ? "Nadie coincide con la búsqueda." : "El directorio está vacío."}</Muted>
            </Card>
          )
        }
      />
    </View>
  );
}

import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EstadoVacio } from "../../components/EstadoVacio";
import { BloqueLista, FilaLista } from "../../components/FilaLista";
import { Field, Label, Screen } from "../../components/ui";
import { colors } from "../../lib/theme";

type Entrada = {
  icono: keyof typeof Ionicons.glyphMap;
  titulo: string;
  detalle: string;
  ruta: Href;
};

// Agrupado por tema, con el rótulo fuera del bloque como en Perfil: diez
// entradas sueltas obligaban a leerlas todas para encontrar una.
const SECCIONES: { titulo: string; entradas: Entrada[] }[] = [
  {
    titulo: "Personas",
    entradas: [
      { icono: "people-outline", titulo: "Miembros", detalle: "Padrón de la iglesia, con o sin cuenta", ruta: "/admin/miembros" },
      { icono: "person-circle-outline", titulo: "Usuarios", detalle: "Cuentas y permisos de acceso", ruta: "/admin/usuarios" },
    ],
  },
  {
    titulo: "Grupos",
    entradas: [
      { icono: "git-network-outline", titulo: "Discipulados", detalle: "Crear grupos y asignar discipulador", ruta: "/admin/discipulados" },
      { icono: "sparkles-outline", titulo: "Ministerios", detalle: "Áreas de la iglesia, sus líderes y su gente", ruta: "/admin/ministerios" },
      { icono: "archive-outline", titulo: "Discipulados dados de baja", detalle: "Consultar el motivo y reactivar", ruta: "/admin/bajas" },
    ],
  },
  {
    titulo: "Agenda",
    entradas: [
      { icono: "calendar-outline", titulo: "Eventos", detalle: "Encuentros únicos con fecha", ruta: "/admin/eventos" },
      { icono: "repeat-outline", titulo: "Actividades semanales", detalle: "Reuniones con día y horario fijo", ruta: "/admin/actividades" },
    ],
  },
  {
    titulo: "Reuniones",
    entradas: [
      { icono: "clipboard-outline", titulo: "Reunión de obreros", detalle: "Participantes y acta de lo tratado", ruta: "/admin/reuniones-obreros" },
      { icono: "people-circle-outline", titulo: "Reunión general", detalle: "Participantes y resumen de lo tratado", ruta: "/admin/reuniones-generales" },
    ],
  },
  {
    titulo: "Finanzas",
    entradas: [
      { icono: "wallet-outline", titulo: "Ofrendas", detalle: "Resumen mensual de discipulados y ministerios", ruta: "/admin/ofrendas" },
    ],
  },
];

function IconoEntrada({ nombre }: { nombre: keyof typeof Ionicons.glyphMap }) {
  return (
    <View className="h-10 w-10 items-center justify-center rounded-full bg-gold-container">
      <Ionicons name={nombre} size={20} color={colors.primary} />
    </View>
  );
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function AdminIndex() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lista = useRef<ScrollViewInstance>(null);
  const [busqueda, setBusqueda] = useState("");
  function buscar(texto: string) {
    setBusqueda(texto);
    lista.current?.scrollTo({ y: 0, animated: false });
  }
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  const secciones = SECCIONES.map(({ titulo, entradas }) => ({
    titulo,
    entradas: entradas.filter(e => {
      const contenido = normalizar([titulo, e.titulo, e.detalle].join(" "));
      return palabras.every(p => contenido.includes(p));
    }),
  })).filter(s => s.entradas.length > 0);

  return (
    <Screen>
      <View className="px-4 pt-4">
        <Field
          icon="search-outline"
          placeholder="Buscar en administración"
          accessibilityLabel="Buscar en administración"
          value={busqueda}
          onChangeText={buscar}
          rightIcon={busqueda ? "close-circle" : undefined}
          onRightIconPress={() => buscar("")}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>
      <ScrollView
        ref={lista}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 16 }}
        showsVerticalScrollIndicator={false}
      >
        {!secciones.length && (
          <EstadoVacio icono="search-outline" titulo="Sin coincidencias"
            detalle="Probá con otra palabra, como miembros o eventos."
            accion={{ texto: "Limpiar búsqueda", ejecutar: () => buscar("") }} />
        )}
        {secciones.map((s) => (
          <View key={s.titulo} className="mb-6">
            <View accessible accessibilityRole="header">
              <Label className="mb-2 ml-1">{s.titulo}</Label>
            </View>
            <BloqueLista>
              {s.entradas.map((e, i) => (
                <FilaLista
                  key={e.titulo}
                  primero={i === 0}
                  inicio={<IconoEntrada nombre={e.icono} />}
                  titulo={e.titulo}
                  detalle={e.detalle}
                  onPress={() => router.push(e.ruta)}
                  accessibilityLabel={`${e.titulo}. ${e.detalle}`}
                />
              ))}
            </BloqueLista>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

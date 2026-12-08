import { Tabs } from "expo-router";
import { PESTANAS } from "../../components/BarraNavegacion";

// La barra de pestañas la dibuja `BarraNavegacion` desde el layout raíz, para
// que también se vea en las pantallas de detalle. Acá solo se declaran las
// pestañas (el `Tabs` sigue decidiendo cuál está montada).
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={() => null}>
      {PESTANAS.map((p) => (
        <Tabs.Screen key={p.name} name={p.name} options={{ title: p.title }} />
      ))}
    </Tabs>
  );
}

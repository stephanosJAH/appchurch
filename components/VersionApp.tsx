import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { Muted } from "./ui";

// Versión que está corriendo, al pie del Perfil. Sirve para saber si un update
// de EAS ya llegó al teléfono: "APK original" = el código que vino instalado;
// si no, la fecha del update que está corriendo y el inicio de su id (el mismo
// que muestra el panel de EAS).
export function VersionApp() {
  const version = Constants.expoConfig?.version ?? "—";

  let detalle: string;
  if (!Updates.isEnabled) {
    detalle = "desarrollo";
  } else if (Updates.isEmbeddedLaunch || !Updates.createdAt) {
    detalle = "APK original";
  } else {
    const fecha = Updates.createdAt.toLocaleString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    detalle = `update del ${fecha} · ${Updates.updateId?.slice(0, 8) ?? ""}`;
  }
  const canal = Updates.channel ? ` · ${Updates.channel}` : "";

  return (
    <Muted className="mt-2 self-center text-center text-xs">
      Versión {version} · {detalle}
      {canal}
    </Muted>
  );
}

import Constants from "expo-constants";
import { Muted } from "./ui";

// Versión de la app, al pie del Perfil.
export function VersionApp() {
  return (
    <Muted className="mt-2 self-center text-center text-xs">
      Versión {Constants.expoConfig?.version ?? "—"}
    </Muted>
  );
}

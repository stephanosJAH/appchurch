# Expo SDK 58

Este proyecto usa **Expo SDK 58** (compatible con Expo Go 58 del usuario).
Consultá los docs versionados en https://docs.expo.dev/versions/v58.0.0/ antes
de escribir o actualizar código. No subas el SDK sin confirmar con el usuario:
Expo Go instala siempre la última versión desde Play Store y sólo corre apps del
SDK que le corresponde.

`.npmrc` fija `legacy-peer-deps=true`: `@react-native-community/datetimepicker`
declara un peer opcional a `react-native-windows`, que sólo llega hasta RN 0.85 y
choca con la 0.88 del SDK 58. Sin eso, todo `npm install` falla con ERESOLVE.
Como consecuencia npm ya no instala peers solos — si agregás una dependencia,
corré `npx expo-doctor` para detectar peers faltantes (así apareció `expo-font`).

## Informes de discipulados

Guardá los informes y las fichas generadas directamente en Descargas, salvo que
el usuario indique otro destino. Si usás archivos temporales, eliminá solo los
que generaste una vez verificada la copia final. Conservá la plantilla de
`assets/ficha-discipulado.pdf`.

## Diseño de interfaz de pdapp

Antes de crear o modificar vistas, componentes visuales o flujos de navegación, leé y aplicá la [guía visual de pdapp](docs/GUIA-VISUAL.md). Elegí una pantalla de referencia y usá la lista de revisión al terminar. Las indicaciones explícitas del usuario tienen prioridad.

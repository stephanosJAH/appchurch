# Primera beta de pdapp en iPhone

El objetivo inicial es probar con el titular de la cuenta en TestFlight. No hace falta lanzar la app en la tienda ni decidir todavía si será pública o no listada.

## Antes de compilar

1. Elegir el titular de la app. Si será la iglesia como entidad legal, revisar el [alta de organizaciones](https://developer.apple.com/programs/enroll/) y la [posible exención para entidades sin fines de lucro](https://developer.apple.com/support/membership-fee-waiver/). El alta individual identifica a la persona como vendedor. Activar la autenticación de dos factores y completar la inscripción.
2. En el equipo de Apple correcto, registrar el identificador explícito `com.ampiup.appchurch` si está disponible. Crear la aplicación iOS en App Store Connect con el mismo identificador. El nombre visible del proyecto es pdapp. Si ese identificador ya pertenece a otro equipo, resolver la titularidad antes de firmar.
3. Revisar el [cuestionario de cifrado](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance/). La configuración declara `ITSAppUsesNonExemptEncryption: false`. La sesión usa AES mediante `aes-js` además del llavero de iOS. Validar la declaración antes de subir la beta.
4. Verificar que las migraciones correspondientes a la versión estén aplicadas en el entorno elegido. No aplicar cambios a producción para probar. El perfil testflight hereda el servidor y las variables de producción. El canal separado solo aísla actualizaciones de código. Para pruebas con terceros, usar un proyecto de datos aislado con registros ficticios y configurar ambas variables de Supabase en el perfil de prueba, reemplazando las heredadas.

## Desde Windows

Usar EAS CLI con acceso al proyecto Expo de ampiup. Compilar en la nube con una imagen que cumpla los [requisitos de Apple](https://developer.apple.com/news/upcoming-requirements/). Comprobar el equipo de firma al aceptar la gestión de credenciales de EAS.

~~~sh
eas whoami
npx tsc --noEmit
npm run build:testflight
~~~

Al terminar, comprobar que es el build de iOS del canal testflight. Seleccionar ese build en el envío interactivo.

~~~sh
npm run submit:testflight
~~~

[EAS Submit](https://docs.expo.dev/submit/ios/) carga el binario en App Store Connect. Esperar al procesamiento y resolver los avisos de cumplimiento. En TestFlight crear un grupo interno, agregar la compilación y al titular, aceptar la invitación en el iPhone e instalar desde TestFlight. Para personas de la iglesia ajenas al equipo usar pruebas externas y la revisión correspondiente, sin otorgarles acceso administrativo.

## Qué probar

- Instalar desde cero, iniciar sesión, cerrar y reabrir la app. Revisar teclado, áreas seguras y texto ampliado.
- Probar cuenta pendiente, miembro aprobado, obrero y administrador. Verificar que cada rol vea solo los grupos y datos que le corresponden.
- Comprobar fecha y hora, fotos, adjuntos y exportación de fichas desde Historial con Guardar en Archivos. Cancelar y reintentar, también sin conexión.
- Con cuentas descartables y datos de prueba, comprobar asistencia, ofrendas, recuperación de contraseña y eliminación de cuenta. Revisar qué conserva el padrón.

## Antes de la revisión pública

Publicar páginas HTTPS con contacto real y política de privacidad. Definir `EXPO_PUBLIC_PRIVACY_URL` y `EXPO_PUBLIC_SUPPORT_URL` en el entorno EAS usado por la compilación y en local para probar. Generar una nueva compilación y comprobar los enlaces en ingreso, cuenta pendiente y perfil.

Revisar el acceso a las fotos mediante URL pública, la visibilidad del directorio, el uso y retención de registros de asistencia y las exportaciones. Aclarar qué se conserva al eliminar la cuenta y cómo solicitar correcciones o eliminación de datos. Completar las [declaraciones de privacidad](https://developer.apple.com/app-store/app-privacy-details/) según el tratamiento real, incluidos datos sensibles cuando corresponda.

Preparar capturas con datos ficticios, descripción, clasificación por edades y acceso de revisión ya aprobado y aislado de datos reales. Verificar las [pautas de revisión](https://developer.apple.com/app-store/review/guidelines/).

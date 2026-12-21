# Ajustes de la organización

El perfil reúne escudo, nombre, dirección pública y zona horaria. La revisión muestra solo los cambios pendientes. La vista previa es local hasta confirmar.

## Sub-features

- Franja de identidad, estado del portal y escudo local.
- Validación de la dirección, revisión, guardado y descarte.
- Lectura sin edición, acceso denegado y enlaces de administración.

## How to get to it (user POV)

En la organización, abrir «Ajustes» desde la barra lateral o desde «Buscar o ir a…». La ruta directa es `/orgs/$orgId/settings`. Para comprobar permisos de lectura, abrir la misma ruta como staff y como usuario sin acceso.

## Driving it with verify-futrob

1. Con el perfil de organizador, capturar la franja y el destino de «Abrir portal» si la organización tiene competiciones públicas. Cambiar nombre, dirección pública y zona horaria. Comprobar que el enlace mantiene la dirección guardada.
2. Abrir «Revisar cambios». Comparar los valores y pulsar «Volver». Intentar navegar a Auditoría, seguir editando y descartar. Comprobar los valores iniciales. Probar una dirección inválida y la selección y retirada de un escudo local.
3. Capturar los destinos disponibles de Administración y el portal, y volver a Ajustes. Verificar la revisión en escritorio y móvil.
4. En una organización desechable de una base aislada, confirmar con «Guardar cambios», leer el perfil tras recargar y verificar el portal si está publicado. Restaurar los valores y comprobarlos otra vez.
5. Sin permiso de edición, comprobar que no hay formulario y que cada acceso depende de su permiso. Con una respuesta 403 al consultar el perfil, comprobar «Volver al espacio personal».

## Gotchas

En una base compartida, probar hasta la revisión y descartar. Registrar el guardado como pendiente de integración. Si el perfil se guarda y el escudo falla, el siguiente intento debe incluir solo el escudo. Un portal sin competiciones públicas carece de enlace.

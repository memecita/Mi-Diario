# Mi archivo

Aplicación web personal con cuentas públicas, diarios privados, biblioteca y álbum de fotografías. La interfaz está hecha con HTML, CSS y JavaScript; Supabase proporciona autenticación, PostgreSQL y almacenamiento privado.

## Requisitos

- Cuenta y proyecto en [Supabase](https://supabase.com/dashboard).
- Python 3 para iniciar el servidor local (o cualquier servidor estático).
- Navegador moderno.
- Conexión a Internet para cargar Supabase y las fuentes web.

## 1. Configurar Supabase

1. Creá un proyecto en Supabase.
2. Abrí **SQL Editor**.
3. Copiá todo el contenido de `supabase-setup.sql`, ejecutalo y esperá que termine sin errores.
4. En **Project Settings > API** copiá la **Project URL** y la **publishable key** (o la clave `anon` heredada).
5. Abrí `cloud.js` y reemplazá:
   - `PEGAR_URL_DE_SUPABASE` por la Project URL.
   - `PEGAR_CLAVE_PUBLICABLE` por la publishable key.
6. En **Authentication > URL Configuration**, agregá `http://localhost:8000` a Site URL / Redirect URLs.
7. En **Authentication > Providers > Email**, revisá la configuración de confirmación de correo. Si está activada, cada persona debe confirmar su correo antes de iniciar sesión.

**Seguridad:** nunca pegues una clave `service_role` o `secret` en `cloud.js`. El navegador solo debe usar la clave publicable. La privacidad se aplica con RLS y políticas del bucket privado.

## 2. Ejecutar localmente

Abrí una terminal dentro de la carpeta `mi-archivo` y ejecutá:

```bash
python -m http.server 8000
```

Abrí:

```text
http://localhost:8000
```

No abras `index.html` haciendo doble clic: los módulos JavaScript necesitan un servidor local.

## 3. Cuentas y datos

- El registro es público.
- Cada cuenta nueva recibe automáticamente 100 páginas de diario.
- El diario guarda título, fecha, texto y foto adjunta.
- Se pueden crear más páginas; no se permite bajar de 100 páginas.
- Anterior y Siguiente recorren las páginas por número.
- Biblioteca, fotos y notas se guardan en Supabase.
- Las fotografías se suben al bucket privado `private-memories`.
- RLS restringe los registros al usuario propietario.
- Cerrar sesión no borra los datos.

## 4. Privacidad y administración

El rol inicial de cada cuenta es `user`. El campo `role` no puede editarse desde el navegador mediante los permisos normales. Si más adelante querés habilitar una cuenta administradora, asigná el rol desde el SQL Editor de Supabase, después de verificar el ID de usuario:

```sql
update public.profiles
set role = 'admin'
where id = 'UUID_VERIFICADO_DE_LA_CUENTA';
```

La interfaz de administración todavía no está incluida en esta versión. No compartas credenciales de Supabase ni claves privadas.

## 5. Limitaciones actuales

- La recuperación de contraseña envía el correo mediante Supabase; el flujo final depende de configurar correctamente las URL permitidas y la plantilla de correo.
- El proyecto está preparado para ejecutarse localmente, pero para que otras personas accedan desde Internet tendrás que desplegarlo en un hosting estático y actualizar las URL permitidas de Supabase.
- No se sincronizan automáticamente los datos que estaban guardados en una versión anterior del sitio en IndexedDB. Exportalos o conservá una copia antes de abandonar esa versión.


## Actualización para guardar notas dentro de cada libro

Si la tabla `public.books` ya existía antes de esta versión, ejecutá una sola vez en Supabase > SQL Editor:

```sql
alter table public.books
add column if not exists notes text not null default '';
```

Esto agrega el campo de notas sin borrar los libros que ya tenés.


## Publicar en GitHub Pages y recuperar contraseñas

1. Subí el contenido de esta carpeta `mi-archivo` a un repositorio de GitHub.
2. En GitHub, abrí **Settings → Pages** y publicá desde la rama `main` y la carpeta `/ (root)` (si subiste estos archivos a la raíz del repositorio). Si los pusiste dentro de una subcarpeta, seleccioná esa carpeta cuando GitHub Pages lo permita o mové los archivos a la raíz.
3. Tu dirección pública tendrá un formato parecido a `https://TU-USUARIO.github.io/NOMBRE-DEL-REPOSITORIO/`.
4. En Supabase abrí **Authentication → URL Configuration**:
   - **Site URL:** pegá la dirección pública completa de tu página, terminada en `/`.
   - **Redirect URLs:** agregá esa misma dirección y también `https://TU-USUARIO.github.io/**` para permitir los enlaces de recuperación dentro de GitHub Pages.
5. Guardá los cambios. La recuperación de contraseña ahora vuelve a la dirección exacta de la página desde la que se solicitó, incluso si el repositorio se publica dentro de una subcarpeta.
6. Probá **Olvidé mi contraseña** desde la página publicada y solicitá un correo nuevo. Los correos anteriores pueden conservar el enlace viejo.

El formulario para elegir una contraseña nueva ya está incluido: al abrir un enlace válido de recuperación, la página muestra los campos de contraseña nueva y confirmación.

**Importante:** GitHub Pages publica el sitio, pero no reemplaza Supabase. La URL y la clave `sb_publishable` configuradas en `cloud.js` deben corresponder a tu proyecto. Nunca pongas una clave `service_role` en el navegador.

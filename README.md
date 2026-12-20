# Petrus QR

QR dinámicos de Petrus Tech: **el QR impreso no cambia, el contenido sí.**

Cada QR apunta a una URL fija y corta (`https://<dominio>/q/AB12cd3`). Desde el panel se
publica lo que muestra: planos en PDF, una imagen, un link o un texto, y se puede cambiar
cuando quieras sin reimprimir el QR.

## Cómo funciona

| Ruta | Qué hace |
|---|---|
| `/q/<slug>` | **Va dentro del QR.** Registra el escaneo y redirige: a la URL si el contenido es un link, o al visor en cualquier otro caso. Respuesta 302 sin caché. Si el QR se reemplazó por estar comprometido, el código viejo queda en `qr_retired_slugs`: cuenta el intento y el visor dice «Este QR fue reemplazado». |
| `/v/<slug>` | Visor público (sin login). Planos con zoom, una página a la vez. Es el link que se comparte. |
| `/v/<slug>/aviso` | POST: aviso de un técnico (retroalimentación de terreno, si la cuenta la tiene). Foto opcional al bucket privado. |
| `/` | Página promocional + formulario de contacto (tabla `leads`). El logo del visor enlaza aquí con `?ref=<slug>` («Compartir Petrus QR»). |
| `/admin` | Panel (requiere login): crear QR, publicar contenido, historial, estadísticas, descargar QR en PNG/SVG. |
| `/admin/estructura` | Estructura del cliente: operación (ej: Minera Punta del Cobre) › sitio (Mina A, Planta A… tipo mina/planta) › sector opcional (Superficie, Subterránea). Cada QR va en un sitio o sector (`qr_codes.area_id`); la base mantiene `client_label` = «Operación › Sitio › Sector». «Mis QR» se muestra con ese árbol y avisos/trabajos se filtran por ubicación (`?ubic=op:<id>` o `area:<id>`). |
| `/admin/avisos` | Avisos de los técnicos: Nuevo → Leído → En reparación → Solucionado. «Solucionado» exige qué se hizo y quién; todo queda en el historial. «Spam» los saca de la bandeja y de los contadores sin borrarlos; alerta si un QR recibe 5+ avisos en 24 h. Por QR se puede exigir el N° de serie de la placa para reportar (`report_serial_required`). Separados por QR (selector y resumen por QR) y por tablero (`?qr=…&tablero=…`). |
| `/admin/qr/<id>/tableros` | Tableros físicos de un QR (un QR = un tipo de tablero con un plano). Serial, nombre, ubicación y observación; a mano o por CSV / Excel .xlsx (plantilla en `/admin/tableros/plantilla`; también al crear el QR en `/admin/nuevo`). Columna de avisos abiertos y trabajos pendientes por tablero. Límite por QR según el plan (`accounts.boards_per_qr`). |
| `/admin/trabajos` | Trabajos de mantenimiento por tablero físico (niveles 1, 2 y 3), creados para todos o algunos tableros de uno o varios QR. Filtros por tipo, tablero, estado y nivel. El técnico elige el serial en el visor y lo cierra (`POST /v/<slug>/trabajo`) con fotos de antes y después. Tiempo de atención según horario (24 h, diurno, nocturno). Exporta los no realizados a CSV. |
| `/cuenta/correo` | Confirma el cambio de correo de acceso (enlace firmado de 24 h enviado al correo nuevo). |
| `/login` | Acceso al panel. |

### Protección de planos (ver sí, descargar no)

1. Al publicar un PDF, **el navegador del admin** convierte cada página en una imagen (~300 dpi, máx. 4096 px) con **marca de agua**.
2. El visor recibe **solo esas imágenes**, mediante URLs firmadas que vencen en 10 minutos. El PDF original queda en un bucket privado y solo el admin lo puede descargar.
3. Sin botón de descarga, sin clic derecho, sin arrastrar y sin menú de toque largo en iOS.

> Un pantallazo siempre es posible. La marca de agua sirve justamente para identificar de dónde salió la copia.

## Stack

- Next.js 16 (App Router, Cache Components) + React 19 + Tailwind v4
- Supabase: Postgres + RLS, Auth y Storage privado
- Vercel (deploy en cada push a `main`)
- `pdfjs-dist` (convierte el PDF en el navegador), `qrcode` y `react-zoom-pan-pinch`

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto nuevo en [supabase.com](https://supabase.com), región **São Paulo** (la más cercana a Chile).
2. En **SQL Editor**, pega y ejecuta [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql). Crea las tablas, las políticas RLS y el bucket privado `qr-files`.
3. En **Authentication → Sign In / Providers**, desactiva **"Allow new users to sign up"**: el panel es solo tuyo.
4. En **Authentication → Users → Add user**, crea tu usuario (correo y contraseña) y marca *Auto Confirm*.
5. En **Project Settings → API**, copia la URL, la `anon key` y la `service_role key`.

### 2. Local

```bash
cp .env.example .env.local   # y completa los valores
npm install
npm run dev                  # http://localhost:3000
```

### 3. Vercel

1. **Add New → Project** → importa el repo de GitHub.
2. Carga las mismas variables de `.env.example` en *Environment Variables*.
3. Deploy. Desde ahí, cada push a `main` se publica solo.

### 4. Dominio definitivo

Cuando el dominio esté **Activo** en NIC Chile:

1. Agrégalo a Cloudflare y cambia sus DNS en NIC Chile a los nameservers que te indique Cloudflare.
2. En Vercel → *Settings → Domains*, agrega `qr.petrustech.cl` (o el que elijas).
3. En Cloudflare → DNS, crea `CNAME qr → cname.vercel-dns.com` con **proxy desactivado (nube gris)**.
4. En Vercel, define `NEXT_PUBLIC_QR_BASE_URL=https://qr.petrustech.cl` y vuelve a desplegar.

⚠️ **No imprimas QR definitivos antes del paso 4.** El panel muestra una advertencia mientras el dominio sea provisorio (`localhost` o `*.vercel.app`).

## Cuentas, paquetes y vencimientos

- `/admin/cuentas` (solo superadmin): crear clientes con correo + clave temporal, definir el paquete
  (máximo de planos/QR, buscador de marquillas, logo, ajuste por Petrus), registrar pagos y ver quién
  debe o está por vencer.
- Al registrar un pago, el periodo nuevo **parte donde terminó el anterior**, no el día del pago: los
  meses caídos quedan cobrados.
- Fases según los días desde el vencimiento (`src/lib/billing.ts` y `account_can_edit` en la migración 0004):

| Atraso | Panel del cliente | Visor público |
|---|---|---|
| 0 | normal | normal |
| 1 – 15 días (gracia) | normal + aviso | normal |
| 16 – 30 días | solo lectura | normal |
| 31+ días | solo lectura | espera de 2 min 30 s, verificada en el servidor |

- El límite de planos lo aplica la base de datos (trigger `qr_codes_limit`); la edición en solo lectura, las políticas RLS.

## Venta: cotización → cuenta → pago

1. `/cotizar` (pública): el interesado arma su paquete (planos, funciones, plazo) y deja sus datos.
   El precio se recalcula en el servidor con `src/lib/pricing.ts` y se guarda en `quote_requests`.
2. Llega un correo a ventas (si hay `RESEND_API_KEY`) y la solicitud aparece en **/admin/solicitudes**.
3. «Crear cuenta con estos datos» → la cuenta queda **pendiente de pago** (no puede entrar).
4. En la ficha de la cuenta, «Pago confirmado: activar» → el periodo parte ese día, se genera la clave
   temporal y se envía el acceso.
5. Ya activo, el cliente puede contratar funciones o más planos desde **Mi cuenta**: se cobra la
   diferencia × los meses que quedan, con el descuento de su plazo, y se activa al confirmar el pago.

## Modelo de datos

- `qr_codes`: un QR. El `slug` nunca cambia. `current_version_id` apunta al contenido que se muestra hoy.
- `qr_versions`: historial de contenidos (se puede volver a cualquiera).
- `qr_scans`: escaneos (fecha, país vía Vercel y user-agent).
- `accounts` / `account_payments`: cliente, paquete, plazo, estado, pagado hasta y pagos.
- `quote_requests`: cotizaciones y ampliaciones (con los precios del momento).

Todas las tablas tienen `owner_id` y RLS por dueño, así que la base ya está preparada para
convertirse en un producto con varios clientes. El visor público lee con la *service role*
solo desde el servidor.

Archivos en Storage: `qr-files/<owner_id>/<qr_id>/<version_id>/{original.pdf, p001.webp, …}`.

## Scripts

| | |
|---|---|
| `npm run dev` | desarrollo |
| `npm run build` | build de producción |
| `npm run lint` / `npm run typecheck` | calidad |
| `postinstall` | copia el worker de pdf.js a `public/` |

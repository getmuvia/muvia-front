# Muvia Front

Guía rápida y clara para levantar el frontend en local.

## 1) Prerrequisito obligatorio: backend corriendo

Antes de iniciar este proyecto, **el backend debe estar activo**.

Este frontend consume endpoints como:
- `auth`
- `products`
- `categories`
- `users`
- `ai/hybrid`
- `ai/virtual-staging`
- `files/upload-url`

Si el backend no está arriba, verás errores de red (`401/404/500` o `ERR_CONNECTION_REFUSED`) en el frontend.

---

## 2) Requisitos locales

- Node.js 22
- npm (el proyecto usa npm)

Verifica versiones:

```bash
node -v
npm -v
```

---

## 3) Instalar dependencias

En la raíz de `muvia-front`:

```bash
npm install
```

---

## 4) Configurar URLs en `environment`

Este paso es clave. El proyecto usa dos URLs:

- `apiUrl`: URL base del backend
- `storageUrl`: URL base pública para archivos en storage (Google Cloud Storage)

### Desarrollo local

`npm start` usa automáticamente:

`src/environments/environment.development.ts`

Ejemplo:

```ts
export const environment = {
	production: false,
	apiUrl: 'http://localhost:3000',
	storageUrl: 'https://storage.googleapis.com/getmuvia-app-muvia-assets'
};
```

### Producción

`npm run build` usa `src/environments/environment.ts`, configurado con el
backend de Cloud Run y el bucket administrados por `muvia-infra`.

---

## 5) Ejecutar frontend

```bash
npm start
```

Luego abre:

`http://localhost:4200/`

Angular recarga automáticamente al guardar cambios.

---

## 6) Comandos útiles

- Ejecutar tests:

```bash
npm test
```

- Build de producción:

```bash
npm run build
```

---

## 7) ¿`storageUrl` se usa de verdad?

Sí. No es opcional para flujos con carga de archivos:

- Se usa para construir la URL final pública del archivo subido.
- Impacta funcionalidades como subida de imágenes/modelos y Virtual Staging.

Si `storageUrl` no está bien configurado, se puede completar la subida de archivos, pero fallará la visualización de imágenes/recursos en frontend.

---

## 8) Checklist rápida (orden recomendado)

1. Levantar backend.
2. Configurar `apiUrl` y `storageUrl` en `environment`.
3. Ejecutar `npm install`.
4. Ejecutar `npm start`.
5. Probar login/listado de productos/subida de archivos.

---

## 9) CI/CD y Firebase Hosting

Los pull requests hacia `develop` y `main` validan los destinos de Firebase,
compilan la aplicación, ejecutan las pruebas y auditan las dependencias de
producción. Solo un push o una ejecución manual sobre una de estas ramas
puede publicar el frontend después de pasar las comprobaciones.

| Rama | Entorno de GitHub y destino de Hosting | Sitio | Variables de Terraform en `muvia-infra` |
| --- | --- | --- | --- |
| `develop` | `staging` | https://getmuvia-dev.web.app | `terraform output -json staging_frontend_github_actions_variables` |
| `main` | `production` | https://getmuvia-app.web.app | `terraform output -json frontend_github_actions_variables` |

En **Settings → Environments**, limita cada entorno a su rama y copia las
cuatro variables del comando correspondiente a **Environment variables**.
GitHub usa `GCP_WORKLOAD_IDENTITY_PROVIDER` y `GCP_DEPLOY_SERVICE_ACCOUNT`
para autenticarse mediante OIDC. El despliegue se detiene si `GCP_PROJECT_ID`
o `FIREBASE_HOSTING_SITE` no coinciden con el destino de `.firebaserc`.

El workflow publica solo el destino seleccionado y comprueba allí el
bundle y las cabeceras de caché. Ambos sitios comparten API y datos.
Los cambios realizados desde staging también afectan a producción.

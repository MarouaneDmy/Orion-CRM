/// <reference types="vite/client" />

// Variables d'environnement exposées par Vite au code du front-end
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

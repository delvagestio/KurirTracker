# Creating Derivatives

Proyek KurirTracker dapat disalin sebagai fondasi aplikasi turunan berbasis Next.js App Router + Firebase RTDB menggunakan:

```sh
npm run create:variant -- nama-turunan ../folder-baru
```

Buka folder baru tersebut, lalu jalankan `npm run setup` dan `npm run dev`.

Skrip `scripts/create-variant.mjs` menyalin sumber kode, `firebase.json`, `database.rules.json`, `Dockerfile`, skrip tooling, pengujian, serta lockfile. File lokal dan rahasia (`.env.local`, `serviceAccountKey.json`, `.data/`, `.firebase/`, `.next/`, `node_modules/`, `.git/`, dan symlink) secara otomatis dilewati.

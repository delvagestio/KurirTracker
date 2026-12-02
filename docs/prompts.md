# Prompts to Extend KurirTracker

## Menyiapkan dan Menjalankan Secara Lokal

> Read AGENTS.md. Set up KurirTracker locally with Firebase RTDB local mode, run `npm run doctor`, start the dev server, and explain how to sign in as Courier and Owner.

## Menambah Fitur Baru di Atas Firebase RTDB

> Add a courier shift notes feature stored under Firebase RTDB. Validate inputs with Zod in `src/validators/kurir.ts`, enforce `requireKurirAuth` and `src/lib/permissions.ts`, keep RTDB writes inside `src/services/kurir.service.ts` using `rtdbMultiUpdate`, and add unit tests in `tests/`.

## Menjalankan Pengujian & Audit

> Run `npm run doctor`, `npm run check`, `npm run build`, and `npm run test:e2e`. Report which checks passed and verify role isolation between `kurir` and `owner`.

## Membuat Proyek Turunan

> Run `npm run create:variant -- fleet-dispatch ../fleet-dispatch` and summarize what files were copied and excluded.

# Fishing Journal

A phone fishing journal for Whangārei Harbour and the Northland coast. Drop a pin (or pick a saved spot), log a catch, and the app stores:

- date, time and position
- tide stage, height and next high/low (LINZ tables, Marsden Point by default; Open-Meteo marine model as a fallback)
- moon phase and solunar period (calculated on the phone)
- 48-hour barometric pressure trend, wind and air temperature (Open-Meteo)

Catches are kept on the phone (IndexedDB). Use Export backup to save or move them.

The deploy workflow downloads LINZ tide CSVs for the ports in `tides/ports.json` and publishes the site to GitHub Pages.

Tide data © Land Information New Zealand, CC-BY 4.0. Weather data © Open-Meteo, CC-BY 4.0. Map © OpenStreetMap contributors. Moon maths after SunCalc (BSD-2).

## Shared journal (optional, free)
Sync uses Firebase on the free Spark plan (no billing account): Anonymous sign-in plus Cloud Firestore.
Each trip, spot, boat, angler, recorded fish and photo is one doc in `journals/<journal id>/items`; the phone keeps its own copy and works offline.
Setup: create a Firebase project, enable Anonymous sign-in, create a Firestore database (Standard edition, australia-southeast1), publish `firestore.rules`, register a web app and paste its config into `firebase-config.js`.

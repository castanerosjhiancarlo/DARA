# DARA – Disaster Assessment & Resource Allocation

Front-end decision-support tool that estimates flood-affected populations and
recommends how to allocate limited relief supplies.

## Run
1. Open this folder in VS Code (File > Open Folder, choose the `dara` folder that contains index.html).
2. Right-click `index.html` > Open with Live Server.
3. Sign up, log in, use the sidebar.

## Notes
- Needs internet (Bootstrap loads from a CDN).
- Login is a demo stored in the browser (localStorage), not secure.
- Edit sample areas on the "Areas & data" page or in `SEED` in assets/js/app.js.
- The risk model is a transparent weighted heuristic, not a trained ML model.

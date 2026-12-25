# Areca Farm

## Run locally

Requirements: Node.js and npm, a reachable MongoDB database, and the Excel dataset configured in `backend/.env`.

1. Open a terminal in `backend` and run `npm install` if needed, then `npm start`.
2. Open a second terminal in `frontend` and run `npm install` if needed, then `npm start`.
3. Visit `http://localhost:3000`.

The backend listens on port `5000` by default. The frontend calls it at `http://localhost:5000`; `frontend/package.json` also proxies development requests there. Keep the existing `backend/.env` local and make sure `MONGO_URI`, `JWT_SECRET`, and `DATASET_PATH` are set. The configured dataset file must exist and MongoDB must be available before the backend can start.

To build the frontend for production, run `npm run build` from `frontend`.

## Publish a team link on Render

The repository includes `render.yaml`, which deploys the React site and API together as one web service. The app uses the tracked prebuilt price data in `backend/data/prices.json` when no Excel file is present.

The published app loads the tracked snapshot in `backend/data/prices.json`. The prediction picker shows the ten main districts with active arecanut data, then offers each district's five most active APMC markets (taluk markets) for market-level forecasts. The price models use a lightweight LSTM with a trend model; recent holdout results decide the LSTM's weight for each series. LSTM weights are trained locally and saved in `backend/data/lstm-models.json`, so Render can load them without doing the training during startup. This repository also has an importer for the Karnataka Department of Agricultural Marketing's [Date Wise Report](https://krama.karnataka.gov.in/reports/DateWiseReport). It checks the current and previous month for arecanut prices, adds unseen records to `D:\dataset for areca\dataset.xlsx`, rebuilds the price and model snapshots, then pushes them so Render can deploy them.

To run one update manually from the repository folder:

```powershell
npm run update-krama-data --prefix backend
```

To schedule it daily at 6:30 PM, run this once in PowerShell from the repository folder:

```powershell
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -File "D:\Projects\areca-new\backend\scripts\run-krama-update.ps1"'
$trigger = New-ScheduledTaskTrigger -Daily -At '6:30 PM'
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Areca Farm Daily Price Update' -Action $action -Trigger $trigger -Principal $principal -Description 'Fetch Karnataka arecanut market prices, update the workbook and publish the app snapshot.'
```

The PC must be on and you must be signed in at the scheduled time. The updater log is saved in `%LOCALAPPDATA%\ArecaFarm\krama-update.log`. A successful GitHub push triggers the existing Render deployment.

1. Push the project to the GitHub repository connected to your Render account.
2. In Render, choose **New + → Blueprint**, connect `chathurvedi123/areca-farm`, and deploy the Blueprint.
3. When Render asks for `MONGO_URI`, provide a MongoDB Atlas connection string. The local `mongodb://localhost` address cannot be used by Render. Create a database user and allow Render to connect in Atlas network access settings.
4. Wait for the deploy to finish, then share the Render `onrender.com` link with your teammates.

Render generates `JWT_SECRET` for the hosted service. Keep all database credentials in Render's environment settings; do not commit them to GitHub. The free web service may take about a minute to wake after a period without traffic.

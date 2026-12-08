# Payroll Lite

Payroll Lite is a Windows desktop app for fixed-salary payroll. Add an employee, enter their monthly salary in Philippine pesos, and choose a pay schedule. Open **Payroll**, pick a period, review the amounts, and approve the run. **History** keeps the approved amounts and employee details as they were when approved.

| Schedule | Paydays | Amount |
| --- | --- | --- |
| Monthly | Last day of the month | Full monthly salary |
| Twice monthly | 15th and 30th, or the last day of February for the second run | Half of the monthly salary at each payday. Any leftover centavo goes to the second run |

The first approved run that includes an employee fixes their salary and schedule for that month. Edits can affect future months and any month in which the employee has not yet been included in an approved run. Each period can be approved once.

The app records salary and approved payroll locally in SQLite. Approval records the amounts and does not transfer money. Attendance, taxes, contributions, deductions and government filings are outside this version.

Use the sun or moon in the title bar to switch between light and dark. Payroll Lite remembers the choice on the device.

## Development

Use Node.js 24 or newer on Windows.

```powershell
npm ci
npm start
npm test
npm run installer:windows
```

The Windows x64 installer is under `release/<version>/installer`. To test the packaged app, set `PAYROLL_LITE_TEST_EXE` to the full path of `win-unpacked/Payroll Lite.exe` and run the desktop test.

## Updates

Installed copies check for stable [Payroll Lite releases](https://github.com/wolvido/payroll-lite/releases) at most once per local day on startup. The title bar also allows a manual check. The updater verifies the signed manifest and the installer hash before enabling **Restart to update**. The installer shows progress and reopens Payroll Lite after an update.

Upload the versioned installer, its block map, `latest.yml`, and `payroll-lite-update.json` together in a release tagged `v<version>`. The signing key must match `assets/update-public.pem`. Keep the private key outside Git. The build uses `%LOCALAPPDATA%\PayrollLiteReleaseSigning\update-private.pem` by default and accepts `PAYROLL_LITE_UPDATE_SIGN_KEY_FILE` or a base64 PEM in `PAYROLL_LITE_UPDATE_SIGN_KEY`.

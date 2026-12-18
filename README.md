# Payroll Lite

Payroll Lite is a Windows desktop app for salary payroll. Add an employee, enter their monthly salary in Philippine pesos, and choose a pay schedule. Open **Payroll**, pick a period, record attendance, review the amounts, and approve the run. **History** keeps the approved amounts and employee details as they were when approved.

| Schedule | Paydays | Amount |
| --- | --- | --- |
| Monthly | Last day of the month | Full monthly salary |
| Twice monthly | 15th and 30th, or the last day of February for the second run | Half of the monthly salary at each payday. Any leftover centavo goes to the second run |

The first approved run that includes an employee fixes their salary and schedule for that month. Edits can affect future months and any month in which the employee has not yet been included in an approved run. Each period can be approved once.

Use the steps at the top of Payroll to go back while preparing a run. Attendance is kept when you return to the same period. To remove an approved run, open it in **History**, select **Delete payroll**, and confirm. This removes the saved run and its in-app payslips and lets you run that period again. Payments already made and PDFs previously exported are unaffected.

In **Attendance**, choose an employee from the left panel and select **Mark done** after reviewing their hours. Editing their hours returns them to **To review**. Scheduled dates start as full days. Select half day, partial hours, or absent for exceptions and enter overtime separately. The initial settings are Monday–Friday, eight hours, and a 1.25× overtime multiplier for ordinary workdays. Payroll Lite applies one editable multiplier to the run. Rest days and holidays have separate rates under [Article 87 of the Philippine Labor Code](https://lawphil.net/statutes/presdecs/pd1974/pd_442_1974.html).

The regular rate is the scheduled pay for the run divided by the scheduled hours in that pay period. Enter regular hours before subtracting lateness. Enter late minutes and, if applicable, an additional peso penalty for the day. The app deducts pay for the late minutes at the regular rate and shows any extra penalty separately. Overtime uses recorded overtime hours and the selected multiplier. The first twice-monthly period covers days 1–15 and the second covers day 16 through month-end. Changes to attendance remain in the open run until approval. Approved hours and amounts are retained in History.

Filter approved runs in **History** by pay period month or employee name. Select a run and open an employee’s **Payslip**. Use **Edit details** to save the printed company name, employee name, job title, or note for that payslip. Choose **Save PDF** to export the A5 payslip with approved earnings, deductions, and total. Runs created before attendance was added can still produce a payslip with the original pay amount. [Stitch design](https://stitch.withgoogle.com/projects/10758404804358745720)

The app stores payroll locally in SQLite. Approval records the amounts. It does not transfer money or calculate taxes, contributions, or other deductions.

Choose violet light, violet dark, or white and brown under **Settings → Appearance**. Payroll Lite remembers the choice on the device and uses it for the payslip preview and new PDF exports.

Set the default company name under **Settings → Company**. Payroll Lite saves that name with each new approval. Use **Edit details** on an employee’s row in Payroll Review to prepare their payslip details before approval, or open the approved payslip in History to edit them later.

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

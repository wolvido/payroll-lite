const assert = require("node:assert/strict");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { _electron } = require("playwright");

test("Employee setup, payroll attendance, approved payslip PDFs, themes, and update checks", { timeout: 55_000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), "payroll-lite-test-"));
  const packaged = process.env.PAYROLL_LITE_TEST_EXE;
  const launch = () => _electron.launch({
    executablePath: packaged || require("electron"),
    args: [...(packaged ? [] : ["."]), "--user-data-dir=" + profile],
  });
  let app;
  try {
    app = await launch();
    let page = await app.firstWindow();
    await page.getByRole("button", { name: "Add employee" }).click();
    async function employee(name, salary, schedule) {
      const modal = page.getByRole("dialog", { name: /employee/i });
      await modal.getByLabel("Employee name").fill(name);
      await modal.getByLabel("Monthly salary (PHP)").fill(salary);
      await modal.getByLabel("Pay schedule").selectOption(schedule);
      await modal.getByRole("button", { name: "Save employee" }).click();
      await modal.waitFor({ state: "hidden" });
    }
    await employee("Mara Santos", "20001.01", "twiceMonthly");
    await page.getByRole("button", { name: "Add employee" }).click();
    await employee("Rico Reyes", "30000", "monthly");
    await page.getByRole("button", { name: "Add employee" }).click();
    await employee("Tess Cruz", "18000", "twiceMonthly");
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await page.getByRole("button", { name: "Switch to light mode" }).waitFor();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByLabel("Theme", { exact: true }).selectOption("white-brown");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "white-brown");
    await page.getByRole("button", { name: "Payroll", exact: true }).click();
    await page.getByLabel("Month", { exact: true }).fill("2028-02");
    await page.getByLabel("Pay schedule").selectOption("first");
    await page.getByRole("button", { name: "Continue to attendance" }).click();
    await page.getByRole("heading", { name: "Attendance", exact: true }).waitFor();
    const employees = page.getByRole("complementary", { name: "Employees" });
    const mara = employees.getByRole("button", { name: /Mara Santos/ });
    const tess = employees.getByRole("button", { name: /Tess Cruz/ });
    const rail = await employees.boundingBox();
    const details = await page.getByRole("region", { name: "Mara Santos" }).boundingBox();
    assert.ok(rail.x + rail.width <= details.x);
    assert.equal(await mara.getAttribute("aria-pressed"), "true");
    assert.match(await mara.innerText(), /To review/);
    assert.equal(await page.getByLabel("Overtime multiplier").inputValue(), "1.25");
    await page.getByRole("button", { name: "Mark done", exact: true }).click();
    assert.match(await mara.innerText(), /Done/);
    await tess.click();
    assert.equal(await tess.getAttribute("aria-pressed"), "true");
    assert.match(await tess.innerText(), /To review/);
    await page.getByRole("button", { name: "Mark done", exact: true }).click();
    await mara.click();
    const firstDay = page.getByRole("row").filter({ has: page.locator('time[datetime="2028-02-01"]') });
    const secondDay = page.getByRole("row").filter({ has: page.locator('time[datetime="2028-02-02"]') });
    await firstDay.getByLabel(/attendance$/).selectOption("half");
    await secondDay.getByLabel(/regular hours$/).fill("2.5");
    await firstDay.getByLabel(/overtime hours$/).fill("2");
    await firstDay.getByLabel(/late minutes$/).fill("31");
    await firstDay.getByLabel(/late penalty$/).fill("25.25");
    assert.match(await mara.innerText(), /To review/);
    assert.match(await tess.innerText(), /Done/);
    await page.getByRole("button", { name: "Mark done", exact: true }).click();
    await page.getByRole("button", { name: "Review payroll" }).click();
    await page.getByRole("heading", { name: "Review payroll" }).waitFor();
    const steps = page.getByRole("list", { name: "Payroll steps" });
    await steps.getByRole("button", { name: "Attendance", exact: true }).click();
    await steps.getByRole("button", { name: "Pay period", exact: true }).click();
    assert.equal(await page.getByLabel("Month", { exact: true }).inputValue(), "2028-02");
    await page.getByRole("button", { name: "Continue to attendance" }).click();
    assert.match(await mara.innerText(), /Done/);
    assert.match(await tess.innerText(), /Done/);
    assert.equal(await firstDay.getByLabel(/overtime hours$/).inputValue(), "2");
    assert.equal(await firstDay.getByLabel(/late minutes$/).inputValue(), "31");
    assert.equal(await firstDay.getByLabel(/late penalty$/).inputValue(), "25.25");
    await page.getByRole("button", { name: "Review payroll" }).click();
    await page.getByRole("row").filter({ hasText: "Mara Santos" }).waitFor();
    assert.equal(await page.getByRole("row").filter({ hasText: "Rico Reyes" }).count(), 0);
    const regular = Math.round(1000050 * 78.5 / 88);
    const overtime = Math.round(1000050 * 2 * 1.25 / 88);
    const netRegular = Math.round(1000050 * (78.5 - 31 / 60) / 88);
    const lateCents = regular - netRegular;
    const number = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const total = number.format((netRegular + overtime - 2525) / 100);
    assert.match(await page.getByRole("row").filter({ hasText: "Mara Santos" }).innerText(), /31 min/);
    assert.ok((await page.getByRole("row").filter({ hasText: "Mara Santos" }).innerText()).includes(total));
    await page.getByRole("button", { name: "Edit payslip details for Mara Santos" }).click();
    const draftDetails = page.getByRole("dialog", { name: "Edit payslip details" });
    await draftDetails.getByLabel("Job title").fill("Payroll coordinator");
    await draftDetails.getByRole("button", { name: "Save details" }).click();
    await draftDetails.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Approve payroll" }).click();
    await page.getByRole("dialog", { name: "Approve payroll?" }).getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("heading", { name: "Payroll approved" }).waitFor();

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByLabel("Company name", { exact: true }).fill("River Studio");
    await page.getByRole("button", { name: "Save company name" }).click();
    await page.getByText("Company name saved.").waitFor();

    await page.getByRole("button", { name: "Employees", exact: true }).click();
    await page.getByRole("button", { name: "Edit Mara Santos" }).click();
    await employee("Mara Santos", "24000", "monthly");
    const values = await page.evaluate(async () => {
      const second = await window.payroll.preview({ month: "2028-02", cutoff: "second" });
      const month = await window.payroll.preview({ month: "2028-02", cutoff: "monthly" });
      await window.payroll.saveEmployee({ id: month.lines[0].id, name: "Rico Reyes", salary: "35000", schedule: "monthly" });
      let staleRejected = false;
      try { await window.payroll.approve(month.period, month.revision); }
      catch (error) { staleRejected = error.message.includes("Review payroll again"); }
      return { second, month, staleRejected };
    });
    assert.equal(values.second.payday, "2028-02-29");
    assert.deepEqual(values.second.lines.map((person) => person.amountCents), [1000051, 900000]);
    assert.deepEqual(values.month.lines.map((person) => person.name), ["Rico Reyes"]);
    assert.equal(values.staleRejected, true);
    await assert.rejects(page.evaluate(() => window.payroll.preview({ month: "2028-02", cutoff: "first" })), /already approved/);

    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    assert.equal(await page.getByLabel("Theme", { exact: true }).inputValue(), "white-brown");
    await page.getByRole("button", { name: "Save company name" }).waitFor();
    assert.equal(await page.evaluate(() => window.payroll.companyName()), "River Studio");
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByLabel("Pay period month").fill("2028-03");
    await page.getByText("No payroll runs match these filters.").waitFor();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByLabel("Find employee").fill("Mara");
    assert.equal(await page.getByRole("button", { name: "Payslip for Tess Cruz" }).count(), 0);
    assert.ok((await page.getByRole("row").filter({ hasText: "Mara Santos" }).innerText()).includes(total));
    await page.getByRole("button", { name: "Payslip for Mara Santos" }).click();
    const slip = page.getByRole("dialog", { name: "Payslip preview" });
    await slip.getByText("Mara Santos", { exact: true }).waitFor();
    await slip.getByText(/Payroll coordinator/).waitFor();
    const defaultBrand = await slip.locator(".payslip-paper").evaluate((paper) =>
      [".payroll-logo", ".slip-header h2", ".slip-attendance", ".slip-earnings tfoot"].map((selector, index) => {
        const style = getComputedStyle(paper.querySelector(selector));
        return index < 2 ? style.color : style.backgroundColor;
      }));
    assert.deepEqual(defaultBrand, ["rgb(117, 72, 37)", "rgb(117, 72, 37)", "rgb(245, 239, 233)", "rgb(245, 239, 233)"]);
    await slip.getByText("78.5", { exact: true }).waitFor();
    assert.ok((await slip.getByRole("row", { name: /Late time deduction/ }).innerText()).includes(number.format(lateCents / 100)));
    assert.ok((await slip.getByRole("row", { name: /Late penalty/ }).innerText()).includes("25.25"));
    await slip.getByRole("button", { name: "Edit details" }).click();
    const info = page.getByRole("dialog", { name: "Edit payslip details" });
    await info.getByLabel("Company name").fill("Hearth Studio");
    await info.getByLabel("Printed employee name").fill("Mara P. Santos");
    await info.getByLabel("Job title").fill("Operations coordinator");
    await info.getByLabel("Note").fill("Keep this copy for your records.");
    await info.getByRole("button", { name: "Save details" }).click();
    await slip.getByText("Mara P. Santos", { exact: true }).waitFor();
    await slip.getByRole("button", { name: "Close" }).click();
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("button", { name: "Payslip for Mara Santos" }).click();
    const savedSlip = page.getByRole("dialog", { name: "Payslip preview" });
    await savedSlip.getByText("Mara P. Santos", { exact: true }).waitFor();
    await savedSlip.getByText("Hearth Studio", { exact: true }).waitFor();
    const slipColors = await savedSlip.locator(".slip-header h2").evaluate((heading) => {
      const colors = [getComputedStyle(heading).color];
      for (const theme of ["dark", "light"]) {
        document.documentElement.dataset.theme = theme;
        colors.push(getComputedStyle(heading).color);
      }
      document.documentElement.dataset.theme = "white-brown";
      return colors;
    });
    assert.deepEqual(slipColors, ["rgb(117, 72, 37)", "rgb(205, 186, 255)", "rgb(102, 67, 152)"]);
    const pdf = process.env.PAYROLL_LITE_TEST_PDF || join(profile, "payslip.pdf");
    await app.evaluate(({ dialog }, filename) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: filename });
    }, pdf);
    await savedSlip.getByRole("button", { name: "Save PDF" }).click();
    await savedSlip.getByText("Payslip saved.").waitFor();
    assert.match((await readFile(pdf)).toString("latin1", 0, 10), /^%PDF-/);
    await savedSlip.getByRole("button", { name: "Close" }).click();

    const run = await page.evaluate(async () => (await window.payroll.history())[0]);
    await page.getByRole("button", { name: "Delete payroll", exact: true }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete payroll?" });
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await page.getByRole("button", { name: "Payslip for Mara Santos" }).count(), 1);
    await assert.rejects(page.evaluate((record) => window.payroll.deleteRun(record.period, record.approvedAt, "stale"), run),
      /changed or was already deleted/);
    await page.getByRole("button", { name: "Delete payroll", exact: true }).click();
    await deleteDialog.getByRole("button", { name: "Delete payroll", exact: true }).click();
    await page.getByText("No approved payroll runs yet.").waitFor();
    const reopened = await page.evaluate((period) => window.payroll.preview(period), run.period);
    assert.deepEqual(reopened.lines.map(({ name }) => name), ["Tess Cruz"]);
    await page.evaluate((preview) => window.payroll.approve(preview.period, preview.revision, preview.attendance), reopened);
    await assert.rejects(page.evaluate((record) => window.payroll.deleteRun(record.period, record.approvedAt, record.revision), run),
      /changed or was already deleted/);
    const replacements = await page.evaluate(() => window.payroll.history());
    assert.deepEqual(replacements.map(({ revision }) => revision), [reopened.revision]);
    assert.equal(replacements[0].companyName, "River Studio");

    await app.evaluate(({ app }) => {
      const tag = "v" + app.getVersion();
      globalThis.fetch = async (url) => {
        if (url !== "https://api.github.com/repos/wolvido/payroll-lite/releases/latest") throw new Error("Unexpected update URL");
        return Response.json({ tag_name: tag, draft: false, prerelease: false });
      };
    });
    await page.getByRole("button", { name: "Check for updates" }).click();
    await page.getByText("You’re up to date.").waitFor();
  } finally {
    await app?.close().catch(() => undefined);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
});

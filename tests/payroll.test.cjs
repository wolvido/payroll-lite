const assert = require("node:assert/strict");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { _electron } = require("playwright");

test("Employee setup, payroll review and approval, history, themes, and update checks", { timeout: 55_000 }, async () => {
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
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await page.getByRole("button", { name: "Switch to light mode" }).waitFor();
    await page.getByRole("button", { name: "Payroll", exact: true }).click();
    await page.getByLabel("Month", { exact: true }).fill("2028-02");
    await page.getByLabel("Pay schedule").selectOption("first");
    await page.getByRole("button", { name: "Review payroll" }).click();
    await page.getByRole("row").filter({ hasText: "Mara Santos" }).waitFor();
    assert.equal(await page.getByRole("row").filter({ hasText: "Rico Reyes" }).count(), 0);
    assert.match(await page.getByRole("row").filter({ hasText: "Mara Santos" }).innerText(), /10,000\.50/);
    await page.getByRole("button", { name: "Approve payroll" }).click();
    await page.getByRole("dialog", { name: "Approve payroll?" }).getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("heading", { name: "Payroll approved" }).waitFor();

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
    assert.deepEqual(values.second.lines.map((person) => person.amountCents), [1000051]);
    assert.deepEqual(values.month.lines.map((person) => person.name), ["Rico Reyes"]);
    assert.equal(values.staleRejected, true);
    await assert.rejects(page.evaluate(() => window.payroll.preview({ month: "2028-02", cutoff: "first" })), /already approved/);

    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.getByRole("button", { name: "Switch to light mode" }).waitFor();
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("button", { name: "View", exact: true }).click();
    assert.match(await page.getByRole("row").filter({ hasText: "Mara Santos" }).innerText(), /10,000\.50/);

    await app.evaluate(() => {
      globalThis.fetch = async (url) => {
        if (url !== "https://api.github.com/repos/wolvido/payroll-lite/releases/latest") throw new Error("Unexpected update URL");
        return Response.json({ tag_name: "v0.1.0", draft: false, prerelease: false });
      };
    });
    await page.getByRole("button", { name: "Check for updates" }).click();
    await page.getByText("You’re up to date.").waitFor();
  } finally {
    await app?.close().catch(() => undefined);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  }
});

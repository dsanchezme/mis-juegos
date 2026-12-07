import { expect, test } from "./fixtures";

test("start a game, roll, and resume it after reloading", async ({ page }) => {
  await page.goto("./#ambicioso");
  await expect(page.getByRole("heading", { name: "Nueva partida" })).toBeVisible();

  const newPlayer = page.getByPlaceholder("Agregar a alguien nuevo");
  for (const name of ["Ana", "Beto"]) {
    await newPlayer.fill(name);
    await newPlayer.press("Enter");
  }
  await page.getByRole("button", { name: "Orden de la lista" }).click();
  await page.getByRole("button", { name: "Empezar", exact: true }).click();

  await expect(page.getByText("Ana", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Estoy listo" }).click();
  await page.getByRole("button", { name: /toca aquí para lanzar/ }).click();

  // Either some dice scored (you can stand) or none did (bust).
  await expect(page.getByRole("button", { name: /Plantarme|Siguiente|Pasar/ }).first()).toBeVisible({
    timeout: 10_000,
  });

  // Autosave: reloading offers to resume the game in progress.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Tienes una partida a medias" })).toBeVisible();
  await page.getByRole("button", { name: "Retomar" }).click();
  await expect(page.getByRole("heading", { name: "Tienes una partida a medias" })).toBeHidden();
});

test("play with real dice: type in the points, bust, undo and bank", async ({ page }) => {
  await page.goto("./#ambicioso");
  const newPlayer = page.getByPlaceholder("Agregar a alguien nuevo");
  for (const name of ["Ana", "Beto"]) {
    await newPlayer.fill(name);
    await newPlayer.press("Enter");
  }
  await page.getByRole("button", { name: /Físicos/ }).click();
  await page.getByRole("button", { name: "Orden de la lista" }).click();
  await page.getByRole("button", { name: "Empezar", exact: true }).click();
  await page.getByRole("button", { name: "Estoy listo" }).click();

  // Ana: 150 from a quick button, then 300 typed in, then she banks 450.
  await page.getByRole("button", { name: "150", exact: true }).click();
  await page.getByRole("button", { name: "Sumar 150" }).click();
  await page.getByLabel("Puntos del lanzamiento").fill("300");
  await page.getByRole("button", { name: "Sumar 300" }).click();
  await page.getByRole("button", { name: "Plantarme y anotar 450" }).click();

  // Beto busts, and the mistake is undone.
  await page.getByRole("button", { name: "Estoy listo" }).click();
  await page.getByRole("button", { name: /Sancocho/ }).click();
  await expect(page.getByRole("heading", { name: "¡Sancocho!" })).toBeVisible();
  await page.getByRole("button", { name: "Deshacer lo último" }).click();
  await expect(page.getByText("¿Cuántos puntos sacó?")).toBeVisible();

  // Points that are not a multiple of 50 can't be added.
  await page.getByLabel("Puntos del lanzamiento").fill("75");
  await expect(page.getByText("Los puntos van de 50 en 50, por ejemplo 150.")).toBeVisible();

  // Typing the whole turn's points and banking right away also works.
  await page.getByLabel("Puntos del lanzamiento").fill("650");
  await page.getByRole("button", { name: "Plantarme y anotar 650" }).click();
  await expect(page.getByText("Pásale el teléfono a")).toBeVisible();

  // The scores survive a reload.
  await page.reload();
  await page.getByRole("button", { name: "Retomar" }).click();
  await page.getByRole("button", { name: "Ver marcador" }).click();
  await expect(page.getByText("R1 · Ana se plantó con 450 → 450")).toBeVisible();
  await expect(page.getByText("R1 · Beto se plantó con 650 → 650")).toBeVisible();
});

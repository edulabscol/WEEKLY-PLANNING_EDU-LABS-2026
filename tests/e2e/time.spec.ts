import { closeDrawer, expect, login, openTask, row, test, uniq, YERSON } from './fixtures.ts';

test.describe('Registro de tiempo', () => {
  test.beforeEach(async ({ page }) => {
    await login(page, YERSON);
  });

  test('registra tiempo (se suma), ve el total y el historial, y corrige un registro', async ({ page }) => {
    const name = uniq('Ajustes de estilo');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByRole('button', { name: 'Agregar a Yerson como responsable' }).click();
    // Estimado, total registrado y registrar tiempo, todo en un renglón; sin botones de registro rápido.
    await expect(drawer.getByRole('button', { name: /Sumar .* a Yerson/ })).toHaveCount(0);
    const est = await drawer.getByLabel('Estimado horas de Yerson').boundingBox();
    const tot = await drawer.getByTestId('assignee-total').boundingBox();
    const reg = await drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' }).boundingBox();
    expect(est && tot && reg && Math.abs(est.y + est.height - (tot.y + tot.height)) < 4 && Math.abs(tot.y + tot.height - (reg.y + reg.height)) < 4).toBeTruthy();
    await expect(drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' })).toBeDisabled();
    await drawer.getByLabel('Minutos a registrar de Yerson').fill('30');
    await drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' }).click();
    await expect(page.getByTestId('toast')).toContainText('Se registraron 30 min a Yerson');
    await expect(drawer.getByTestId('assignee-total')).toHaveText(/^30m/);
    await drawer.getByLabel('Horas a registrar de Yerson').fill('1');
    await drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' }).click();
    await expect(drawer.getByTestId('assignee-total')).toHaveText(/^1h 30m/);
    // Se suma, no reemplaza.
    await drawer.getByLabel('Minutos a registrar de Yerson').fill('45');
    await drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' }).click();
    await expect(drawer.getByTestId('assignee-total')).toHaveText(/^2h 15m/);
    await expect(drawer.getByLabel('Minutos a registrar de Yerson')).toHaveValue('');
    // Historial: cada registro con fecha, persona y origen; se puede borrar uno propio.
    await drawer.getByTestId('assignee-total').click();
    const dialog = page.getByRole('dialog', { name: 'Historial de tiempo' });
    await expect(dialog.getByTestId('history-total')).toHaveText('2h 15m');
    await expect(dialog.getByTestId('history-entry')).toHaveCount(3);
    await expect(dialog.getByTestId('history-entry').first()).toContainText('Registro manual');
    await dialog.getByRole('button', { name: /Borrar registro de \+45m de Yerson/ }).click();
    await dialog.getByRole('button', { name: 'Sí, borrar' }).click();
    await expect(dialog.getByTestId('history-total')).toHaveText('1h 30m');
    await expect(dialog.getByTestId('history-entry')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(drawer, 'Esc cierra solo el historial').toBeVisible();
    await closeDrawer(page);
    await expect(row(page, name).getByTestId('row-real')).toHaveText('1h 30m');
    await page.reload();
    await expect(row(page, name).getByTestId('row-real')).toHaveText('1h 30m');
  });

  test('"Deshacer" quita el registro recién hecho', async ({ page }) => {
    const name = uniq('Deshacer tiempo');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByRole('button', { name: 'Agregar a Yerson como responsable' }).click();
    await drawer.getByLabel('Horas a registrar de Yerson').fill('2');
    await drawer.getByRole('button', { name: 'Registrar tiempo de Yerson' }).click();
    await expect(drawer.getByTestId('assignee-total')).toHaveText(/^2h/);
    await page.getByTestId('toast').getByRole('button', { name: 'Deshacer' }).click();
    await expect(drawer.getByTestId('assignee-total')).toHaveText(/^0h/);
  });

  test('cronómetro: iniciar desde la fila, ver el reloj y detener', async ({ page }) => {
    const name = uniq('Cronometrada');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await row(page, name).getByRole('button', { name: /Iniciar cronómetro/ }).click();
    await expect(page.getByTestId('toast')).toContainText('Asigna un responsable para registrar tiempo');
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByRole('button', { name: 'Agregar a Yerson como responsable' }).click();
    await drawer.getByRole('button', { name: 'Cronometrar a Yerson' }).click();
    await expect(page.getByRole('status', { name: 'Cronómetro activo' })).toContainText(name);
    await expect(page.getByTestId('timer-clock')).toHaveText(/00:00:0[1-9]/, { timeout: 5000 });
    await closeDrawer(page);
    await expect(row(page, name).getByLabel(/Estado de/)).toHaveValue('doing');
    await page.reload();
    await expect(page.getByRole('status', { name: 'Cronómetro activo' })).toBeVisible();
    await page.getByRole('button', { name: '■ Detener' }).click();
    await expect(page.getByTestId('toast')).toContainText('Se registraron 1 min a Yerson');
    await expect(page.getByRole('status', { name: 'Cronómetro activo' })).toHaveCount(0);
  });

  test('un colaborador no puede registrar tiempo de otra persona', async ({ page }) => {
    await openTask(page, 'Banco de infografías Unidad 2');
    const drawer = page.getByTestId('task-drawer');
    await expect(drawer.getByLabel('Horas a registrar de Wilson')).toBeDisabled();
    await expect(drawer.getByRole('button', { name: 'Registrar tiempo de Wilson' })).toBeDisabled();
    await expect(drawer.getByRole('button', { name: 'Cronometrar a Wilson' })).toBeDisabled();
    await closeDrawer(page);
    await row(page, 'Banco de infografías Unidad 2').getByRole('button', { name: /Iniciar cronómetro/ }).click();
    await expect(page.getByTestId('toast')).toContainText('Solo puedes cronometrar tu propio tiempo');
  });
});

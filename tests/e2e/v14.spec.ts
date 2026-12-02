import { ADMIN, closeDrawer, expect, login, openTask, row, test, uniq, YERSON } from './fixtures.ts';

// Funciones de la versión 1.4.0. Las pruebas no alteran los datos de ejemplo que usan las demás.

test.describe('v1.4 · clientes', () => {
  test('un colaborador agrega un cliente y lo elige en la tarea; también puede escribir uno a mano', async ({ page }) => {
    await login(page, YERSON);
    const client = uniq('Universidad');
    await page.getByRole('button', { name: 'Clientes' }).click();
    const panel = page.getByRole('dialog', { name: 'Clientes' });
    await panel.getByLabel('Nombre del cliente nuevo').fill(client);
    await panel.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByTestId('toast')).toContainText(`Cliente agregado: ${client}`);
    await expect(panel.getByTestId('client-row').filter({ hasText: client })).toBeVisible();
    // No se repite (sin distinguir mayúsculas).
    await panel.getByLabel('Nombre del cliente nuevo').fill(client.toUpperCase());
    await expect(panel.getByText(/Ya existe/)).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    const name = uniq('Con cliente');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByLabel('Cliente', { exact: true }).selectOption({ label: client });
    await expect(drawer.getByText('✓ Guardado')).toBeVisible();
    await closeDrawer(page);
    await expect(row(page, name).getByTestId('row-client')).toHaveText(client);

    // Cliente escrito a mano; si coincide con uno de la lista, se sugiere usarlo.
    await openTask(page, name);
    await drawer.getByLabel('Cliente', { exact: true }).selectOption({ label: '✎ Escribir otro (sin guardar en la lista)…' });
    await drawer.getByLabel('Cliente escrito a mano').fill('fucs');
    await expect(drawer.getByRole('button', { name: 'Usar “FUCS” de la lista' })).toBeVisible();
    await drawer.getByLabel('Cliente escrito a mano').fill('Proyecto interno X');
    await drawer.getByLabel('Cliente escrito a mano').press('Enter');
    await expect(drawer.getByText('✓ Guardado')).toBeVisible();
    await closeDrawer(page);
    await expect(row(page, name).getByTestId('row-client')).toHaveText('Proyecto interno X');
    await page.reload();
    await expect(row(page, name).getByTestId('row-client')).toHaveText('Proyecto interno X');
  });

  test('agrega un cliente nuevo sin salir de la tarea', async ({ page }) => {
    await login(page, YERSON);
    const name = uniq('Cliente al vuelo');
    const client = uniq('Fundación');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByLabel('Cliente', { exact: true }).selectOption({ label: '+ Agregar cliente nuevo…' });
    await drawer.getByLabel('Nombre del cliente nuevo').fill(client);
    await drawer.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(drawer.getByLabel('Cliente', { exact: true })).toHaveValue(/[0-9a-f-]{36}/);
    await closeDrawer(page);
    await expect(row(page, name).getByTestId('row-client')).toHaveText(client);
  });
});

test.describe('v1.4 · estado Cerrada y descripción', () => {
  test('cerrar una tarea la finaliza en negro; la casilla la reabre', async ({ page }) => {
    await login(page, YERSON);
    const name = uniq('Proyecto cancelado');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await row(page, name).getByLabel(/Porcentaje de avance/).selectOption('40');
    await expect(row(page, name).getByLabel(/Estado de/)).toHaveValue('doing');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    // La descripción va justo debajo del título.
    const title = await drawer.getByLabel('Nombre de la tarea').boundingBox();
    const desc = await drawer.getByRole('textbox', { name: 'Descripción' }).boundingBox();
    const status = await drawer.getByLabel('Estado').boundingBox();
    expect(title && desc && status && title.y < desc.y && desc.y < status.y).toBeTruthy();
    await drawer.getByLabel('Estado').selectOption('closed');
    await expect(drawer.getByText(/Finalizada sin completarse/)).toBeVisible();
    await expect(drawer.getByTestId('drawer-progress')).toHaveText('40%');
    await closeDrawer(page);
    const select = row(page, name).getByLabel(/Estado de/);
    await expect(select).toHaveValue('closed');
    await expect(select).toHaveCSS('background-color', 'rgb(30, 26, 36)');
    await page.getByRole('tab', { name: 'Tablero' }).click();
    await expect(page.getByTestId('column-closed').getByTestId('board-card').filter({ hasText: name })).toBeVisible();
    await page.getByRole('tab', { name: 'Lista' }).click();
    await row(page, name).getByRole('button', { name: /Reabrir/ }).click();
    await expect(select).toHaveValue('todo');
  });
});

test.describe('v1.4 · carga del equipo', () => {
  test('gráfica de torta por cliente (equipo y por persona) y detalle al pasar sobre la barra', async ({ page }) => {
    await login(page, ADMIN);
    await page.getByRole('tab', { name: 'Carga del equipo' }).click();
    // Primero las barras de cada persona y debajo la gráfica de torta.
    const firstBar = await page.getByTestId('load-row').first().boundingBox();
    const pieBox = await page.getByTestId('effort-pie').boundingBox();
    expect(firstBar && pieBox && firstBar.y < pieBox.y).toBeTruthy();
    await expect(page.getByTestId('load-row').first().getByTestId('load-summary')).toHaveText(/estimadas · ejecutadas/);
    const pie = page.getByTestId('effort-pie');
    await expect(pie.getByRole('img', { name: /Distribución del tiempo por cliente/ })).toBeVisible();
    await expect(pie.getByTestId('pie-legend').first()).toContainText('Mayor esfuerzo');
    const teamItems = await pie.getByTestId('pie-legend').count();
    expect(teamItems).toBeGreaterThan(2);
    await pie.getByRole('button', { name: 'Wilson' }).click();
    await expect(pie).toContainText('Wilson');
    await expect(pie.getByRole('button', { name: 'Wilson' })).toHaveAttribute('aria-pressed', 'true');

    const first = page.getByTestId('load-row').first();
    await first.getByTestId('bar-plan').hover();
    await expect(first.getByTestId('bar-tooltip')).toContainText('Ejecutadas planeadas');
    await first.getByTestId('bar-extra').hover();
    await expect(first.getByTestId('bar-tooltip')).toContainText('Ejecutadas no planeadas');
    // Las horas totales no se montan sobre la barra.
    const bar = await first.getByTestId('bar-plan').locator('xpath=../..').boundingBox();
    const hours = await first.getByTestId('load-state').locator('xpath=..').boundingBox();
    expect(bar && hours && bar.x + bar.width <= hours.x).toBeTruthy();
  });
});

test.describe('v1.4.1 · carga con tareas completadas', () => {
  test('una tarea completada sin tiempo registrado suma su estimado a la carga', async ({ page }) => {
    await login(page, YERSON);
    await page.getByRole('tab', { name: 'Carga del equipo' }).click();
    const yRow = page.getByTestId('load-row').filter({ hasText: 'Yerson' });
    const before = await yRow.getByTestId('load-state').locator('xpath=..').innerText();
    await page.getByRole('tab', { name: 'Lista' }).click();

    const name = uniq('Completada sin registrar');
    await page.getByTestId('section-plan').getByPlaceholder('Agregar tarea planeada y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await openTask(page, name);
    const drawer = page.getByTestId('task-drawer');
    await drawer.getByRole('button', { name: 'Agregar a Yerson como responsable' }).click();
    await drawer.getByLabel('Estimado horas de Yerson').fill('3');
    await drawer.getByLabel('Estimado horas de Yerson').blur();
    await expect(drawer.getByText('✓ Guardado')).toBeVisible();
    await closeDrawer(page);
    await row(page, name).getByRole('button', { name: `Marcar "${name}" como completada` }).click();

    await page.getByRole('tab', { name: 'Carga del equipo' }).click();
    await expect(yRow.getByTestId('load-assumed')).toContainText('asumidas de tareas completadas');
    await expect(yRow.getByTestId('load-state').locator('xpath=..')).not.toHaveText(before);
    await yRow.getByRole('button').first().click();
    // El desglose usa la misma tabla que el sprint.
    const item = yRow.getByTestId('load-tasks-plan').getByTestId('task-row').filter({ hasText: name });
    await expect(item.getByLabel(new RegExp(`Estado de ${name}`))).toHaveValue('done');
    await expect(item.getByTestId('load-counted')).toHaveText('Cuenta 3h');
  });
});

test.describe('v1.4 · borradores y sprints de cada tarea', () => {
  test('deja tareas en el borrador de un sprint futuro (hasta 4 adelante)', async ({ page }) => {
    await login(page, YERSON);
    // Tres sprints adelante: no se cruza con las demás pruebas, que crean el siguiente.
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Sprint siguiente' }).click();
      await expect(page.getByText('Cargando la semana…')).toHaveCount(0);
    }
    const board = page.getByTestId('draft-board');
    await expect(board).toBeVisible();
    await expect(page.getByText('Borrador', { exact: true })).toBeVisible();
    const name = uniq('Kickoff anticipado');
    await board.getByPlaceholder('Agregar tarea al borrador y presionar Enter').fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('toast')).toContainText('borrador');
    await board.getByTestId('draft-row').filter({ hasText: name }).click();
    const drawer = page.getByTestId('task-drawer');
    await expect(drawer.getByText('Sprint sin crear')).toBeVisible();
    await expect(drawer.getByLabel('Estado')).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: /Registrar tiempo/ })).toHaveCount(0);
    await drawer.getByRole('button', { name: 'Agregar a Yerson como responsable' }).click();
    await drawer.getByLabel('Estimado horas de Yerson').fill('5');
    await drawer.getByLabel('Estimado horas de Yerson').blur();
    await closeDrawer(page);
    await page.reload();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Sprint siguiente' }).click();
    await expect(page.getByTestId('draft-row').filter({ hasText: name })).toContainText('5h');
    // Más allá de 4 sprints no se puede avanzar.
    await page.getByRole('button', { name: 'Sprint siguiente' }).click();
    await expect(page.getByRole('button', { name: 'Sprint siguiente' })).toBeDisabled();
  });

  test('una tarea que viene de sprints anteriores muestra por cuáles pasó y su tiempo acumulado', async ({ page }) => {
    await login(page, YERSON);
    const r = row(page, 'Plantilla gráfica curso de inducción');
    await expect(r.getByTestId('sprint-trail')).toHaveText(/SP0.*SP1/);
    await openTask(page, 'Plantilla gráfica curso de inducción');
    const drawer = page.getByTestId('task-drawer');
    await expect(drawer.getByTestId('sprint-trail')).toHaveText(/SP0.*SP1/);
    await expect(drawer.getByTestId('assignee-total').first()).toHaveAttribute('title', /Sprints anteriores/);
    await drawer.getByTestId('drawer-total').click();
    const dialog = page.getByRole('dialog', { name: 'Historial de tiempo' });
    await expect(dialog.getByText('Sprint 0', { exact: false }).first()).toBeVisible();
    await expect(dialog.getByTestId('history-entry').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await closeDrawer(page);
  });
});

import { expect } from '@playwright/test';

const demoUsers = [
  { id: '00000000-0000-4000-8000-000000000001', full_name: 'John Doe', email: 'john@nexstore.com', role: 'admin', department: 'Management', status: 'active', is_deleted: false },
  { id: '00000000-0000-4000-8000-000000000002', full_name: 'Sarah Smith', email: 'manager@example.com', role: 'manager', department: 'Management', status: 'active', is_deleted: false },
  { id: '00000000-0000-4000-8000-000000000003', full_name: 'Mohd Sadaf', email: 'mssadaf0@gmail.com', role: 'user', department: 'Engineering', status: 'active', is_deleted: false },
  { id: '00000000-0000-4000-8000-000000000004', full_name: 'Taylor Reed', email: 'taylor@example.test', role: 'user', department: 'Sales', status: 'active', is_deleted: false },
];

const fulfillJson = (route, status, data) => route.fulfill({
  status,
  contentType: 'application/json',
  body: JSON.stringify(data),
});

const parseFilter = (value, operator) => value?.startsWith(`${operator}.`) ? value.slice(operator.length + 1) : null;

export async function mockWorkspaceApi(page, {
  users = demoUsers,
  products = [],
  categories = [],
  failNextCategoryCreate = false,
  failNextCategoryUpdate = false,
  failNextCategoryDelete = false,
  notifications = [],
  failNextUserCreate = false,
  failUserCreateAfter = null,
  failNextProductCreate = false,
  failNextAuditLogRead = false,
  failNextNotificationUpdate = false,
  failNextNotificationDelete = false,
  failNextUnreadCount = false,
} = {}) {
  const state = {
    users: users.map((user) => ({ ...user })),
    products: products.map((product) => ({ ...product })),
    categories: categories.map((category) => ({ ...category })),
    failNextCategoryCreate,
    failNextCategoryUpdate,
    failNextCategoryDelete,
    notifications: notifications.map((notification) => ({ ...notification })),
    writes: [],
    failNextUserCreate,
    failUserCreateAfter,
    failNextProductCreate,
    failNextAuditLogRead,
    failNextNotificationUpdate,
    failNextNotificationDelete,
    failNextUnreadCount,
  };

  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split('/').filter(Boolean).at(-1);
    const method = request.method();
    const body = ['POST', 'PATCH', 'PUT'].includes(method) ? request.postDataJSON() : null;
    if (method !== 'GET' && method !== 'HEAD') state.writes.push({ table, method, body });

    if (table === 'users') {
      if (method === 'GET') {
        const emailFilter = parseFilter(url.searchParams.get('email'), 'ilike');
        const idFilter = parseFilter(url.searchParams.get('id'), 'eq');
        const rows = state.users.filter((user) => {
          if (emailFilter && user.email.toLowerCase() !== emailFilter.toLowerCase()) return false;
          if (idFilter && String(user.id) !== idFilter) return false;
          return true;
        });
        return fulfillJson(route, 200, rows);
      }
      if (method === 'POST') {
        if (state.failNextUserCreate) {
          state.failNextUserCreate = false;
          return fulfillJson(route, 500, { message: 'Mocked directory write failure' });
        }
        if (state.failUserCreateAfter === 0) {
          state.failUserCreateAfter = null;
          return fulfillJson(route, 500, { message: 'Mocked directory write failure after partial import' });
        }
        if (Number.isInteger(state.failUserCreateAfter) && state.failUserCreateAfter > 0) state.failUserCreateAfter -= 1;
        const payload = Array.isArray(body) ? body[0] : body;
        const created = { created_at: '2026-01-15T10:00:00.000Z', ...payload };
        state.users.unshift(created);
        return fulfillJson(route, 201, created);
      }
      if (method === 'PATCH' && state.failNextCategoryUpdate) {
        state.failNextCategoryUpdate = false;
        return fulfillJson(route, 500, { message: 'Mocked category update failure' });
      }
      if (method === 'DELETE' && state.failNextCategoryDelete) {
        state.failNextCategoryDelete = false;
        return fulfillJson(route, 500, { message: 'Mocked category delete failure' });
      }
      if (method === 'PATCH') {
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        const index = state.users.findIndex((user) => String(user.id) === id);
        if (index < 0) return fulfillJson(route, 404, { message: 'User not found in mock workspace.' });
        state.users[index] = { ...state.users[index], ...body, updated_at: '2026-01-15T10:01:00.000Z' };
        return request.headers().prefer?.includes('return=representation')
          ? fulfillJson(route, 200, state.users[index])
          : route.fulfill({ status: 204, body: '' });
      }
      if (method === 'DELETE') {
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        state.users = state.users.filter((user) => String(user.id) !== id);
        return route.fulfill({ status: 204, body: '' });
      }
    }

    if (table === 'products') {
      if (method === 'GET') return fulfillJson(route, 200, state.products);
      if (method === 'POST') {
        if (state.failNextProductCreate) {
          state.failNextProductCreate = false;
          return fulfillJson(route, 500, { message: 'Mocked catalog write failure' });
        }
        const payload = Array.isArray(body) ? body[0] : body;
        const created = { id: `product-${state.products.length + 1}`, created_at: '2026-01-15T10:00:00.000Z', ...payload };
        state.products.unshift(created);
        return fulfillJson(route, 201, created);
      }
      if (method === 'PATCH') {
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        const index = state.products.findIndex((product) => String(product.id) === id);
        if (index < 0) return fulfillJson(route, 404, { message: 'Product not found in mock catalog.' });
        state.products[index] = { ...state.products[index], ...body };
        return fulfillJson(route, 200, state.products[index]);
      }
      if (method === 'DELETE') {
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        state.products = state.products.filter((product) => String(product.id) !== id);
        return route.fulfill({ status: 204, body: '' });
      }
    }

    if (table === 'notifications') {
      const id = parseFilter(url.searchParams.get('id'), 'eq');
      if (method === 'GET') {
        if (!id && state.failNextUnreadCount) {
          state.failNextUnreadCount = false;
          return fulfillJson(route, 500, { message: 'Mocked unread count failure' });
        }
        const rows = id ? state.notifications.filter((notification) => String(notification.id) === id) : state.notifications;
        if (id && request.headers().accept?.includes('vnd.pgrst.object')) {
          return rows.length ? fulfillJson(route, 200, rows[0]) : fulfillJson(route, 404, { message: 'Notification not found in mock workspace.' });
        }
        return fulfillJson(route, 200, rows);
      }
      if (method === 'POST') {
        const payload = Array.isArray(body) ? body[0] : body;
        const created = { id: `notification-${state.notifications.length + 1}`, created_at: '2026-01-15T10:00:00.000Z', ...payload };
        state.notifications.unshift(created);
        return fulfillJson(route, 201, created);
      }
      if (method === 'PATCH') {
        if (state.failNextNotificationUpdate) {
          state.failNextNotificationUpdate = false;
          return fulfillJson(route, 500, { message: 'Mocked notification update failure' });
        }
        const index = state.notifications.findIndex((notification) => String(notification.id) === id);
        if (index < 0) return fulfillJson(route, 404, { message: 'Notification not found in mock workspace.' });
        state.notifications[index] = { ...state.notifications[index], ...body };
        return request.headers().prefer?.includes('return=representation')
          ? fulfillJson(route, 200, state.notifications[index])
          : route.fulfill({ status: 204, body: '' });
      }
      if (method === 'DELETE') {
        if (state.failNextNotificationDelete) {
          state.failNextNotificationDelete = false;
          return fulfillJson(route, 500, { message: 'Mocked notification delete failure' });
        }
        const removed = state.notifications.filter((notification) => String(notification.id) === id);
        state.notifications = state.notifications.filter((notification) => String(notification.id) !== id);
        return request.headers().prefer?.includes('return=representation')
          ? fulfillJson(route, 200, removed)
          : route.fulfill({ status: 204, body: '' });
      }
    }

    if (table === 'categories') {
      if (method === 'GET') return fulfillJson(route, 200, state.categories);
      if (method === 'POST' && state.failNextCategoryCreate) {
        state.failNextCategoryCreate = false;
        return fulfillJson(route, 500, { message: 'Mocked category write failure' });
      }
      if (method === 'POST') {
        const payload = Array.isArray(body) ? body[0] : body;
        const created = { id: `category-${state.categories.length + 1}`, ...payload };
        state.categories.push(created);
        return fulfillJson(route, 201, created);
      }
      if (method === 'PATCH') {
        if (state.failNextCategoryUpdate) {
          state.failNextCategoryUpdate = false;
          return fulfillJson(route, 500, { message: 'Mocked category update failure' });
        }
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        const index = state.categories.findIndex((category) => String(category.id) === id);
        if (index < 0) return fulfillJson(route, 404, { message: 'Category not found in mock catalog.' });
        state.categories[index] = { ...state.categories[index], ...body };
        return fulfillJson(route, 200, state.categories[index]);
      }
      if (method === 'DELETE') {
        if (state.failNextCategoryDelete) {
          state.failNextCategoryDelete = false;
          return fulfillJson(route, 500, { message: 'Mocked category delete failure' });
        }
        const id = parseFilter(url.searchParams.get('id'), 'eq');
        state.categories = state.categories.filter((category) => String(category.id) !== id);
        return route.fulfill({ status: 204, body: '' });
      }
    }
    if (table === 'audit_logs') {
      if (method === 'GET' && state.failNextAuditLogRead) {
        state.failNextAuditLogRead = false;
        return fulfillJson(route, 500, { message: 'Mocked audit log read failure' });
      }
      return fulfillJson(route, method === 'GET' ? 200 : 201, []);
    }
    return fulfillJson(route, 200, []);
  });

  return state;
}

export async function signInAsDemo(page, displayName) {
  await page.goto('/login');
  await page.getByRole('button', { name: new RegExp(displayName, 'i') }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Open profile menu' })).toBeVisible();
}

export async function switchDemoRole(page, accountName) {
  const banner = page.getByRole('banner');
  await banner.getByRole('button', { name: 'Open profile menu' }).click();
  await banner.getByRole('button', { name: new RegExp(accountName, 'i') }).click();
}

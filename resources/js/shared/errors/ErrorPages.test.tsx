import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PageError, PageNotFound } from './ErrorPages';

const open = (message: string) => {
  const root = createRootRoute({
    component: () => (
      <>
        <nav>Menu</nav>
        <Outlet />
      </>
    ),
  });
  const home = createRoute({ getParentRoute: () => root, path: '/', component: () => 'Home' });
  const broken = createRoute({
    getParentRoute: () => root,
    path: '/broken',
    component: () => {
      throw new Error(message);
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([home, broken]),
    history: createMemoryHistory({ initialEntries: ['/broken'] }),
    defaultErrorComponent: PageError,
    defaultNotFoundComponent: PageNotFound,
  });
  render(<RouterProvider router={router as never} />);
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it('keeps the menu, names the error and leads to the dashboard', async () => {
  open('volumes is undefined');
  expect(await screen.findByRole('heading', { name: 'This page has crashed' })).toBeTruthy();
  expect(screen.getByText('volumes is undefined')).toBeTruthy();
  expect(screen.getByText('Menu')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dashboard' }));
  expect(await screen.findByText('Home')).toBeTruthy();
});

it.each([
  'Failed to fetch dynamically imported module: https://berth/build/assets/a.js',
  'error loading dynamically imported module: https://berth/build/assets/a.js',
  'Importing a module script failed.',
])('recognises a missing file in every browser: %s', async (message) => {
  open(message);
  expect(
    await screen.findByRole('heading', { name: 'This page could not be loaded' })
  ).toBeTruthy();
});

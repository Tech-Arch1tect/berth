import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RadioField } from './TextField';

afterEach(cleanup);

const SIZES = [
  ['small', 'Small'],
  ['large', 'Large'],
] as const;

it('names the group, marks the chosen option and reports a new choice', () => {
  const onChange = vi.fn();
  render(<RadioField label="Size" options={SIZES} value="small" onChange={onChange} />);
  const group = within(screen.getByRole('group', { name: 'Size' }));
  expect(group.getByRole<HTMLInputElement>('radio', { name: 'Small' }).checked).toBe(true);
  expect(group.getByRole<HTMLInputElement>('radio', { name: 'Large' }).checked).toBe(false);
  fireEvent.click(group.getByRole('radio', { name: 'Large' }));
  expect(onChange).toHaveBeenCalledWith('large');
});

it('keeps two groups with the same options apart', () => {
  render(
    <>
      <RadioField label="Shirt" options={SIZES} value="small" onChange={() => {}} />
      <RadioField label="Shoes" options={SIZES} value="large" onChange={() => {}} />
    </>
  );
  const chosen = (group: string) =>
    within(screen.getByRole('group', { name: group }))
      .getAllByRole<HTMLInputElement>('radio')
      .filter(({ checked }) => checked)
      .map(({ labels }) => labels?.[0]?.textContent);
  expect(chosen('Shirt')).toEqual(['Small']);
  expect(chosen('Shoes')).toEqual(['Large']);
});

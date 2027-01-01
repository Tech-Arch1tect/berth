import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteAction, editAction } from '../utils/rowActions';
import { Table } from './Table';

interface Row {
  name: string;
  owner: string;
  region: string;
  size: number | null;
  locked?: boolean;
}

const rows: Row[] = [
  { name: 'beta', owner: 'root', region: 'west', size: 2, locked: true },
  { name: 'alpha', owner: 'carol', region: 'east', size: null },
];

const open = (desktop: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: desktop,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  const edit = vi.fn();
  const remove = vi.fn();
  render(
    <Table<Row>
      data={rows}
      keyExtractor={(row) => row.name}
      defaultSortKey="Name"
      searchPlaceholder="Search rows"
      columns={[
        { header: 'Name', value: (row) => row.name, note: (row) => `Owner ${row.owner}` },
        { header: 'Region', value: (row) => row.region, render: (row) => <b>{row.region}</b> },
        { header: 'Size', value: (row) => row.size },
      ]}
      actions={(row) => [
        editAction(() => edit(row)),
        !row.locked && deleteAction(() => remove(row)),
      ]}
    />
  );
  return { edit, remove };
};

afterEach(cleanup);

describe('Table with plain value columns', () => {
  it('shows, sorts and searches every value without further setup', () => {
    open(true);
    const cells = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[0].textContent);

    expect(cells()).toEqual(['alphaOwner carol', 'betaOwner root']);
    expect(screen.getByRole('cell', { name: 'n/a' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Region' }));
    fireEvent.click(screen.getByRole('button', { name: 'Region' }));
    expect(cells()).toEqual(['betaOwner root', 'alphaOwner carol']);

    for (const shown of ['EAST', 'carol']) {
      fireEvent.change(screen.getByLabelText('Search rows'), { target: { value: shown } });
      expect(cells()).toEqual(['alphaOwner carol']);
    }
  });

  it('names every value on a phone and offers only the actions of that row', () => {
    const { edit, remove } = open(false);
    const [alpha, card] = screen.getAllByRole('listitem');

    expect(within(card).getByText('beta')).toBeTruthy();
    expect(within(card).getByText('Region').nextElementSibling?.textContent).toBe('west');
    expect(within(card).getByText('Size').nextElementSibling?.textContent).toBe('2');

    fireEvent.click(within(card).getByRole('button', { name: 'Edit beta' }));
    fireEvent.click(within(alpha).getByRole('button', { name: 'Delete alpha' }));
    expect(edit).toHaveBeenCalledWith(rows[0]);
    expect(remove).toHaveBeenCalledWith(rows[1]);
    expect(within(card).queryByRole('button', { name: 'Delete beta' })).toBeNull();
  });
});

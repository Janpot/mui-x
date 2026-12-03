import * as React from 'react';
import { createRenderer, act, waitFor } from '@mui/internal-test-utils';
import { DataGrid, gridClasses, useGridApiRef } from '@mui/x-data-grid';
import type { GridApi } from '@mui/x-data-grid';
import type { RefObject } from '@mui/x-internals/types';
import { isJSDOM } from 'test/utils/skipIf';
import { $, $$ } from 'test/utils/helperFn';
import { describe, it, expect } from 'vitest';

const rows = [
  { id: 1, brand: 'Nike' },
  { id: 2, brand: 'Adidas' },
  { id: 3, brand: 'Puma' },
];
const columns = [{ field: 'brand' }];

describe('<DataGrid /> - Deferred rendering', () => {
  const { render } = createRenderer();

  it.skipIf(isJSDOM)(
    'should render a same-size placeholder while offscreen and mount once near the viewport',
    async () => {
      render(
        <div>
          <div style={{ height: 5000 }} />
          <div style={{ width: 300, height: 250 }}>
            <DataGrid rows={rows} columns={columns} unstable_deferRenderingUntilVisible />
          </div>
        </div>,
      );

      const placeholder = $(`.${gridClasses.rootPlaceholder}`);
      expect(placeholder).not.to.equal(null);
      expect($(`.${gridClasses.root}`)).to.equal(null);
      expect(placeholder!.getBoundingClientRect().height).to.equal(250);
      expect(placeholder!.getBoundingClientRect().width).to.equal(300);

      await act(async () => {
        placeholder!.scrollIntoView();
      });

      await waitFor(() => {
        expect($(`.${gridClasses.root}`)).not.to.equal(null);
      });
      expect($(`.${gridClasses.rootPlaceholder}`)).to.equal(null);
      expect($(`.${gridClasses.root}`)!.getBoundingClientRect().height).to.equal(250);
    },
  );

  it.skipIf(isJSDOM)('should keep apiRef state changes made before mounting', async () => {
    let apiRef!: RefObject<GridApi | null>;
    function Test() {
      apiRef = useGridApiRef();
      return (
        <div>
          <div style={{ height: 5000 }} />
          <div style={{ width: 300, height: 250 }}>
            <DataGrid
              apiRef={apiRef}
              rows={rows}
              columns={columns}
              unstable_deferRenderingUntilVisible
            />
          </div>
        </div>
      );
    }
    render(<Test />);

    expect(apiRef.current!.getRowsCount()).to.equal(3);
    await act(async () => {
      apiRef.current!.setSortModel([{ field: 'brand', sort: 'asc' }]);
    });

    await act(async () => {
      $(`.${gridClasses.rootPlaceholder}`)!.scrollIntoView();
    });

    await waitFor(() => {
      expect($(`.${gridClasses.root}`)).not.to.equal(null);
    });
    const cells = $$('[data-field="brand"][role="gridcell"]');
    expect(cells.map((cell) => cell.textContent)).to.deep.equal(['Adidas', 'Nike', 'Puma']);
  });

  it.skipIf(isJSDOM)('should mount offscreen grids when the browser is idle', async () => {
    render(
      <div>
        <div style={{ height: 5000 }} />
        <div style={{ width: 300, height: 250 }}>
          <DataGrid rows={rows} columns={columns} unstable_deferRenderingUntilVisible />
        </div>
        <div style={{ width: 300, height: 250 }}>
          <DataGrid rows={rows} columns={columns} unstable_deferRenderingUntilVisible />
        </div>
      </div>,
    );

    expect($$(`.${gridClasses.rootPlaceholder}`).length).to.equal(2);

    await waitFor(() => {
      expect($$(`.${gridClasses.root}`).length).to.equal(2);
    });
    expect($$(`.${gridClasses.rootPlaceholder}`).length).to.equal(0);
  });

  it.skipIf(!isJSDOM)('should render immediately when IntersectionObserver is unavailable', () => {
    const original = (globalThis as any).IntersectionObserver;
    delete (globalThis as any).IntersectionObserver;
    try {
      render(
        <div style={{ width: 300, height: 250 }}>
          <DataGrid rows={rows} columns={columns} unstable_deferRenderingUntilVisible />
        </div>,
      );
      expect($(`.${gridClasses.root}`)).not.to.equal(null);
    } finally {
      if (original) {
        (globalThis as any).IntersectionObserver = original;
      }
    }
  });
});
